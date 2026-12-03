'use server';
import { revalidatePath } from 'next/cache';
import { errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { TODOS_LOS_PERMISOS } from '@/lib/domain/permisos';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

type R = Resultado<unknown>;

export async function crearUsuarioOficina(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('usuarios.gestionar');
  const email = String(fd.get('email') ?? '').trim().toLowerCase();
  const password = String(fd.get('password') ?? '');
  const nombre = String(fd.get('nombre') ?? '').trim();
  const rolId = String(fd.get('rol_id') ?? '');
  if (!email.includes('@') || !nombre) return { ok: false, error: 'Nombre y email obligatorios' };
  if (password.length < 8) return { ok: false, error: 'La contraseña debe tener al menos 8 caracteres' };
  const supabase = await createClient();
  const { data: rol } = await supabase.from('roles').select('id, superficie').eq('id', rolId).single();
  if (!rol || rol.superficie !== 'panel') return { ok: false, error: 'Elegí un rol de oficina' };
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) return { ok: false, error: errorDe(error) };
  const { error: e2 } = await admin.from('perfiles').insert({ id: data.user.id, empresa_id: perfil.empresa_id, rol_id: rolId, nombre, email });
  if (e2) return { ok: false, error: errorDe(e2) };
  revalidatePath('/panel/usuarios');
  return { ok: true, mensaje: 'Usuario creado' };
}

export async function actualizarUsuario(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('usuarios.gestionar');
  const id = String(fd.get('id'));
  if (id === perfil.id && fd.get('activo') !== 'on') return { ok: false, error: 'No podés desactivarte a vos mismo' };
  const supabase = await createClient();
  const { error } = await supabase.from('perfiles').update({ rol_id: String(fd.get('rol_id')), activo: fd.get('activo') === 'on' }).eq('id', id);
  if (error) return { ok: false, error: errorDe(error) };
  const zonas = fd.getAll('zonas').map(String);
  await supabase.from('perfil_zonas').delete().eq('perfil_id', id);
  if (zonas.length) await supabase.from('perfil_zonas').insert(zonas.map((z) => ({ perfil_id: id, zona_id: z })));
  revalidatePath('/panel/usuarios');
  return { ok: true, mensaje: 'Guardado' };
}

export async function guardarPermisosRol(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('usuarios.gestionar');
  const rolId = String(fd.get('rol_id'));
  const permisos = fd.getAll('permisos').map(String).filter((p) => (TODOS_LOS_PERMISOS as string[]).includes(p));
  const supabase = await createClient();
  const { data: rol } = await supabase.from('roles').select('clave').eq('id', rolId).single();
  if (rol?.clave === 'direccion' && !permisos.includes('usuarios.gestionar')) return { ok: false, error: 'Dirección no puede perder la gestión de usuarios' };
  await supabase.from('rol_permisos').delete().eq('rol_id', rolId);
  if (permisos.length) {
    const { error } = await supabase.from('rol_permisos').insert(permisos.map((p) => ({ rol_id: rolId, permiso: p })));
    if (error) return { ok: false, error: errorDe(error) };
  }
  revalidatePath('/panel/usuarios');
  return { ok: true, mensaje: `${permisos.length} permisos asignados` };
}

export async function crearRol(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('usuarios.gestionar');
  const nombre = String(fd.get('nombre') ?? '').trim();
  if (!nombre) return { ok: false, error: 'Nombre obligatorio' };
  const clave = nombre.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const supabase = await createClient();
  const { error } = await supabase.from('roles').insert({
    empresa_id: perfil.empresa_id, clave, nombre, superficie: String(fd.get('superficie')), alcance: String(fd.get('alcance')),
  });
  if (error) return { ok: false, error: error.code === '23505' ? 'Ya existe un rol con ese nombre' : errorDe(error) };
  revalidatePath('/panel/usuarios');
  return { ok: true, mensaje: 'Rol creado: asignale permisos' };
}
