'use server';
import { redirect } from 'next/navigation';
import { accesoBloqueado, claveCampo, ipCliente, limpiarFallos, MENSAJE_BLOQUEO, registrarFallo } from '@/lib/acceso';
import { destinoPorSuperficie, emailDeCelular, getPerfil, type Resultado } from '@/lib/auth';
import { esRutaInterna } from '@/lib/formato';
import { createAdminClient } from '@/lib/supabase/admin';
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
});

export async function ingresarEmail(_: Resultado<unknown> | null, fd: FormData): Promise<Resultado<unknown>> {
  const p = leer(esquemaEmail, fd);
  if (!p.ok) return p;
  const { email, password } = p.data;
  const ip = await ipCliente();
  const claveMail = `mail:${email}`;
  if (await accesoBloqueado([{ clave: claveMail, max: 8 }, { clave: `ip:${ip}`, max: 30 }])) return { ok: false, error: MENSAJE_BLOQUEO };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    await registrarFallo([claveMail, `ip:${ip}`]);
    return { ok: false, error: 'Email o contraseña incorrectos' };
  }
  await limpiarFallos(claveMail);
  const perfil = await getPerfil();
  if (!perfil) {
    await supabase.auth.signOut();
    return { ok: false, error: 'El usuario no tiene acceso activo a ninguna empresa' };
  }
  redirect(destinoSeguro(fd.get('next')) ?? destinoPorSuperficie(perfil.rol.superficie));
}

export async function ingresarCampo(_: Resultado<unknown> | null, fd: FormData): Promise<Resultado<unknown>> {
  const p = leer(esquemaCampo, fd);
  if (!p.ok) return p;
  const { celular, pin } = p.data;
  const ip = await ipCliente();
  const claveCel = `cel:${celular}`;
  if (await accesoBloqueado([{ clave: claveCel, max: 5 }, { clave: `ip:${ip}`, max: 30 }])) return { ok: false, error: MENSAJE_BLOQUEO };

  const supabase = await createClient();
  const email = emailDeCelular(celular);
  let { error } = await supabase.auth.signInWithPassword({ email, password: claveCampo(celular, pin) });
  if (error) {
    // Usuarios dados de alta antes del endurecimiento: su contraseña era el PIN. Si entra, se migra.
    const viejo = await supabase.auth.signInWithPassword({ email, password: pin });
    if (!viejo.error && viejo.data.user) {
      await createAdminClient().auth.admin.updateUserById(viejo.data.user.id, { password: claveCampo(celular, pin) });
      error = null;
    }
  }
  if (error) {
    await registrarFallo([claveCel, `ip:${ip}`]);
    return { ok: false, error: 'Celular o PIN incorrectos' };
  }
  await limpiarFallos(claveCel);
  redirect(destinoSeguro(fd.get('next')) ?? '/campo');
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
