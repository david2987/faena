'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { extensionPermitida } from '@/lib/storage';
import { fecha, hora, id, leer, numero, texto, textoLibre } from '@/lib/validacion';

type R = Resultado<unknown>;
const NUM = ['tolerancia_min', 'jornada_normal_min', 'ventana_sin_senal_h', 'ventana_cobertura_min', 'precision_max_m', 'recargo_extra_pct', 'recargo_nocturno_pct', 'recargo_feriado_pct', 'reclamos_limite_hora'] as const;
const BOOL = ['exigir_geocerca', 'exigir_qr', 'permitir_fuera_geocerca', 'stock_permite_negativo'] as const;

const zonaHorariaValida = (tz: string) => {
  try {
    new Intl.DateTimeFormat('es-AR', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

const esquemaConfig = z.object({
  ...Object.fromEntries(NUM.map((k) => [k, numero(`Valor inválido en ${k}`)])) as Record<(typeof NUM)[number], ReturnType<typeof numero>>,
  nocturna_inicio: z.union([z.literal(''), hora('Hora de inicio nocturno inválida')]).optional().transform((v) => v || '21:00'),
  nocturna_fin: z.union([z.literal(''), hora('Hora de fin nocturno inválida')]).optional().transform((v) => v || '06:00'),
  periodo_liquidacion: z.enum(['semanal', 'quincenal', 'mensual']).catch('quincenal'),
  selfie_modo: z.enum(['entrada', 'todos', 'nunca']).catch('entrada'),
  nombre: textoLibre(200),
  cuit: textoLibre(20),
  direccion: textoLibre(300),
  telefono: textoLibre(50),
  email: textoLibre(320),
  presupuesto_localidad: textoLibre(100),
  presupuesto_forma_pago: textoLibre(200),
  presupuesto_valor_hora: numero('Valor hora adicional inválido'),
  presupuesto_anticipo_pct: numero('Anticipo inválido').refine((v) => v <= 100, { error: 'Anticipo: máximo 100 %' }),
  presupuesto_validez_dias: numero('Validez inválida'),
  pedidos_tolerancia_pct: z.preprocess((v) => (v === '' || v == null ? 20 : v), numero('Tolerancia de pedidos inválida'))
    .refine((v) => v <= 500, { error: 'Tolerancia de pedidos: máximo 500 %' }),
  pedidos_dias_reparto: z.preprocess((v) => (v === '' || v == null ? 7 : v), numero('Plazo de reparto inválido'))
    .refine((v) => Number.isInteger(v) && v >= 1 && v <= 60, { error: 'Plazo de reparto: entre 1 y 60 días' }),
  zona_horaria: textoLibre(64).refine((v) => !v || zonaHorariaValida(v), { error: 'Zona horaria inválida' }),
  moneda: z.union([z.literal(''), z.string().regex(/^[A-Z]{3}$/, { error: 'Moneda inválida (código de 3 letras, ej. ARS)' })]).optional().transform((v) => v || 'ARS'),
});

export async function guardarConfiguracion(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('configuracion.gestionar');
  const p = leer(esquemaConfig, fd);
  if (!p.ok) return p;
  const d = p.data;
  const config: Record<string, unknown> = { ...perfil.empresa.config };
  for (const k of NUM) config[k] = d[k];
  for (const k of BOOL) config[k] = fd.get(k) === 'on';
  config.nocturna_inicio = d.nocturna_inicio;
  config.nocturna_fin = d.nocturna_fin;
  config.periodo_liquidacion = d.periodo_liquidacion;
  config.selfie_modo = d.selfie_modo;
  config.exigir_selfie = d.selfie_modo !== 'nunca'; // compatibilidad
  config.presupuesto_localidad = d.presupuesto_localidad;
  config.presupuesto_forma_pago = d.presupuesto_forma_pago;
  config.presupuesto_valor_hora = d.presupuesto_valor_hora;
  config.presupuesto_anticipo_pct = d.presupuesto_anticipo_pct;
  config.presupuesto_validez_dias = d.presupuesto_validez_dias || 5;
  config.pedidos_tolerancia_pct = d.pedidos_tolerancia_pct;
  config.pedidos_dias_reparto = d.pedidos_dias_reparto;
  if (d.ventana_sin_senal_h < 1 || d.ventana_sin_senal_h > 720) return { ok: false, error: 'Ventana sin señal: entre 1 y 720 h' };
  const supabase = await createClient();
  const { error } = await supabase.from('empresas').update({
    nombre: d.nombre || perfil.empresa.nombre, cuit: d.cuit, direccion: d.direccion,
    telefono: d.telefono, email: d.email,
    zona_horaria: d.zona_horaria || perfil.empresa.zona_horaria, moneda: d.moneda, config,
  }).eq('id', perfil.empresa_id);
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel', 'layout');
  return { ok: true, mensaje: 'Configuración guardada' };
}

export async function guardarSeguridadAvisos(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('configuracion.gestionar');
  const exigir = fd.get('exigir_2fa') === 'on';
  if (exigir && !perfil.mfa && perfil.rol.superficie === 'panel') {
    return { ok: false, error: 'Antes de exigirlo, activá el doble factor en tu propia cuenta (Mi cuenta).' };
  }
  const config = { ...perfil.empresa.config, exigir_2fa: exigir, whatsapp_activo: fd.get('whatsapp_activo') === 'on' };
  const supabase = await createClient();
  const { error } = await supabase.from('empresas').update({ config }).eq('id', perfil.empresa_id);
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel', 'layout');
  return { ok: true, mensaje: 'Guardado' };
}

export async function agregarZona(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('configuracion.gestionar');
  const p = leer(z.object({ nombre: texto('Nombre obligatorio', 100) }), fd);
  if (!p.ok) return p;
  const supabase = await createClient();
  const { error } = await supabase.from('zonas').insert({ empresa_id: perfil.empresa_id, nombre: p.data.nombre });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/configuracion');
  return { ok: true };
}

const esquemaFeriado = z.object({ fecha: fecha('Indicá la fecha del feriado'), nombre: textoLibre(100).transform((v) => v || 'Feriado') });

export async function agregarFeriado(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('configuracion.gestionar');
  const p = leer(esquemaFeriado, fd);
  if (!p.ok) return p;
  const supabase = await createClient();
  const { error } = await supabase.from('feriados').upsert({ empresa_id: perfil.empresa_id, ...p.data }, { onConflict: 'empresa_id,fecha' });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/configuracion');
  return { ok: true };
}

export async function quitarFeriado(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('configuracion.gestionar');
  const p = leer(z.object({ id: id('Feriado inválido') }), fd);
  if (!p.ok) return p;
  const supabase = await createClient();
  const { error } = await supabase.from('feriados').delete().eq('id', p.data.id);
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/configuracion');
  return { ok: true };
}

const MAX_LOGO = 1024 * 1024;

/** Sube el logo al bucket público `logos/{empresa_id}/…` y reemplaza el anterior. */
export async function subirLogo(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('configuracion.gestionar');
  const archivo = fd.get('logo');
  if (!(archivo instanceof File) || archivo.size === 0) return { ok: false, error: 'Elegí una imagen' };
  const ext = extensionPermitida(archivo.type, true);
  if (!ext || !['png', 'jpg', 'webp'].includes(ext)) return { ok: false, error: 'El logo tiene que ser PNG, JPG o WEBP' };
  if (archivo.size > MAX_LOGO) return { ok: false, error: 'El logo supera 1 MB' };
  const path = `${perfil.empresa_id}/logo-${Date.now()}.${ext}`;
  const supabase = await createClient();
  const { error: eu } = await supabase.storage.from('logos').upload(path, archivo, { contentType: archivo.type, cacheControl: '31536000' });
  if (eu) return { ok: false, error: errorDe(eu) };
  const { error } = await supabase.from('empresas').update({ logo_path: path }).eq('id', perfil.empresa_id);
  if (error) {
    await supabase.storage.from('logos').remove([path]);
    return { ok: false, error: errorDe(error) };
  }
  if (perfil.empresa.logo_path && perfil.empresa.logo_path !== path) await supabase.storage.from('logos').remove([perfil.empresa.logo_path]);
  revalidatePath('/panel', 'layout');
  return { ok: true, mensaje: 'Logo actualizado' };
}

export async function quitarLogo(_: R | null, _fd?: FormData): Promise<R> {
  const perfil = await requirePermiso('configuracion.gestionar');
  const supabase = await createClient();
  const { error } = await supabase.from('empresas').update({ logo_path: null }).eq('id', perfil.empresa_id);
  if (error) return { ok: false, error: errorDe(error) };
  if (perfil.empresa.logo_path) await supabase.storage.from('logos').remove([perfil.empresa.logo_path]);
  revalidatePath('/panel', 'layout');
  return { ok: true, mensaje: 'Logo quitado' };
}

/** Oculta (o vuelve a mostrar) la tarjeta de primeros pasos del panel. */
export async function ocultarPrimerosPasos(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('configuracion.gestionar');
  const config = { ...perfil.empresa.config, onboarding_oculto: fd.get('mostrar') !== '1' };
  const supabase = await createClient();
  const { error } = await supabase.from('empresas').update({ config }).eq('id', perfil.empresa_id);
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel', 'layout');
  return { ok: true };
}
