import 'server-only';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import type { Permiso, Superficie, Alcance } from './domain/permisos';
import { createClient } from './supabase/server';

export interface ConfigEmpresa {
  tolerancia_min: number;
  jornada_normal_min: number;
  nocturna_inicio: string;
  nocturna_fin: string;
  ventana_sin_senal_h: number;
  ventana_cobertura_min: number;
  exigir_geocerca: boolean;
  exigir_selfie: boolean;
  /** 'entrada' = selfie sólo al entrar; 'todos' = entrada y salida; 'nunca'. */
  selfie_modo?: 'entrada' | 'todos' | 'nunca';
  /** Entrada/salida sin QR del sitio quedan observadas para revisión. */
  exigir_qr?: boolean;
  permitir_fuera_geocerca: boolean;
  precision_max_m: number;
  stock_permite_negativo: boolean;
  periodo_liquidacion: 'semanal' | 'quincenal' | 'mensual';
  recargo_extra_pct: number;
  recargo_nocturno_pct: number;
  recargo_feriado_pct: number;
  reclamos_limite_hora: number;
  /** Valores por defecto del presupuesto por trabajo (cotizador). */
  presupuesto_localidad?: string;
  presupuesto_valor_hora?: number;
  presupuesto_anticipo_pct?: number;
  presupuesto_validez_dias?: number;
  presupuesto_forma_pago?: string;
  /** Pedidos: % por encima del promedio de 3 meses que se tolera antes de observar (defecto 20). */
  pedidos_tolerancia_pct?: number;
  /** Pedidos: días máximos entre la aprobación y la entrega firmada (defecto 7). */
  pedidos_dias_reparto?: number;
  /** La Dirección ocultó la tarjeta de primeros pasos del panel. */
  onboarding_oculto?: boolean;
  /** El personal de oficina (superficie panel) debe usar doble factor. */
  exigir_2fa?: boolean;
  /** Los usuarios pueden recibir los avisos por WhatsApp (tiene costo por mensaje). */
  whatsapp_activo?: boolean;
}

export interface Perfil {
  id: string;
  nombre: string;
  email: string | null;
  empresa_id: string;
  empleado_id: string | null;
  cliente_id: string | null;
  rol: { id: string; clave: string; nombre: string; superficie: Superficie; alcance: Alcance };
  permisos: Set<string>;
  /** Tiene el doble factor activado (TOTP verificado). */
  mfa: boolean;
  empresa: { id: string; nombre: string; codigo: string; logo_path: string | null; zona_horaria: string; moneda: string; config: ConfigEmpresa };
}

export { celularDeEmail, DOMINIO_CAMPO, emailDeCelular } from './domain/campo';

/** Cookie que recuerda el código de empresa en el celular (no es secreto). */
export const COOKIE_EMPRESA = 'jx_empresa';

export const getPerfil = cache(async (): Promise<Perfil | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: p } = await supabase
    .from('perfiles')
    .select(
      'id, nombre, email, empresa_id, empleado_id, cliente_id, activo, roles(id, clave, nombre, superficie, alcance, rol_permisos(permiso)), empresas(id, nombre, codigo, logo_path, zona_horaria, moneda, config)',
    )
    .eq('id', user.id)
    .maybeSingle();
  if (!p || !p.activo) return null;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rol = p.roles as any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const empresa = p.empresas as any;
  if (!empresa) return null; // empresa suspendida: la RLS no la deja leer
  return {
    id: p.id,
    nombre: p.nombre,
    email: p.email,
    empresa_id: p.empresa_id,
    empleado_id: p.empleado_id,
    cliente_id: p.cliente_id,
    rol: { id: rol.id, clave: rol.clave, nombre: rol.nombre, superficie: rol.superficie, alcance: rol.alcance },
    permisos: new Set((rol.rol_permisos ?? []).map((x: { permiso: string }) => x.permiso)),
    mfa: (user.factors ?? []).some((f) => f.status === 'verified'),
    empresa,
  };
});

export async function requirePerfil(superficie?: Superficie): Promise<Perfil> {
  const perfil = await getPerfil();
  if (!perfil) {
    const destino = superficie === 'campo' ? '/campo/login' : '/login';
    redirect((await empresaSuspendida()) ? `${destino}?suspendida=1` : destino);
  }
  if (superficie && perfil.rol.superficie !== superficie && perfil.rol.clave !== 'direccion') {
    redirect(destinoPorSuperficie(perfil.rol.superficie));
  }
  return perfil;
}

/** Guarda de página/acción: exige el permiso (la base lo vuelve a verificar por RLS). */
export async function requirePermiso(...permisos: Permiso[]): Promise<Perfil> {
  const perfil = await requirePerfil();
  exigirDobleFactor(perfil);
  if (!permisos.some((p) => perfil.permisos.has(p))) redirect('/panel?denegado=1');
  return perfil;
}

/** La empresa exige doble factor al personal de oficina: primero tiene que activarlo en Mi cuenta. */
export function exigirDobleFactor(perfil: Perfil): void {
  if (perfil.empresa.config.exigir_2fa && perfil.rol.superficie === 'panel' && !perfil.mfa) redirect('/panel/cuenta?exigido=1');
}

/** Por qué un usuario con sesión no tiene acceso (empresa suspendida), o null. */
export async function empresaSuspendida(): Promise<{ nombre: string; motivo: string | null } | null> {
  const supabase = await createClient();
  const { data } = await supabase.rpc('estado_mi_empresa');
  const e = (data as { nombre: string; activa: boolean; motivo: string | null }[] | null)?.[0];
  return e && !e.activa ? { nombre: e.nombre, motivo: e.motivo } : null;
}

export function destinoPorSuperficie(s: Superficie): string {
  return s === 'campo' ? '/campo' : s === 'portal' ? '/portal' : '/panel';
}

export type Resultado<T = undefined> = { ok: true; data?: T; mensaje?: string } | { ok: false; error: string };

export function errorDe(e: unknown): string {
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: string }).message);
  return 'Error inesperado';
}
