'use server';
import { revalidatePath } from 'next/cache';
import { DOMINIO_CAMPO, errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { TODOS_LOS_PERMISOS } from '@/lib/domain/permisos';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { altaUsuario } from '@/lib/usuarios';
import { id, idsDe, leer, texto } from '@/lib/validacion';
import { z } from 'zod';

type R = Resultado<unknown>;

const esquemaAlta = z.object({
  nombre: texto('Nombre y email obligatorios', 200),
  email: z.string({ error: 'Nombre y email obligatorios' }).trim().toLowerCase().pipe(z.email({ error: 'Email inválido' })),
  password: z.string({ error: 'La contraseña debe tener al menos 8 caracteres' })
    .min(8, { error: 'La contraseña debe tener al menos 8 caracteres' }).max(200),
  rol_id: id('Elegí un rol de oficina'),
});

export async function crearUsuarioOficina(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('usuarios.gestionar');
  const p = leer(esquemaAlta, fd);
  if (!p.ok) return p;
  const { email, password, nombre, rol_id: rolId } = p.data;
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
  const p = leer(z.object({ id: id('Usuario inválido'), rol_id: id('Elegí un rol') }), fd);
  if (!p.ok) return p;
  const { id: usuario, rol_id: rolId } = p.data;
  const activo = fd.get('activo') === 'on';
  const zonasLeidas = idsDe(fd, 'zonas');
  if (!zonasLeidas.ok) return zonasLeidas;
  const supabase = await createClient();
  const [{ data: actual }, { data: rol }] = await Promise.all([
    supabase.from('perfiles').select('id, rol_id, roles(superficie)').eq('id', usuario).maybeSingle(),
    supabase.from('roles').select('id, superficie, alcance').eq('id', rolId).maybeSingle(),
  ]);
  if (!actual || !rol) return { ok: false, error: 'Usuario o rol inexistente' };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const superficieActual = (actual.roles as any)?.superficie;
  if (superficieActual && rol.superficie !== superficieActual) {
    return { ok: false, error: `Este usuario es de ${superficieActual}: elegí un rol de ${superficieActual}` };
  }
  if (usuario === perfil.id) {
    if (!activo) return { ok: false, error: 'No podés desactivarte a vos mismo' };
    if (rolId !== actual.rol_id) return { ok: false, error: 'No podés cambiar tu propio rol: pedíselo a otro usuario de Dirección' };
  }

  const { error } = await supabase.from('perfiles').update({ rol_id: rol.id, activo }).eq('id', usuario);
  if (error) return { ok: false, error: errorDe(error) };

  // Zonas: sólo cuentan para roles con alcance "zona"
  const zonas = rol.alcance === 'zona' ? zonasLeidas.data : [];
  const { error: eBorrar } = await supabase.from('perfil_zonas').delete().eq('perfil_id', usuario);
  if (eBorrar) return { ok: false, error: `Rol guardado, pero no se pudieron actualizar las zonas: ${errorDe(eBorrar)}` };
  if (zonas.length) {
    const { error: eZonas } = await supabase.from('perfil_zonas').insert(zonas.map((z) => ({ perfil_id: usuario, zona_id: z })));
    if (eZonas) return { ok: false, error: `Rol guardado, pero no se pudieron guardar las zonas: ${errorDe(eZonas)}` };
  }
  revalidatePath('/panel/usuarios');
  return { ok: true, mensaje: rol.alcance === 'zona' && !zonas.length ? 'Guardado. Ojo: sin zonas asignadas no ve ningún sitio' : 'Guardado' };
}

export async function guardarPermisosRol(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('usuarios.gestionar');
  const p = leer(z.object({ rol_id: id('Rol inválido') }), fd);
  if (!p.ok) return p;
  const rolId = p.data.rol_id;
  const permisos = fd.getAll('permisos').map(String).filter((p) => (TODOS_LOS_PERMISOS as string[]).includes(p));
  const supabase = await createClient();
  const { data: rol } = await supabase.from('roles').select('clave').eq('id', rolId).single();
  if (rol?.clave === 'direccion' && !permisos.includes('usuarios.gestionar')) return { ok: false, error: 'Dirección no puede perder la gestión de usuarios' };
  const { error: eBorrar } = await supabase.from('rol_permisos').delete().eq('rol_id', rolId);
  if (eBorrar) return { ok: false, error: errorDe(eBorrar) };
  if (permisos.length) {
    const { error } = await supabase.from('rol_permisos').insert(permisos.map((p) => ({ rol_id: rolId, permiso: p })));
    if (error) return { ok: false, error: errorDe(error) };
  }
  revalidatePath('/panel/usuarios');
  return { ok: true, mensaje: `${permisos.length} permisos asignados` };
}

const esquemaRol = z.object({
  nombre: texto('Nombre obligatorio', 100),
  superficie: z.enum(['panel', 'campo', 'portal'], { error: 'Elegí dónde trabaja el rol' }),
  alcance: z.enum(['empresa', 'zona', 'propio'], { error: 'Elegí el alcance del rol' }),
});

export async function crearRol(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('usuarios.gestionar');
  const p = leer(esquemaRol, fd);
  if (!p.ok) return p;
  const { nombre, superficie, alcance } = p.data;
  const clave = nombre.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const supabase = await createClient();
  const { error } = await supabase.from('roles').insert({
    empresa_id: perfil.empresa_id, clave, nombre, superficie, alcance,
  });
  if (error) return { ok: false, error: error.code === '23505' ? 'Ya existe un rol con ese nombre' : errorDe(error) };
  revalidatePath('/panel/usuarios');
  return { ok: true, mensaje: 'Rol creado: asignale permisos' };
}

/**
 * Quita el doble factor de un usuario que perdió el celular. Lo hace la Dirección (usuarios.gestionar)
 * con service role, sólo sobre usuarios que ve por RLS (de su empresa), y queda en auditoría.
 */
export async function quitarDobleFactor(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('usuarios.gestionar');
  const p = leer(z.object({ id: id('Usuario inválido') }), fd);
  if (!p.ok) return p;
  if (p.data.id === perfil.id) return { ok: false, error: 'El tuyo lo desactivás desde Mi cuenta' };
  const supabase = await createClient();
  const { data: u } = await supabase.from('perfiles').select('id, nombre').eq('id', p.data.id).maybeSingle();
  if (!u) return { ok: false, error: 'Usuario inexistente' };
  const admin = createAdminClient();
  const { data: lista, error } = await admin.auth.admin.mfa.listFactors({ userId: u.id });
  if (error) return { ok: false, error: errorDe(error) };
  for (const f of lista?.factors ?? []) {
    const r = await admin.auth.admin.mfa.deleteFactor({ userId: u.id, id: f.id });
    if (r.error) return { ok: false, error: errorDe(r.error) };
  }
  await admin.from('auditoria').insert({
    empresa_id: perfil.empresa_id, modulo: 'administracion', tabla: 'auth.mfa_factors', registro_id: u.id,
    accion: 'DELETE', antes: { factores: (lista?.factors ?? []).length }, despues: null, usuario_id: perfil.id,
  });
  revalidatePath('/panel/usuarios');
  return { ok: true, mensaje: `Doble factor quitado a ${u.nombre}. Si la empresa lo exige, lo va a tener que activar de nuevo al entrar.` };
}
