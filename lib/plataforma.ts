import 'server-only';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { createClient } from './supabase/server';

/**
 * Administración de la plataforma (backoffice /admin). Estos usuarios no pertenecen a
 * ninguna empresa: se cargan en la tabla `plataforma_admins` (migración 0016) con
 * `npm run plataforma:admin`. La base vuelve a verificar el rol en cada función.
 */
export interface AdminPlataforma {
  id: string;
  email: string;
}

export const getAdminPlataforma = cache(async (): Promise<AdminPlataforma | null> => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: es } = await supabase.rpc('es_plataforma_admin');
  return es ? { id: user.id, email: user.email ?? '' } : null;
});

export async function requireAdminPlataforma(): Promise<AdminPlataforma> {
  const admin = await getAdminPlataforma();
  if (!admin) redirect('/login?next=/admin');
  return admin;
}

export interface EmpresaPlataforma {
  id: string;
  nombre: string;
  codigo: string;
  activa: boolean;
  suspendida_motivo: string | null;
  suspendida_en: string | null;
  created_at: string;
  plan: string;
  plan_nombre: string;
  es_prueba: boolean;
  vence_el: string | null;
  usuarios: number;
  empleados_activos: number;
  sitios: number;
  fichajes_30d: number;
  ultimo_fichaje: string | null;
}

export interface Plan {
  clave: string;
  nombre: string;
  descripcion: string | null;
  precio_mensual: number | null;
  moneda: string;
  max_empleados: number | null;
  max_sitios: number | null;
  max_usuarios: number | null;
  dias_prueba: number | null;
  dias_gracia: number;
  orden: number;
  activo: boolean;
}

export interface PagoEmpresa {
  id: string;
  fecha: string;
  monto: number;
  moneda: string;
  plan: string | null;
  cubre_hasta: string;
  medio: string | null;
  nota: string | null;
  created_at: string;
}
