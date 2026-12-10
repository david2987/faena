'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { accesoBloqueado, limpiarFallos, MENSAJE_BLOQUEO, registrarFallo } from '@/lib/acceso';
import { errorDe, getPerfil, type Resultado } from '@/lib/auth';
import { numeroWhatsapp } from '@/lib/domain/avisos';
import { createClient } from '@/lib/supabase/server';
import { leer } from '@/lib/validacion';

/**
 * Cuenta del usuario (panel, /admin y campo): doble factor y canales de aviso.
 * Sólo actúa sobre el usuario de la sesión.
 */

type R = Resultado<unknown>;

async function usuario() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return { supabase, user };
}

const codigo = z.string({ error: 'Ingresá el código de 6 dígitos' }).transform((v) => v.replace(/\s/g, ''))
  .pipe(z.string().regex(/^\d{6}$/, { error: 'El código tiene 6 dígitos' }));

// ---------------------------------------------------------------------------
// Doble factor (TOTP)
// ---------------------------------------------------------------------------

export interface AltaFactor { factorId: string; qr: string; secreto: string }

/** Paso 1: crea el factor (sin verificar) y devuelve el QR para escanear. */
export async function iniciarDobleFactor(): Promise<Resultado<AltaFactor>> {
  const { supabase, user } = await usuario();
  if (!user) return { ok: false, error: 'La sesión venció' };
  const { data: lista } = await supabase.auth.mfa.listFactors();
  if (lista?.totp?.some((f) => f.status === 'verified')) return { ok: false, error: 'Ya tenés el doble factor activado' };
  // Altas que quedaron a medias (se cerró la pantalla sin confirmar)
  for (const f of lista?.all ?? []) {
    if (f.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', issuer: 'Jornix', friendlyName: `Jornix ${new Date().toISOString().slice(0, 10)}` });
  if (error || !data) return { ok: false, error: errorDe(error) };
  return { ok: true, data: { factorId: data.id, qr: data.totp.qr_code, secreto: data.totp.secret } };
}

/** Paso 2: confirma con el primer código; desde ahí cada ingreso lo pide. */
export async function confirmarDobleFactor(_: R | null, fd: FormData): Promise<R> {
  const p = leer(z.object({ factor_id: z.string().uuid({ error: 'Factor inválido' }), codigo }), fd);
  if (!p.ok) return p;
  const { supabase, user } = await usuario();
  if (!user) return { ok: false, error: 'La sesión venció' };
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: p.data.factor_id, code: p.data.codigo });
  if (error) return { ok: false, error: 'Código incorrecto. Revisá que la hora del celular esté bien y probá con el código nuevo.' };
  revalidatePath('/', 'layout');
  return { ok: true, mensaje: 'Doble factor activado. La próxima vez que ingreses te vamos a pedir el código.' };
}

/** Desactivar pide un código válido (y no se permite si la empresa lo exige). */
export async function desactivarDobleFactor(_: R | null, fd: FormData): Promise<R> {
  const p = leer(z.object({ codigo }), fd);
  if (!p.ok) return p;
  const { supabase, user } = await usuario();
  if (!user) return { ok: false, error: 'La sesión venció' };
  const perfil = await getPerfil();
  if (perfil?.empresa.config.exigir_2fa && perfil.rol.superficie === 'panel') {
    return { ok: false, error: 'Tu empresa exige el doble factor para el personal de oficina' };
  }
  const clave = `mfa:${user.id}`;
  if (await accesoBloqueado([{ clave, max: 6 }])) return { ok: false, error: MENSAJE_BLOQUEO };
  const { data: lista } = await supabase.auth.mfa.listFactors();
  const totp = lista?.totp?.find((f) => f.status === 'verified');
  if (!totp) return { ok: false, error: 'No tenés el doble factor activado' };
  const v = await supabase.auth.mfa.challengeAndVerify({ factorId: totp.id, code: p.data.codigo });
  if (v.error) {
    await registrarFallo([clave]);
    return { ok: false, error: 'Código incorrecto' };
  }
  await limpiarFallos(clave);
  const { error } = await supabase.auth.mfa.unenroll({ factorId: totp.id });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/', 'layout');
  return { ok: true, mensaje: 'Doble factor desactivado' };
}

// ---------------------------------------------------------------------------
// Canales de aviso
// ---------------------------------------------------------------------------

const esquemaSuscripcion = z.object({
  endpoint: z.string().url().startsWith('https://').max(1000),
  p256dh: z.string().regex(/^[A-Za-z0-9_-]{80,100}$/),
  auth: z.string().regex(/^[A-Za-z0-9_-]{16,30}$/),
  dispositivo: z.string().max(200).optional(),
});

export async function registrarDispositivo(datos: z.input<typeof esquemaSuscripcion>): Promise<R> {
  const p = esquemaSuscripcion.safeParse(datos);
  if (!p.success) return { ok: false, error: 'El navegador devolvió una suscripción inválida' };
  if (!(await getPerfil())) return { ok: false, error: 'La sesión venció' };
  const { supabase } = await usuario();
  const { error } = await supabase.rpc('registrar_suscripcion_push', {
    p_endpoint: p.data.endpoint, p_p256dh: p.data.p256dh, p_auth: p.data.auth, p_dispositivo: p.data.dispositivo ?? null,
  });
  if (error) return { ok: false, error: errorDe(error) };
  return { ok: true, mensaje: 'Listo: los avisos van a llegar a este dispositivo' };
}

export async function quitarDispositivo(endpoint: string): Promise<R> {
  if (typeof endpoint !== 'string' || endpoint.length > 1000) return { ok: false, error: 'Inválido' };
  const { supabase } = await usuario();
  const { error } = await supabase.rpc('quitar_suscripcion_push', { p_endpoint: endpoint });
  if (error) return { ok: false, error: errorDe(error) };
  return { ok: true };
}

export async function guardarPreferenciasAviso(_: R | null, fd: FormData): Promise<R> {
  const perfil = await getPerfil();
  if (!perfil) return { ok: false, error: 'La sesión venció' };
  const whatsapp = fd.get('whatsapp') === 'on';
  const crudo = String(fd.get('whatsapp_numero') ?? '').slice(0, 40);
  const numero = crudo.trim() ? numeroWhatsapp(crudo) : null;
  if (crudo.trim() && !numero) return { ok: false, error: 'El número no parece válido. Escribilo con código de área, sin 0 ni 15 (ej. 11 2345 6789).' };
  if (whatsapp && !numero) return { ok: false, error: 'Para recibir avisos por WhatsApp cargá tu número' };
  const { supabase } = await usuario();
  const { error } = await supabase.from('preferencias_aviso').upsert({
    perfil_id: perfil.id, empresa_id: perfil.empresa_id,
    push: fd.get('push') === 'on', whatsapp, whatsapp_numero: numero, updated_at: new Date().toISOString(),
  });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/cuenta');
  revalidatePath('/campo/mas');
  return { ok: true, mensaje: 'Preferencias guardadas' };
}

/** Se manda un aviso a sí mismo para comprobar push y WhatsApp de punta a punta. */
export async function enviarAvisoPrueba(_: R | null, _fd: FormData): Promise<R> {
  if (!(await getPerfil())) return { ok: false, error: 'La sesión venció' };
  const { supabase } = await usuario();
  const { error } = await supabase.rpc('aviso_de_prueba');
  if (error) return { ok: false, error: errorDe(error) };
  return { ok: true, mensaje: 'Aviso enviado: tendría que llegarte en unos segundos por cada canal activo.' };
}
