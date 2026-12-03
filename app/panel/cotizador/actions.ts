'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { cotizar, ETIQUETAS_PARAMETROS, type DatosServicio, type ParametrosCosto } from '@/lib/domain/cotizador';
import { createClient } from '@/lib/supabase/server';

type R = Resultado<unknown>;

const n = (fd: FormData, k: string) => Number(fd.get(k) || 0);

export async function guardarCotizacion(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('cotizador.usar');
  const supabase = await createClient();
  const { data: par } = await supabase.from('cotizador_parametros').select('id, valores').order('version', { ascending: false }).limit(1).single();
  if (!par) return { ok: false, error: 'No hay parámetros de costo cargados' };
  const datos: DatosServicio = {
    personas: n(fd, 'personas'), horasDia: n(fd, 'horasDia'), diasSemana: n(fd, 'diasSemana'), diasFinde: n(fd, 'diasFinde'),
    pctNocturno: n(fd, 'pctNocturno'), materialesMes: n(fd, 'materialesMes'), equiposMes: n(fd, 'equiposMes'), otrosMes: n(fd, 'otrosMes'),
  };
  const destinatario = String(fd.get('destinatario') ?? '').trim();
  if (!destinatario) return { ok: false, error: 'Indicá el destinatario' };
  const resultado = cotizar(datos, par.valores as ParametrosCosto);
  const { data, error } = await supabase.from('cotizaciones').insert({
    empresa_id: perfil.empresa_id, destinatario, descripcion: String(fd.get('descripcion') || ''),
    prospecto_id: String(fd.get('prospecto_id') || '') || null, cliente_id: String(fd.get('cliente_id') || '') || null,
    datos, parametros_id: par.id, resultado, total_mensual: resultado.totalConIva, validez_dias: n(fd, 'validez_dias') || 15,
  }).select('id').single();
  if (error) return { ok: false, error: errorDe(error) };
  redirect(`/panel/cotizador/${data.id}`);
}

export async function cambiarEstadoCotizacion(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('cotizador.usar');
  const estado = String(fd.get('estado'));
  if (!['borrador', 'enviada', 'aceptada', 'rechazada'].includes(estado)) return { ok: false, error: 'Estado inválido' };
  const supabase = await createClient();
  const { error } = await supabase.from('cotizaciones').update({ estado }).eq('id', String(fd.get('id')));
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath(`/panel/cotizador/${fd.get('id')}`);
  return { ok: true };
}

/** Cambiar parámetros crea una versión nueva; las propuestas emitidas conservan la suya. */
export async function nuevaVersionParametros(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('cotizador.usar');
  const valores = Object.fromEntries(Object.keys(ETIQUETAS_PARAMETROS).map((k) => [k, Number(fd.get(k) || 0)]));
  const supabase = await createClient();
  const { error } = await supabase.from('cotizador_parametros').insert({ empresa_id: perfil.empresa_id, valores, version: 0 });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/cotizador');
  return { ok: true, mensaje: 'Nueva versión de parámetros guardada' };
}
