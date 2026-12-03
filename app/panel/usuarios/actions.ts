'use server';
import { revalidatePath } from 'next/cache';
import { DOMINIO_CAMPO, errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { TODOS_LOS_PERMISOS } from '@/lib/domain/permisos';
import { createClient } from '@/lib/supabase/server';
import { altaUsuario } from '@/lib/usuarios';

type R = Resultado<unknown>;

export async function crearUsuarioOficina(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('usuarios.gestionar');
  const email = String(fd.get('email') ?? '').trim().toLowerCase();
  const password = String(fd.get('password') ?? '');
  const nombre = String(fd.get('nombre') ?? '').trim();
  const rolId = String(fd.get('rol_id') ?? '');
  if (!email.includes('@') || !nombre) return { ok: false, error: 'Nombre y email obligatorios' };
  if (password.length < 8) return { ok: false, error: 'La contraseña debe tener al menos 8 caracteres' };
  if (email.endsWith(`@${DOMINIO_CAMPO}`)) return { ok: false, error: 'Ese dominio está reservado para la app de campo' };
  const supabase = await createClient();
  const { data: rol } = await supabase.from('roles').select('id, superficie').eq('id', rolId).maybeSingle();
  if (!rol || rol.superficie !== 'panel') return { ok: false, error: 'Elegí un rol de oficina' };
  const r = await altaUsuario({
    email, password,
    perfil: { empresa_id: perfil.empresa_id, rol_id: rol.id, nombre, email },
  });
  if (!r.ok) return r;
  revalidatePath('/panel/usuarios');
  return { ok: true, mensaje: 'Usuario creado' };
}

export async function actualizarUsuario(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('usuarios.gestionar');
  const id = String(fd.get('id') ?? '');
  const rolId = String(fd.get('rol_id') ?? '');
  const activo = fd.get('activo') === 'on';
  const supabase = await createClient();
  const [{ data: actual }, { data: rol }] = await Promise.all([
    supabase.from('perfiles').select('id, rol_id, roles(superficie)').eq('id', id).maybeSingle(),
    supabase.from('roles').select('id, superficie, alcance').eq('id', rolId).maybeSingle(),
  ]);
  if (!actual || !rol) return { ok: false, error: 'Usuario o rol inexistente' };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const superficieActual = (actual.roles as any)?.superficie;
  if (superficieActual && rol.superficie !== superficieActual) {
    return { ok: false, error: `Este usuario es de ${superficieActual}: elegí un rol de ${superficieActual}` };
  }
  if (id === perfil.id) {
    if (!activo) return { ok: false, error: 'No podés desactivarte a vos mismo' };
    if (rolId !== actual.rol_id) return { ok: false, error: 'No podés cambiar tu propio rol: pedíselo a otro usuario de Dirección' };
  }

  const { error } = await supabase.from('perfiles').update({ rol_id: rol.id, activo }).eq('id', id);
  if (error) return { ok: false, error: errorDe(error) };

  // Zonas: sólo cuentan para roles con alcance "zona"
  const zonas = rol.alcance === 'zona' ? fd.getAll('zonas').map(String) : [];
  const { error: eBorrar } = await supabase.from('perfil_zonas').delete().eq('perfil_id', id);
  if (eBorrar) return { ok: false, error: `Rol guardado, pero no se pudieron actualizar las zonas: ${errorDe(eBorrar)}` };
  if (zonas.length) {
    const { error: eZonas } = await supabase.from('perfil_zonas').insert(zonas.map((z) => ({ perfil_id: id, zona_id: z })));
    if (eZonas) return { ok: false, error: `Rol guardado, pero no se pudieron guardar las zonas: ${errorDe(eZonas)}` };
  }
  revalidatePath('/panel/usuarios');
  return { ok: true, mensaje: rol.alcance === 'zona' && !zonas.length ? 'Guardado. Ojo: sin zonas asignadas no ve ningún sitio' : 'Guardado' };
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
