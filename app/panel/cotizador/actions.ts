'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { cotizar, ETIQUETAS_PARAMETROS, type DatosServicio, type ParametrosCosto } from '@/lib/domain/cotizador';
import { createClient } from '@/lib/supabase/server';
import { id, idOpc, leer, numero, texto, textoLibre } from '@/lib/validacion';

type R = Resultado<unknown>;

const esquemaCotizacion = z.object({
  personas: numero('Cantidad de personas inválida'),
  horasDia: numero('Horas por día inválidas').refine((v) => v <= 24, { error: 'Horas por día: máximo 24' }),
  diasSemana: numero('Días por semana inválidos').refine((v) => v <= 7, { error: 'Días por semana: máximo 7' }),
  diasFinde: numero('Días de fin de semana inválidos').refine((v) => v <= 2, { error: 'Días de fin de semana: máximo 2' }),
  pctNocturno: numero('% nocturno inválido').refine((v) => v <= 100, { error: '% nocturno: máximo 100' }),
  materialesMes: numero('Materiales inválidos'),
  equiposMes: numero('Equipos inválidos'),
  otrosMes: numero('Otros costos inválidos'),
  destinatario: texto('Indicá el destinatario', 200),
  descripcion: textoLibre(),
  prospecto_id: idOpc('Prospecto inválido'),
  cliente_id: idOpc('Cliente inválido'),
  validez_dias: numero('Validez inválida').transform((v) => v || 15),
});

export async function guardarCotizacion(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('cotizador.usar');
  const p = leer(esquemaCotizacion, fd);
  if (!p.ok) return p;
  const { destinatario, descripcion, prospecto_id, cliente_id, validez_dias, ...resto } = p.data;
  const datos: DatosServicio = resto;
  const supabase = await createClient();
  const { data: par } = await supabase.from('cotizador_parametros').select('id, valores').order('version', { ascending: false }).limit(1).single();
  if (!par) return { ok: false, error: 'No hay parámetros de costo cargados' };
  const resultado = cotizar(datos, par.valores as ParametrosCosto);
  const { data, error } = await supabase.from('cotizaciones').insert({
    empresa_id: perfil.empresa_id, destinatario, descripcion, prospecto_id, cliente_id,
    datos, parametros_id: par.id, resultado, total_mensual: resultado.totalConIva, validez_dias,
  }).select('id').single();
  if (error) return { ok: false, error: errorDe(error) };
  redirect(`/panel/cotizador/${data.id}`);
}

const esquemaEstado = z.object({
  id: id('Cotización inválida'),
  estado: z.enum(['borrador', 'enviada', 'aceptada', 'rechazada'], { error: 'Estado inválido' }),
});

export async function cambiarEstadoCotizacion(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('cotizador.usar');
  const p = leer(esquemaEstado, fd);
  if (!p.ok) return p;
  const supabase = await createClient();
  const { error } = await supabase.from('cotizaciones').update({ estado: p.data.estado }).eq('id', p.data.id);
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath(`/panel/cotizador/${p.data.id}`);
  return { ok: true };
}

const esquemaParametros = z.object(
  Object.fromEntries(Object.keys(ETIQUETAS_PARAMETROS).map((k) => [k, numero(`Valor inválido en ${k}`)])),
);

/** Cambiar parámetros crea una versión nueva; las propuestas emitidas conservan la suya. */
export async function nuevaVersionParametros(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('cotizador.usar');
  const p = leer(esquemaParametros, fd);
  if (!p.ok) return p;
  const supabase = await createClient();
  const { error } = await supabase.from('cotizador_parametros').insert({ empresa_id: perfil.empresa_id, valores: p.data, version: 0 });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/cotizador');
  return { ok: true, mensaje: 'Nueva versión de parámetros guardada' };
}
