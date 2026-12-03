'use server';
import { redirect } from 'next/navigation';
import { destinoPorSuperficie, emailDeCelular, getPerfil, type Resultado } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

export async function ingresarEmail(_: Resultado<unknown> | null, fd: FormData): Promise<Resultado<unknown>> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: String(fd.get('email') ?? '').trim(),
    password: String(fd.get('password') ?? ''),
  });
  if (error) return { ok: false, error: 'Email o contraseña incorrectos' };
  const perfil = await getPerfil();
  if (!perfil) {
    await supabase.auth.signOut();
    return { ok: false, error: 'El usuario no tiene acceso activo a ninguna empresa' };
  }
  const next = String(fd.get('next') ?? '');
  redirect(next.startsWith('/') && !next.startsWith('//') ? next : destinoPorSuperficie(perfil.rol.superficie));
}

export async function ingresarCampo(_: Resultado<unknown> | null, fd: FormData): Promise<Resultado<unknown>> {
  const celular = String(fd.get('celular') ?? '');
  const pin = String(fd.get('pin') ?? '');
  if (!/^\d{6}$/.test(pin)) return { ok: false, error: 'El PIN tiene 6 dígitos' };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: emailDeCelular(celular), password: pin });
  if (error) return { ok: false, error: 'Celular o PIN incorrectos' };
  redirect('/campo');
}

export async function salir() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/');
}
