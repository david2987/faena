import 'server-only';
import { cache } from 'react';
import { createClient } from './supabase/server';

/** Plan de la propia empresa con su uso (función `mi_plan`, migración 0017). */
export interface MiPlan {
  plan: string;
  nombre: string;
  precio_mensual: number | null;
  moneda: string;
  es_prueba: boolean;
  vence_el: string | null;
  max_empleados: number | null;
  max_sitios: number | null;
  max_usuarios: number | null;
  uso_empleados: number;
  uso_sitios: number;
  uso_usuarios: number;
}

export const getMiPlan = cache(async (): Promise<MiPlan | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('mi_plan');
  if (error) return null; // p. ej. migración 0017 sin aplicar: el panel sigue funcionando
  return ((data as MiPlan[] | null) ?? [])[0] ?? null;
});
