'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { diasEntre, fechaLocal } from '@/lib/domain/tz';
import { calcularItem, CONFIG_PRENOMINA_POR_DEFECTO, type TipoPeriodo } from '@/lib/domain/prenomina';
import { resumir } from '@/lib/domain/horas';
import { calcularHorasPeriodo } from '@/lib/horasServidor';
import { createClient } from '@/lib/supabase/server';

type R = Resultado<unknown>;

export async function crearPrenomina(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('prenomina.generar');
  const p = z.object({
    nombre: z.string().trim().min(2),
    tipo_periodo: z.enum(['semanal', 'quincenal', 'mensual', 'libre']),
    desde: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    hasta: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { ok: false, error: 'Completá nombre y período' };
  if (p.data.hasta < p.data.desde) return { ok: false, error: 'El período es inválido' };
  const supabase = await createClient();
  const { data, error } = await supabase.from('prenominas').insert({ ...p.data, empresa_id: perfil.empresa_id }).select('id').single();
  if (error) return { ok: false, error: errorDe(error) };
  const r = await recalcular(data.id);
  if (!r.ok) return r;
  redirect(`/panel/prenomina/${data.id}`);
}

async function recalcular(id: string): Promise<R> {
  const perfil = await requirePermiso('prenomina.generar');
  const supabase = await createClient();
  const { data: pn } = await supabase.from('prenominas').select('*').eq('id', id).single();
  if (!pn) return { ok: false, error: 'Prenómina inexistente' };
  if (pn.estado === 'validada') return { ok: false, error: 'La prenómina está validada: no admite cambios' };

  const [{ data: empleados }, { data: existentes }, { data: faltas }, { data: licNoPagas }, horas] = await Promise.all([
    supabase.from('empleados').select('*').neq('estado', 'baja'),
    supabase.from('prenomina_items').select('empleado_id, bonos, descuentos').eq('prenomina_id', id),
    supabase.from('faltas').select('empleado_id, motivo, estado, sitios(zona_horaria), turnos!faltas_turno_id_fkey(inicio)').not('empleado_id', 'is', null),
    supabase.from('licencias').select('empleado_id, desde, hasta').eq('estado', 'aprobada').eq('paga', false).lte('desde', pn.hasta).gte('hasta', pn.desde),
    calcularHorasPeriodo(perfil, pn.desde, pn.hasta),
  ]);
  const ajustes = new Map((existentes ?? []).map((x) => [x.empleado_id, x]));
  const c = perfil.empresa.config;
  const cfg = {
    ...CONFIG_PRENOMINA_POR_DEFECTO,
    recargoExtraPct: c.recargo_extra_pct ?? 50,
    recargoNocturnoPct: c.recargo_nocturno_pct ?? 20,
    recargoFeriadoPct: c.recargo_feriado_pct ?? 100,
    jornadaNormalMin: c.jornada_normal_min ?? 480,
  };

  // Faltas injustificadas del período: sin entrada no justificadas, o por licencia NO paga
  const injust = new Map<string, number>();
  for (const f of faltas ?? []) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ini = (f.turnos as any)?.inicio; const tz = (f.sitios as any)?.zona_horaria ?? perfil.empresa.zona_horaria;
    if (!ini) continue;
    const dia = fechaLocal(new Date(ini), tz);
    if (dia < pn.desde || dia > pn.hasta) continue;
    const cuenta = (f.motivo === 'sin_entrada' && f.estado !== 'justificada')
      || (f.motivo === 'licencia' && (licNoPagas ?? []).some((l) => l.empleado_id === f.empleado_id && l.desde <= dia && l.hasta >= dia));
    if (cuenta) injust.set(f.empleado_id!, (injust.get(f.empleado_id!) ?? 0) + 1);
  }

  const dias = diasEntre(pn.desde, pn.hasta);
  const vacio = resumir([]);
  const items = (empleados ?? [])
    .filter((e) => horas.resumen.has(e.id) || e.modalidad === 'mensual')
    .map((e) => {
      const h = horas.resumen.get(e.id) ?? vacio;
      const aj = ajustes.get(e.id);
      const it = calcularItem({
        empleado: { ...e, valor_hora: Number(e.valor_hora), valor_jornal: Number(e.valor_jornal), sueldo_mensual: Number(e.sueldo_mensual),
          recargo_extra_pct: e.recargo_extra_pct == null ? null : Number(e.recargo_extra_pct),
          recargo_nocturno_pct: e.recargo_nocturno_pct == null ? null : Number(e.recargo_nocturno_pct),
          recargo_feriado_pct: e.recargo_feriado_pct == null ? null : Number(e.recargo_feriado_pct) },
        horas: h, faltasInjustificadas: injust.get(e.id) ?? 0, diasPeriodo: dias, tipoPeriodo: pn.tipo_periodo as TipoPeriodo,
        bonos: Number(aj?.bonos ?? 0), descuentos: Number(aj?.descuentos ?? 0),
      }, cfg);
      return {
        empresa_id: perfil.empresa_id, prenomina_id: id, empleado_id: e.id, modalidad: e.modalidad,
        jornadas: h.jornadas, min_trabajados: h.trabajadosMin, min_normales: h.normalesMin, min_extra: h.extraMin,
        min_nocturnos: h.nocturnosMin, min_feriado: h.feriadoMin, min_retardo: h.retardoMin,
        min_salida_anticipada: h.salidaAnticipadaMin, jornadas_incompletas: h.incompletas, faltas_injustificadas: injust.get(e.id) ?? 0,
        basico: it.basico, importe_extra: it.importeExtra, importe_nocturno: it.importeNocturno, importe_feriado: it.importeFeriado,
        descuento_retardos: it.descuentoRetardos, descuento_faltas: it.descuentoFaltas, bonos: it.bonos, descuentos: it.descuentos,
        total: it.total, detalle: { valor_hora: it.valorHora },
      };
    });

  const del = await supabase.from('prenomina_items').delete().eq('prenomina_id', id);
  if (del.error) return { ok: false, error: errorDe(del.error) };
  if (items.length) {
    const ins = await supabase.from('prenomina_items').insert(items);
    if (ins.error) return { ok: false, error: errorDe(ins.error) };
  }
  const total = items.reduce((a, i) => a + i.total, 0);
  await supabase.from('prenominas').update({ calculada_en: new Date().toISOString(), total }).eq('id', id);
  revalidatePath(`/panel/prenomina/${id}`);
  return { ok: true, mensaje: `Calculada: ${items.length} personas` };
}

export async function recalcularPrenomina(_: R | null, fd: FormData): Promise<R> {
  return recalcular(String(fd.get('id')));
}

export async function ajustarItem(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('prenomina.generar');
  const id = String(fd.get('prenomina_id'));
  const supabase = await createClient();
  const { error } = await supabase.from('prenomina_items')
    .update({ bonos: Number(fd.get('bonos') || 0), descuentos: Number(fd.get('descuentos') || 0) })
    .eq('id', String(fd.get('item_id')));
  if (error) return { ok: false, error: errorDe(error) };
  return recalcular(id);
}

export async function validarPrenomina(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('prenomina.validar');
  const supabase = await createClient();
  const { error } = await supabase.rpc('validar_prenomina', { p_id: String(fd.get('id')) });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath(`/panel/prenomina/${fd.get('id')}`);
  return { ok: true, mensaje: 'Prenómina validada y congelada' };
}
