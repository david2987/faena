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
  usuarios: number;
  empleados_activos: number;
  sitios: number;
  fichajes_30d: number;
  ultimo_fichaje: string | null;
}
