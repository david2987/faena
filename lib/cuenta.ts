import 'server-only';
import { cache } from 'react';
import { celularDeEmail, DOMINIO_CAMPO } from './domain/campo';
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

/** Preferencias de aviso del usuario, con el número precargado (celular de campo o teléfono). */
export async function getPreferenciasAviso(perfil: { id: string; email: string | null; rol: { superficie: string }; empresa: { config: { whatsapp_activo?: boolean } } }) {
  const supabase = await createClient();
  const [{ data: pref }, { data: p }] = await Promise.all([
    supabase.from('preferencias_aviso').select('push, whatsapp, whatsapp_numero').eq('perfil_id', perfil.id).maybeSingle(),
    supabase.from('perfiles').select('telefono').eq('id', perfil.id).maybeSingle(),
  ]);
  const celular = perfil.rol.superficie === 'campo' && perfil.email?.endsWith(DOMINIO_CAMPO) ? celularDeEmail(perfil.email) : null;
  return {
    push: pref?.push ?? true,
    whatsapp: pref?.whatsapp ?? false,
    numero: pref?.whatsapp_numero ?? celular ?? p?.telefono ?? '',
    whatsappHabilitado: !!perfil.empresa.config.whatsapp_activo,
  };
}
