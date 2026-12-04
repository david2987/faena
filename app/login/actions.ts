'use server';
import { redirect } from 'next/navigation';
import { accesoBloqueado, claveCampo, ipCliente, limpiarFallos, MENSAJE_BLOQUEO, registrarFallo } from '@/lib/acceso';
import { destinoPorSuperficie, emailDeCelular, getPerfil, type Resultado } from '@/lib/auth';
import { esRutaInterna } from '@/lib/formato';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

export async function ingresarEmail(_: Resultado<unknown> | null, fd: FormData): Promise<Resultado<unknown>> {
  const email = String(fd.get('email') ?? '').trim().toLowerCase();
  const ip = await ipCliente();
  const claveMail = `mail:${email}`;
  if (await accesoBloqueado([{ clave: claveMail, max: 8 }, { clave: `ip:${ip}`, max: 30 }])) return { ok: false, error: MENSAJE_BLOQUEO };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password: String(fd.get('password') ?? '') });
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
  const celular = String(fd.get('celular') ?? '').replace(/\D/g, '');
  const pin = String(fd.get('pin') ?? '');
  if (celular.length < 8) return { ok: false, error: 'Ingresá tu celular con código de área' };
  if (!/^\d{6}$/.test(pin)) return { ok: false, error: 'El PIN tiene 6 dígitos' };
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
