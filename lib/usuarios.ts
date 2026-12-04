import 'server-only';
import { createAdminClient } from './supabase/admin';

/**
 * Alta de usuarios (oficina, campo y portal) en un solo lugar.
 * Supabase Auth y la tabla perfiles no comparten transacción: estas funciones
 * deshacen el usuario de Auth si falla el perfil y recuperan los "huérfanos"
 * que hayan quedado de altas anteriores, para que un email o celular nunca
 * quede bloqueado.
 */

type Admin = ReturnType<typeof createAdminClient>;
type Res<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

export interface DatosPerfil {
  empresa_id: string;
  rol_id: string;
  nombre: string;
  email?: string | null;
  telefono?: string | null;
  empleado_id?: string | null;
  cliente_id?: string | null;
}

interface UsuarioAuth {
  id: string;
  perfil_empresa_id: string | null;
  perfil_empleado_id: string | null;
  perfil_nombre: string | null;
}

/** Ejecuta un alta y convierte cualquier excepción en un error visible (y registrado en los logs). */
async function capturar<T>(que: string, fn: () => Promise<Res<T>>): Promise<Res<T>> {
  try {
    return await fn();
  } catch (e) {
    console.error(`${que} falló:`, e);
    return { ok: false, error: e instanceof Error ? e.message : 'Error inesperado' };
  }
}

/** Traduce los errores de Supabase Auth a mensajes para el usuario. */
export function mensajeAuth(e: { code?: string; message?: string } | null | undefined, enUso = 'Ese email ya tiene un usuario'): string {
  const c = e?.code ?? '';
  const m = (e?.message ?? '').toLowerCase();
  if (c === 'email_exists' || c === 'user_already_exists' || m.includes('already been registered') || m.includes('already exists')) return enUso;
  if (c === 'weak_password' || m.includes('password should') || m.includes('weak password')) {
    return 'La contraseña no cumple los requisitos de seguridad configurados en Supabase (Authentication → Policies → Password)';
  }
  if (c === 'email_address_invalid' || (m.includes('invalid') && m.includes('email'))) return 'Email inválido';
  if (c === 'over_request_rate_limit' || m.includes('rate limit')) return 'Demasiados intentos seguidos: esperá un minuto y volvé a probar';
  return e?.message || 'Error inesperado';
}

/** Busca un usuario de Auth por email (requiere la migración 0011). null = no existe o no se pudo consultar. */
async function buscarPorEmail(admin: Admin, email: string): Promise<UsuarioAuth | null> {
  const { data, error } = await admin.rpc('usuario_auth_por_email', { p_email: email });
  if (error) {
    console.error('usuario_auth_por_email (¿falta aplicar la migración 0011?):', error.message);
    return null;
  }
  return ((data as UsuarioAuth[] | null) ?? [])[0] ?? null;
}

/**
 * Crea el usuario de Auth y su perfil, todo o nada.
 * Si el email pertenece a un usuario sin perfil (alta anterior que falló a medias), lo reutiliza.
 */
export async function altaUsuario(p: Parameters<typeof altaUsuarioInterno>[0]): Promise<Res<{ id: string }>> {
  return capturar('Alta de usuario', () => altaUsuarioInterno(p));
}

async function altaUsuarioInterno(p: {
  email: string;
  password: string;
  perfil: DatosPerfil;
  metadata?: Record<string, unknown>;
  enUso?: string;
}): Promise<Res<{ id: string }>> {
  const admin = createAdminClient();
  const enUso = p.enUso ?? 'Ese email ya tiene un usuario';
  const existente = await buscarPorEmail(admin, p.email);

  let id: string;
  let creado = false;
  if (existente) {
    if (existente.perfil_empresa_id) return { ok: false, error: enUso };
    // Huérfano: se recupera con la contraseña nueva
    const { error } = await admin.auth.admin.updateUserById(existente.id, {
      password: p.password, email_confirm: true, ...(p.metadata ? { user_metadata: p.metadata } : {}),
    });
    if (error) return { ok: false, error: mensajeAuth(error, enUso) };
    id = existente.id;
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      email: p.email, password: p.password, email_confirm: true, ...(p.metadata ? { user_metadata: p.metadata } : {}),
    });
    if (error || !data.user) return { ok: false, error: mensajeAuth(error, enUso) };
    id = data.user.id;
    creado = true;
  }

  const { error } = await admin.from('perfiles').insert({ id, activo: true, ...p.perfil });
  if (error) {
    if (creado) await admin.auth.admin.deleteUser(id);
    return { ok: false, error: `No se pudo crear el perfil: ${error.message}` };
  }
  return { ok: true, data: { id } };
}

/**
 * Cambia email y contraseña de un usuario que ya tiene perfil (p. ej. nuevo celular o PIN de campo).
 * Si el email nuevo lo tiene un huérfano, lo libera; si lo tiene otro usuario activo, avisa quién.
 */
export async function actualizarAcceso(p: Parameters<typeof actualizarAccesoInterno>[0]): Promise<Res> {
  return capturar('Actualización de acceso', () => actualizarAccesoInterno(p));
}

async function actualizarAccesoInterno(p: { id: string; email: string; password: string; enUso?: string; empresaId?: string }): Promise<Res> {
  const admin = createAdminClient();
  const otro = await buscarPorEmail(admin, p.email);
  if (otro && otro.id !== p.id) {
    if (otro.perfil_empresa_id) {
      const mismaEmpresa = !!p.empresaId && otro.perfil_empresa_id === p.empresaId;
      return { ok: false, error: p.enUso ?? `Ya lo usa otro usuario${mismaEmpresa && otro.perfil_nombre ? ` (${otro.perfil_nombre})` : ''}` };
    }
    await admin.auth.admin.deleteUser(otro.id);
  }
  const { error } = await admin.auth.admin.updateUserById(p.id, { email: p.email, password: p.password, email_confirm: true });
  if (error) return { ok: false, error: mensajeAuth(error, p.enUso) };
  return { ok: true, data: undefined };
}
