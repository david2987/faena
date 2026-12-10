'use server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { accesoBloqueado, claveCampo, ipCliente, limpiarFallos, MENSAJE_BLOQUEO, registrarFallo } from '@/lib/acceso';
import { COOKIE_EMPRESA, destinoPorSuperficie, emailDeCelular, empresaSuspendida, getPerfil, type Resultado } from '@/lib/auth';
import { esRutaInterna } from '@/lib/formato';
import { createAdminClient } from '@/lib/supabase/admin';
import { COOKIE_ULTIMO_USO } from '@/lib/domain/sesion';
import { createClient } from '@/lib/supabase/server';
import { leer } from '@/lib/validacion';
import { z } from 'zod';

const esquemaEmail = z.object({
  email: z.string({ error: 'Ingresá tu email' }).trim().toLowerCase().min(3, { error: 'Ingresá tu email' }).max(320),
  password: z.string({ error: 'Ingresá tu contraseña' }).min(1, { error: 'Ingresá tu contraseña' }).max(200),
});

const esquemaCampo = z.object({
  celular: z
    .string({ error: 'Ingresá tu celular con código de área' })
    .transform((v) => v.replace(/\D/g, ''))
    .pipe(z.string().min(8, { error: 'Ingresá tu celular con código de área' }).max(20, { error: 'Ingresá tu celular con código de área' })),
  pin: z.string({ error: 'El PIN tiene 6 dígitos' }).regex(/^\d{6}$/, { error: 'El PIN tiene 6 dígitos' }),
  empresa: z
    .string({ error: 'Ingresá el código de tu empresa' })
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{3,10}$/, { error: 'El código de empresa tiene entre 3 y 10 letras o números' }),
});

function mensajeSuspendida(e: { nombre: string; motivo: string | null }) {
  return `La cuenta de ${e.nombre} está suspendida${e.motivo ? ` (${e.motivo})` : ''}. Comunicate con la administración de tu empresa.`;
}

export async function ingresarEmail(_: Resultado<unknown> | null, fd: FormData): Promise<Resultado<unknown>> {
  const p = leer(esquemaEmail, fd);
  if (!p.ok) return p;
  const { email, password } = p.data;
  const ip = await ipCliente();
  const claveMail = `mail:${email}`;
  if (await accesoBloqueado([{ clave: claveMail, max: 8 }, { clave: `ip:${ip}`, max: 30 }])) return { ok: false, error: MENSAJE_BLOQUEO };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    await registrarFallo([claveMail, `ip:${ip}`]);
    return { ok: false, error: 'Email o contraseña incorrectos' };
  }
  await limpiarFallos(claveMail);
  // Doble factor activo: falta el código (hasta entonces la base no muestra nada)
  if (data.user?.factors?.some((f) => f.status === 'verified')) {
    const next = destinoSeguro(fd.get('next'));
    redirect(`/login/verificar${next ? `?next=${encodeURIComponent(next)}` : ''}`);
  }
  return entrarConSesion(fd.get('next'));
}

/** Tras la contraseña (y el código, si hay doble factor): a dónde va según quién es. */
async function entrarConSesion(nextCrudo: FormDataEntryValue | null): Promise<Resultado<unknown>> {
  const supabase = await createClient();
  const perfil = await getPerfil();
  if (!perfil) {
    // Administración de la plataforma: no pertenece a ninguna empresa
    const { data: esAdmin } = await supabase.rpc('es_plataforma_admin');
    if (esAdmin) {
      const next = destinoSeguro(nextCrudo);
      redirect(next?.startsWith('/admin') ? next : '/admin');
    }
    const suspendida = await empresaSuspendida();
    await supabase.auth.signOut();
    return { ok: false, error: suspendida ? mensajeSuspendida(suspendida) : 'El usuario no tiene acceso activo a ninguna empresa' };
  }
  redirect(destinoSeguro(nextCrudo) ?? destinoPorSuperficie(perfil.rol.superficie));
}

export async function ingresarCampo(_: Resultado<unknown> | null, fd: FormData): Promise<Resultado<unknown>> {
  const p = leer(esquemaCampo, fd);
  if (!p.ok) return p;
  const { celular, pin, empresa } = p.data;
  const ip = await ipCliente();
  const claveCel = `cel:${empresa}:${celular}`;
  if (await accesoBloqueado([{ clave: claveCel, max: 5 }, { clave: `ip:${ip}`, max: 30 }])) return { ok: false, error: MENSAJE_BLOQUEO };

  const supabase = await createClient();
  const clave = claveCampo(celular, pin);
  const email = emailDeCelular(celular, empresa);
  const nuevo = await supabase.auth.signInWithPassword({ email, password: clave });
  let error: Error | null = nuevo.error;
  if (error) error = await ingresarFormatoAnterior(celular, pin, empresa);
  if (error) {
    await registrarFallo([claveCel, `ip:${ip}`]);
    return { ok: false, error: 'Código de empresa, celular o PIN incorrectos' };
  }
  await limpiarFallos(claveCel);

  if (!(await getPerfil())) {
    const suspendida = await empresaSuspendida();
    await supabase.auth.signOut();
    return { ok: false, error: suspendida ? mensajeSuspendida(suspendida) : 'Tu usuario no tiene acceso activo' };
  }
  (await cookies()).set(COOKIE_EMPRESA, empresa, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', secure: true });
  (await cookies()).delete(COOKIE_ULTIMO_USO); // el contador de inactividad arranca de cero
  redirect(destinoSeguro(fd.get('next')) ?? '/campo');
}

/**
 * Usuarios de campo creados antes del código de empresa (`{celular}@campo…`, y los más viejos
 * con el PIN como contraseña). Si el código coincide con su empresa, entran y se migran al
 * formato nuevo; si no coincide, se cierra la sesión. Devuelve el error o null si entró.
 */
async function ingresarFormatoAnterior(celular: string, pin: string, empresa: string): Promise<Error | null> {
  const supabase = await createClient();
  const email = emailDeCelular(celular);
  const clave = claveCampo(celular, pin);
  let r = await supabase.auth.signInWithPassword({ email, password: clave });
  if (r.error) r = await supabase.auth.signInWithPassword({ email, password: pin });
  if (r.error || !r.data.user) return r.error ?? new Error('Sin usuario');

  const admin = createAdminClient();
  const { data: perfil } = await admin.from('perfiles').select('empresas(codigo)').eq('id', r.data.user.id).maybeSingle();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  if ((perfil?.empresas as any)?.codigo !== empresa) {
    await supabase.auth.signOut();
    return new Error('El código de empresa no corresponde');
  }
  const { error } = await admin.auth.admin.updateUserById(r.data.user.id, {
    email: emailDeCelular(celular, empresa), password: clave, email_confirm: true,
  });
  if (error) console.error('No se pudo migrar el usuario de campo al formato con código:', error.message);
  return null;
}

/** Sólo rutas internas: evita redirigir a otro sitio con next=//x o next=/\x. */
function destinoSeguro(v: FormDataEntryValue | null): string | null {
  return esRutaInterna(v) ? v : null;
}

export async function salir() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/');
}

const esquemaCodigo = z.object({
  codigo: z.string({ error: 'Ingresá el código de 6 dígitos' }).transform((v) => v.replace(/\s/g, ''))
    .pipe(z.string().regex(/^\d{6}$/, { error: 'El código tiene 6 dígitos' })),
});

/** Segundo paso del ingreso: código de la app de autenticación (TOTP). */
export async function verificarSegundoFactor(_: Resultado<unknown> | null, fd: FormData): Promise<Resultado<unknown>> {
  const p = leer(esquemaCodigo, fd);
  if (!p.ok) return p;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const clave = `mfa:${user.id}`;
  if (await accesoBloqueado([{ clave, max: 6 }])) return { ok: false, error: MENSAJE_BLOQUEO };
  const { data: factores } = await supabase.auth.mfa.listFactors();
  const totp = factores?.totp?.find((f) => f.status === 'verified');
  if (!totp) return entrarConSesion(fd.get('next'));
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: totp.id, code: p.data.codigo });
  if (error) {
    await registrarFallo([clave]);
    return { ok: false, error: 'Código incorrecto o vencido. Revisá que la hora del celular esté bien.' };
  }
  await limpiarFallos(clave);
  return entrarConSesion(fd.get('next'));
}
