'use server';
import { revalidatePath } from 'next/cache';
import { errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

type R = Resultado<unknown>;
const NUM = ['tolerancia_min', 'jornada_normal_min', 'ventana_sin_senal_h', 'ventana_cobertura_min', 'precision_max_m', 'recargo_extra_pct', 'recargo_nocturno_pct', 'recargo_feriado_pct', 'reclamos_limite_hora'];
const BOOL = ['exigir_geocerca', 'exigir_qr', 'permitir_fuera_geocerca', 'stock_permite_negativo'];
const MODOS_SELFIE = ['entrada', 'todos', 'nunca'];

export async function guardarConfiguracion(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('configuracion.gestionar');
  const config: Record<string, unknown> = { ...perfil.empresa.config };
  for (const k of NUM) config[k] = Number(fd.get(k) ?? 0);
  for (const k of BOOL) config[k] = fd.get(k) === 'on';
  config.nocturna_inicio = String(fd.get('nocturna_inicio') || '21:00');
  config.nocturna_fin = String(fd.get('nocturna_fin') || '06:00');
  config.periodo_liquidacion = String(fd.get('periodo_liquidacion') || 'quincenal');
  const selfie = String(fd.get('selfie_modo') ?? 'entrada');
  config.selfie_modo = MODOS_SELFIE.includes(selfie) ? selfie : 'entrada';
  config.exigir_selfie = config.selfie_modo !== 'nunca'; // compatibilidad
  if ((config.ventana_sin_senal_h as number) < 1 || (config.ventana_sin_senal_h as number) > 720) return { ok: false, error: 'Ventana sin señal: entre 1 y 720 h' };
  const supabase = await createClient();
  const { error } = await supabase.from('empresas').update({
    nombre: String(fd.get('nombre') ?? perfil.empresa.nombre), cuit: String(fd.get('cuit') || ''), direccion: String(fd.get('direccion') || ''),
    telefono: String(fd.get('telefono') || ''), email: String(fd.get('email') || ''),
    zona_horaria: String(fd.get('zona_horaria') || perfil.empresa.zona_horaria), moneda: String(fd.get('moneda') || 'ARS'), config,
  }).eq('id', perfil.empresa_id);
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel', 'layout');
  return { ok: true, mensaje: 'Configuración guardada' };
}

export async function agregarZona(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('configuracion.gestionar');
  const nombre = String(fd.get('nombre') ?? '').trim();
  if (!nombre) return { ok: false, error: 'Nombre obligatorio' };
  const supabase = await createClient();
  const { error } = await supabase.from('zonas').insert({ empresa_id: perfil.empresa_id, nombre });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/configuracion');
  return { ok: true };
}

export async function agregarFeriado(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('configuracion.gestionar');
  const supabase = await createClient();
  const { error } = await supabase.from('feriados').upsert({ empresa_id: perfil.empresa_id, fecha: String(fd.get('fecha')), nombre: String(fd.get('nombre') || 'Feriado') }, { onConflict: 'empresa_id,fecha' });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/configuracion');
  return { ok: true };
}

export async function quitarFeriado(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('configuracion.gestionar');
  const supabase = await createClient();
  const { error } = await supabase.from('feriados').delete().eq('id', String(fd.get('id')));
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/configuracion');
  return { ok: true };
}
