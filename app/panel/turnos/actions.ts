'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { desdeHoraLocal, sumarDias } from '@/lib/domain/tz';
import { createClient } from '@/lib/supabase/server';

type R = Resultado<unknown>;

/** Construye inicio/fin en la hora del sitio. Si fin <= inicio, el turno termina al día siguiente (nocturno). */
function armarTurno(fecha: string, hIni: string, hFin: string, tz: string) {
  const inicio = desdeHoraLocal(fecha, hIni, tz);
  let fin = desdeHoraLocal(fecha, hFin, tz);
  if (fin <= inicio) fin = desdeHoraLocal(sumarDias(fecha, 1), hFin, tz);
  const horas = (fin.getTime() - inicio.getTime()) / 3600000;
  if (horas < 4 || horas > 12) throw new Error('Los turnos duran entre 4 y 12 horas');
  return { inicio: inicio.toISOString(), fin: fin.toISOString() };
}

const base = z.object({
  sitio_id: z.string().uuid('Elegí un sitio'),
  empleado_id: z.string().uuid().optional().or(z.literal('')),
  hora_inicio: z.string().regex(/^\d{2}:\d{2}$/),
  hora_fin: z.string().regex(/^\d{2}:\d{2}$/),
  pausa_min: z.coerce.number().int().min(0).max(180).default(0),
});

async function tzSitio(sitioId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from('sitios').select('zona_horaria').eq('id', sitioId).single();
  return data?.zona_horaria ?? 'America/Argentina/Buenos_Aires';
}

export async function crearTurno(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('turnos.gestionar');
  const p = base.extend({ fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  try {
    const tz = await tzSitio(p.data.sitio_id);
    const t = armarTurno(p.data.fecha, p.data.hora_inicio, p.data.hora_fin, tz);
    const supabase = await createClient();
    const { error } = await supabase.from('turnos').insert({
      empresa_id: perfil.empresa_id, sitio_id: p.data.sitio_id, empleado_id: p.data.empleado_id || null,
      pausa_min: p.data.pausa_min, ...t,
    });
    if (error) throw error;
  } catch (e) {
    return { ok: false, error: errorDe(e) };
  }
  revalidatePath('/panel/turnos');
  return { ok: true, mensaje: 'Turno creado' };
}

/** Patrón semanal / carga masiva: mismos horarios en los días elegidos de un rango. */
export async function cargaMasiva(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('turnos.gestionar');
  const p = base
    .extend({ desde: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), hasta: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })
    .safeParse(Object.fromEntries(fd));
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const dias = new Set(fd.getAll('dias').map(Number)); // 0=lun … 6=dom
  if (dias.size === 0) return { ok: false, error: 'Elegí al menos un día de la semana' };
  try {
    const tz = await tzSitio(p.data.sitio_id);
    const filas = [];
    for (let f = p.data.desde; f <= p.data.hasta; f = sumarDias(f, 1)) {
      const dow = (new Date(f + 'T12:00:00Z').getUTCDay() + 6) % 7;
      if (!dias.has(dow)) continue;
      filas.push({
        empresa_id: perfil.empresa_id, sitio_id: p.data.sitio_id, empleado_id: p.data.empleado_id || null,
        pausa_min: p.data.pausa_min, ...armarTurno(f, p.data.hora_inicio, p.data.hora_fin, tz),
      });
      if (filas.length > 400) throw new Error('Máximo 400 turnos por carga');
    }
    const supabase = await createClient();
    const { error } = await supabase.from('turnos').insert(filas);
    if (error) throw error;
    revalidatePath('/panel/turnos');
    return { ok: true, mensaje: `${filas.length} turnos creados` };
  } catch (e) {
    return { ok: false, error: errorDe(e) };
  }
}

export async function duplicarSemana(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('turnos.gestionar');
  const desde = String(fd.get('desde'));
  const hasta = String(fd.get('hasta'));
  const supabase = await createClient();
  const { data, error } = await supabase.from('turnos').select('sitio_id, empleado_id, inicio, fin, pausa_min')
    .gte('inicio', desde).lt('inicio', hasta).neq('estado', 'cancelado').eq('es_cobertura', false);
  if (error) return { ok: false, error: errorDe(error) };
  if (!data?.length) return { ok: false, error: 'No hay turnos en la semana para duplicar' };
  const semana = 7 * 86400000;
  const { error: e2 } = await supabase.from('turnos').insert(data.map((t) => ({
    ...t, empresa_id: perfil.empresa_id,
    inicio: new Date(Date.parse(t.inicio) + semana).toISOString(),
    fin: new Date(Date.parse(t.fin) + semana).toISOString(),
  })));
  if (e2) return { ok: false, error: errorDe(e2) };
  revalidatePath('/panel/turnos');
  return { ok: true, mensaje: `${data.length} turnos copiados a la semana siguiente` };
}

export async function cancelarTurno(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('turnos.gestionar');
  const supabase = await createClient();
  const { error } = await supabase.from('turnos').update({ estado: 'cancelado' }).eq('id', String(fd.get('id'))).eq('estado', 'planificado');
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/turnos');
  return { ok: true };
}

export async function asignarVacante(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('turnos.gestionar');
  const supabase = await createClient();
  const { error } = await supabase.from('turnos').update({ empleado_id: String(fd.get('empleado_id')) || null })
    .eq('id', String(fd.get('id'))).eq('estado', 'planificado');
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/turnos');
  return { ok: true };
}
