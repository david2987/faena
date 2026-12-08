import 'server-only';
/* eslint-disable @typescript-eslint/no-explicit-any -- filas sin tipar del cliente de Supabase */
import type { Perfil } from './auth';
import { rangoDias } from './consultas';
import { formatearMinutos } from './domain/horas';
import { agrupar, diasSolapados, horasEntre, pct, promedio, type DefReporte } from './domain/reportes';
import { fechaLocal } from './domain/tz';
import { dinero, ETIQUETA_ESTADO, MOTIVOS_FICHAJE, numero } from './formato';
import { calcularHorasPeriodo } from './horasServidor';
import { createClient } from './supabase/server';

export type TipoCol = 'texto' | 'entero' | 'decimal' | 'dinero' | 'pct' | 'minutos' | 'horas' | 'fecha' | 'estado';
export interface Col { clave: string; titulo: string; tipo?: TipoCol; barra?: boolean; ancho?: number }
export type Fila = Record<string, string | number | null>;
export interface Kpi { etiqueta: string; valor: string; detalle?: string; tono?: 'ok' | 'alerta' | 'peligro' }
export interface ResultadoReporte { columnas: Col[]; filas: Fila[]; kpis: Kpi[]; nota?: string }

export interface FiltrosReporte { desde: string; hasta: string; sitioId?: string }

interface Ctx extends FiltrosReporte {
  perfil: Perfil;
  sb: Awaited<ReturnType<typeof createClient>>;
  r: { desde: string; hasta: string };
  tz: string;
  m: string;
  sitioNombre?: string;
}

const nombre = (e: any) => (e ? `${e.apellido ?? ''}, ${e.nombre ?? ''}`.replace(/^, |, $/g, '') : '—');
const n1 = (v: number | null) => (v == null ? null : Math.round(v * 10) / 10);
const fmtH = (v: number | null) => (v == null ? '—' : `${numero(v, 1)} h`);
const fmtPct = (v: number | null) => (v == null ? '—' : `${numero(v, 1)}%`);
/** Siempre falla en voz alta: un reporte vacío por un error de permisos confunde. */
function datos<T>(res: { data: T[] | null; error: { message: string } | null }, que: string): T[] {
  if (res.error) throw new Error(`No se pudo leer ${que}: ${res.error.message}`);
  return res.data ?? [];
}

type Ejecutor = (c: Ctx) => Promise<ResultadoReporte>;

const EJECUTORES: Record<string, Ejecutor> = {
  // ---------------- Dirección ----------------
  'resumen-sitios': async (c) => {
    let qs = c.sb.from('sitios').select('id, nombre').order('nombre');
    let qt = c.sb.from('turnos').select('sitio_id, estado').gte('inicio', c.r.desde).lt('inicio', c.r.hasta).neq('estado', 'cancelado');
    let qf = c.sb.from('faltas').select('sitio_id, estado').gte('detectada_en', c.r.desde).lt('detectada_en', c.r.hasta);
    let qc = c.sb.from('stock_movimientos').select('sitio_id, cantidad, costo_unitario').eq('tipo', 'consumo').gte('created_at', c.r.desde).lt('created_at', c.r.hasta);
    let qr = c.sb.from('recorridos').select('sitio_id, cumplimiento_pct').eq('estado', 'cerrado').gte('cerrado_en', c.r.desde).lt('cerrado_en', c.r.hasta);
    let qe = c.sb.from('reclamos').select('sitio_id').gte('created_at', c.r.desde).lt('created_at', c.r.hasta);
    if (c.sitioId) {
      qs = qs.eq('id', c.sitioId); qt = qt.eq('sitio_id', c.sitioId); qf = qf.eq('sitio_id', c.sitioId);
      qc = qc.eq('sitio_id', c.sitioId); qr = qr.eq('sitio_id', c.sitioId); qe = qe.eq('sitio_id', c.sitioId);
    }
    const [s, t, f, co, re, rc, horas] = await Promise.all([qs, qt, qf, qc, qr, qe, calcularHorasPeriodo(c.perfil, c.desde, c.hasta)]);
    const sitios = datos(s, 'sitios'), turnos = datos(t, 'turnos'), faltas = datos(f, 'faltas');
    const consumos = datos(co, 'consumos'), recorridos = datos(re, 'recorridos'), reclamos = datos(rc, 'reclamos');
    const filas = sitios.map((x: any) => {
      const ts = turnos.filter((y: any) => y.sitio_id === x.id);
      const presentes = ts.filter((y: any) => y.estado === 'en_curso' || y.estado === 'completado').length;
      const fs = faltas.filter((y: any) => y.sitio_id === x.id);
      const rs = recorridos.filter((y: any) => y.sitio_id === x.id);
      return {
        sitio: x.nombre, turnos: ts.length, cobertura: pct(presentes, ts.length), faltas: fs.length,
        cubiertas: fs.filter((y: any) => y.estado === 'cubierta').length,
        horas: horas.jornadas.filter((j) => j.sitio === x.nombre).reduce((a, j) => a + j.trabajadosMin, 0),
        materiales: Math.round(consumos.filter((y: any) => y.sitio_id === x.id).reduce((a: number, y: any) => a + Number(y.cantidad) * Number(y.costo_unitario ?? 0), 0)),
        recorridos: rs.length, cumplimiento: n1(promedio(rs.map((y: any) => Number(y.cumplimiento_pct)))),
        reclamos: reclamos.filter((y: any) => y.sitio_id === x.id).length,
      };
    }).filter((x) => x.turnos || x.materiales || x.reclamos || x.recorridos || x.horas);
    const tot = (k: keyof (typeof filas)[number]) => filas.reduce((a, x) => a + Number(x[k] ?? 0), 0);
    return {
      columnas: [
        { clave: 'sitio', titulo: 'Sitio', ancho: 26 }, { clave: 'turnos', titulo: 'Turnos', tipo: 'entero' },
        { clave: 'cobertura', titulo: 'Cobertura', tipo: 'pct', barra: true }, { clave: 'faltas', titulo: 'Faltas', tipo: 'entero' },
        { clave: 'cubiertas', titulo: 'Faltas cubiertas', tipo: 'entero' }, { clave: 'horas', titulo: 'Horas', tipo: 'minutos' },
        { clave: 'materiales', titulo: 'Materiales', tipo: 'dinero' }, { clave: 'recorridos', titulo: 'Recorridos', tipo: 'entero' },
        { clave: 'cumplimiento', titulo: 'Cumplimiento', tipo: 'pct' }, { clave: 'reclamos', titulo: 'Reclamos', tipo: 'entero' },
      ],
      filas,
      kpis: [
        { etiqueta: 'Sitios con actividad', valor: numero(filas.length) },
        { etiqueta: 'Cobertura de turnos', valor: fmtPct(pct(turnos.filter((y: any) => y.estado === 'en_curso' || y.estado === 'completado').length, turnos.length)) },
        { etiqueta: 'Horas trabajadas', valor: formatearMinutos(tot('horas')) },
        { etiqueta: 'Materiales', valor: dinero(tot('materiales'), c.m) },
      ],
    };
  },

  // ---------------- Operación ----------------
  'asistencia-diaria': async (c) => {
    let qt = c.sb.from('turnos').select('inicio, estado, sitios(zona_horaria)').gte('inicio', c.r.desde).lt('inicio', c.r.hasta).neq('estado', 'cancelado');
    let qf = c.sb.from('fichajes').select('hora, estado, tipo, sitios(zona_horaria)').gte('hora', c.r.desde).lt('hora', c.r.hasta).in('estado', ['observado', 'rechazado']);
    if (c.sitioId) { qt = qt.eq('sitio_id', c.sitioId); qf = qf.eq('sitio_id', c.sitioId); }
    const [t, f] = await Promise.all([qt, qf]);
    const ahora = Date.now();
    const dia = (iso: string, s: any) => fechaLocal(new Date(iso), s?.zona_horaria ?? c.tz);
    const filasM = agrupar(datos(t, 'turnos'), (x: any) => dia(x.inicio, x.sitios),
      (x: any) => ({ fecha: dia(x.inicio, x.sitios), turnos: 0, presentes: 0, ausentes: 0, licencias: 0, observados: 0, rechazados: 0 }),
      (a, x: any) => {
        a.turnos++;
        if (x.estado === 'en_curso' || x.estado === 'completado') a.presentes++;
        else if (x.estado === 'licencia') a.licencias++;
        else if (x.estado === 'ausente' || (x.estado === 'planificado' && Date.parse(x.inicio) < ahora)) a.ausentes++;
      });
    for (const x of datos(f, 'fichajes') as any[]) {
      const k = dia(x.hora, x.sitios);
      const a = filasM.get(k) ?? { fecha: k, turnos: 0, presentes: 0, ausentes: 0, licencias: 0, observados: 0, rechazados: 0 };
      if (x.estado === 'observado') a.observados++; else a.rechazados++;
      filasM.set(k, a);
    }
    const filas = [...filasM.values()].sort((a, b) => a.fecha.localeCompare(b.fecha)).map((x) => ({ ...x, asistencia: pct(x.presentes, x.turnos - x.licencias) }));
    const s = (k: 'turnos' | 'presentes' | 'ausentes' | 'licencias' | 'observados' | 'rechazados') => filas.reduce((a, x) => a + x[k], 0);
    const asis = pct(s('presentes'), s('turnos') - s('licencias'));
    return {
      columnas: [
        { clave: 'fecha', titulo: 'Fecha', tipo: 'fecha' }, { clave: 'turnos', titulo: 'Turnos', tipo: 'entero' },
        { clave: 'presentes', titulo: 'Presentes', tipo: 'entero' }, { clave: 'ausentes', titulo: 'Ausentes', tipo: 'entero' },
        { clave: 'licencias', titulo: 'Licencias', tipo: 'entero' }, { clave: 'asistencia', titulo: 'Asistencia', tipo: 'pct', barra: true },
        { clave: 'observados', titulo: 'Fichajes observados', tipo: 'entero' }, { clave: 'rechazados', titulo: 'Fichajes rechazados', tipo: 'entero' },
      ],
      filas,
      kpis: [
        { etiqueta: 'Asistencia', valor: fmtPct(asis), tono: asis == null ? undefined : asis >= 95 ? 'ok' : asis >= 85 ? 'alerta' : 'peligro' },
        { etiqueta: 'Turnos', valor: numero(s('turnos')) },
        { etiqueta: 'Ausencias', valor: numero(s('ausentes')), tono: s('ausentes') ? 'peligro' : 'ok' },
        { etiqueta: 'Fichajes con problemas', valor: numero(s('observados') + s('rechazados')), tono: s('rechazados') ? 'alerta' : undefined },
      ],
      nota: 'Ausente = turno marcado ausente o que ya empezó sin entrada. La asistencia no cuenta los turnos de licencia.',
    };
  },

  'fichajes-observados': async (c) => {
    let q = c.sb.from('fichajes').select('estado, motivos, empleado_id, sitio_id').gte('hora', c.r.desde).lt('hora', c.r.hasta).in('estado', ['observado', 'rechazado']);
    if (c.sitioId) q = q.eq('sitio_id', c.sitioId);
    const fs = datos(await q, 'fichajes') as any[];
    const porMotivo = new Map<string, { observados: number; rechazados: number; personas: Set<string>; sitios: Set<string> }>();
    for (const f of fs) {
      for (const mo of (f.motivos?.length ? f.motivos : ['sin_motivo']) as string[]) {
        const a = porMotivo.get(mo) ?? { observados: 0, rechazados: 0, personas: new Set(), sitios: new Set() };
        if (f.estado === 'observado') a.observados++; else a.rechazados++;
        a.personas.add(f.empleado_id);
        if (f.sitio_id) a.sitios.add(f.sitio_id);
        porMotivo.set(mo, a);
      }
    }
    const filas = [...porMotivo.entries()].map(([k, a]) => ({
      motivo: MOTIVOS_FICHAJE[k] ?? (k === 'sin_motivo' ? 'Sin motivo' : k), total: a.observados + a.rechazados,
      observados: a.observados, rechazados: a.rechazados, personas: a.personas.size, sitios: a.sitios.size,
    })).sort((a, b) => b.total - a.total);
    return {
      columnas: [
        { clave: 'motivo', titulo: 'Motivo', ancho: 34 }, { clave: 'total', titulo: 'Total', tipo: 'entero', barra: true },
        { clave: 'observados', titulo: 'Observados', tipo: 'entero' }, { clave: 'rechazados', titulo: 'Rechazados', tipo: 'entero' },
        { clave: 'personas', titulo: 'Personas', tipo: 'entero' }, { clave: 'sitios', titulo: 'Sitios', tipo: 'entero' },
      ],
      filas,
      kpis: [
        { etiqueta: 'Fichajes observados', valor: numero(fs.filter((f) => f.estado === 'observado').length), tono: 'alerta' },
        { etiqueta: 'Fichajes rechazados', valor: numero(fs.filter((f) => f.estado === 'rechazado').length), tono: 'peligro' },
        { etiqueta: 'Personas involucradas', valor: numero(new Set(fs.map((f) => f.empleado_id)).size) },
        { etiqueta: 'Motivo principal', valor: filas[0]?.motivo ?? '—' },
      ],
      nota: 'Un fichaje puede tener más de un motivo: se cuenta en cada uno.',
    };
  },

  'cobertura-faltas': async (c) => {
    let q = c.sb.from('faltas').select('sitio_id, estado, justificada, detectada_en, resuelta_en, sitios(nombre)').gte('detectada_en', c.r.desde).lt('detectada_en', c.r.hasta);
    if (c.sitioId) q = q.eq('sitio_id', c.sitioId);
    const fs = datos(await q, 'faltas') as any[];
    const g = agrupar(fs, (f) => f.sitio_id, (f) => ({ sitio: f.sitios?.nombre ?? '—', faltas: 0, cubiertas: 0, sin_cubrir: 0, abiertas: 0, justificadas: 0, tiempos: [] as number[] }),
      (a, f) => {
        a.faltas++;
        if (f.estado === 'cubierta') { a.cubiertas++; const h = horasEntre(f.detectada_en, f.resuelta_en); if (h != null) a.tiempos.push(h); }
        else if (f.estado === 'sin_cubrir') a.sin_cubrir++;
        else if (f.estado === 'abierta') a.abiertas++;
        if (f.estado === 'justificada' || f.justificada) a.justificadas++;
      });
    const filas = [...g.values()].map(({ tiempos, ...a }) => ({ ...a, pct_cubiertas: pct(a.cubiertas, a.faltas), demora: n1(promedio(tiempos)) }))
      .sort((a, b) => b.faltas - a.faltas);
    const tot = filas.reduce((a, x) => a + x.faltas, 0), cub = filas.reduce((a, x) => a + x.cubiertas, 0);
    const pc = pct(cub, tot);
    return {
      columnas: [
        { clave: 'sitio', titulo: 'Sitio', ancho: 26 }, { clave: 'faltas', titulo: 'Faltas', tipo: 'entero', barra: true },
        { clave: 'cubiertas', titulo: 'Cubiertas', tipo: 'entero' }, { clave: 'pct_cubiertas', titulo: '% cubiertas', tipo: 'pct' },
        { clave: 'sin_cubrir', titulo: 'Sin cubrir', tipo: 'entero' }, { clave: 'abiertas', titulo: 'Abiertas', tipo: 'entero' },
        { clave: 'justificadas', titulo: 'Justificadas', tipo: 'entero' }, { clave: 'demora', titulo: 'Demora media en cubrir', tipo: 'horas' },
      ],
      filas,
      kpis: [
        { etiqueta: 'Faltas', valor: numero(tot), tono: tot ? 'alerta' : 'ok' },
        { etiqueta: 'Cubiertas', valor: fmtPct(pc), tono: pc == null ? undefined : pc >= 90 ? 'ok' : pc >= 70 ? 'alerta' : 'peligro' },
        { etiqueta: 'Sin cubrir', valor: numero(filas.reduce((a, x) => a + x.sin_cubrir, 0)) },
        { etiqueta: 'Demora media', valor: fmtH(n1(promedio(fs.filter((f) => f.estado === 'cubierta').map((f) => horasEntre(f.detectada_en, f.resuelta_en)).filter((h): h is number => h != null)))) },
      ],
    };
  },

  // ---------------- Personal y horas ----------------
  'horas-persona': async (c) => {
    const [h, emps] = await Promise.all([calcularHorasPeriodo(c.perfil, c.desde, c.hasta), empleados(c)]);
    const js = c.sitioNombre ? h.jornadas.filter((j) => j.sitio === c.sitioNombre) : h.jornadas;
    const g = agrupar(js, (j) => j.empleadoId, (j) => ({ ...emps(j.empleadoId), jornadas: 0, trabajadas: 0, normales: 0, extra: 0, nocturnas: 0, feriado: 0, incompletas: 0 }),
      (a, j) => { a.jornadas++; a.trabajadas += j.trabajadosMin; a.normales += j.normalesMin; a.extra += j.extraMin; a.nocturnas += j.nocturnosMin; a.feriado += j.feriadoMin; a.incompletas += j.incompleta ? 1 : 0; });
    const filas = [...g.values()].sort((a, b) => b.trabajadas - a.trabajadas);
    const s = (k: 'trabajadas' | 'extra' | 'nocturnas') => filas.reduce((a, x) => a + x[k], 0);
    return {
      columnas: [
        { clave: 'legajo', titulo: 'Legajo' }, { clave: 'persona', titulo: 'Persona', ancho: 28 }, { clave: 'jornadas', titulo: 'Jornadas', tipo: 'entero' },
        { clave: 'trabajadas', titulo: 'Trabajadas', tipo: 'minutos', barra: true }, { clave: 'normales', titulo: 'Normales', tipo: 'minutos' },
        { clave: 'extra', titulo: 'Extra', tipo: 'minutos' }, { clave: 'nocturnas', titulo: 'Nocturnas', tipo: 'minutos' },
        { clave: 'feriado', titulo: 'Feriado', tipo: 'minutos' }, { clave: 'incompletas', titulo: 'Sin salida', tipo: 'entero' },
      ],
      filas,
      kpis: [
        { etiqueta: 'Personas', valor: numero(filas.length) },
        { etiqueta: 'Horas trabajadas', valor: formatearMinutos(s('trabajadas')) },
        { etiqueta: 'Horas extra', valor: formatearMinutos(s('extra')), tono: s('extra') ? 'alerta' : undefined },
        { etiqueta: 'Horas nocturnas', valor: formatearMinutos(s('nocturnas')) },
      ],
    };
  },

  puntualidad: async (c) => {
    const [h, emps] = await Promise.all([calcularHorasPeriodo(c.perfil, c.desde, c.hasta), empleados(c)]);
    const js = c.sitioNombre ? h.jornadas.filter((j) => j.sitio === c.sitioNombre) : h.jornadas;
    const g = agrupar(js, (j) => j.empleadoId, (j) => ({ ...emps(j.empleadoId), jornadas: 0, tardes: 0, min_tarde: 0, anticipadas: 0, min_anticipada: 0, sin_salida: 0 }),
      (a, j) => {
        a.jornadas++;
        if (j.retardoMin > 0) { a.tardes++; a.min_tarde += j.retardoMin; }
        if (j.salidaAnticipadaMin > 0) { a.anticipadas++; a.min_anticipada += j.salidaAnticipadaMin; }
        if (j.incompleta) a.sin_salida++;
      });
    const filas = [...g.values()].map((a) => ({ ...a, pct_tarde: pct(a.tardes, a.jornadas) }))
      .filter((a) => a.tardes || a.anticipadas || a.sin_salida)
      .sort((a, b) => b.tardes - a.tardes || b.min_tarde - a.min_tarde);
    const totJ = js.length, tardes = js.filter((j) => j.retardoMin > 0).length;
    return {
      columnas: [
        { clave: 'legajo', titulo: 'Legajo' }, { clave: 'persona', titulo: 'Persona', ancho: 28 }, { clave: 'jornadas', titulo: 'Jornadas', tipo: 'entero' },
        { clave: 'tardes', titulo: 'Llegadas tarde', tipo: 'entero', barra: true }, { clave: 'pct_tarde', titulo: '% tarde', tipo: 'pct' },
        { clave: 'min_tarde', titulo: 'Minutos tarde', tipo: 'minutos' }, { clave: 'anticipadas', titulo: 'Salidas anticipadas', tipo: 'entero' },
        { clave: 'min_anticipada', titulo: 'Minutos antes', tipo: 'minutos' }, { clave: 'sin_salida', titulo: 'Sin salida', tipo: 'entero' },
      ],
      filas,
      kpis: [
        { etiqueta: 'Jornadas con llegada tarde', valor: fmtPct(pct(tardes, totJ)), detalle: `${numero(tardes)} de ${numero(totJ)}`, tono: tardes ? 'alerta' : 'ok' },
        { etiqueta: 'Minutos de retardo', valor: formatearMinutos(js.reduce((a, j) => a + j.retardoMin, 0)) },
        { etiqueta: 'Salidas anticipadas', valor: numero(js.filter((j) => j.salidaAnticipadaMin > 0).length) },
        { etiqueta: 'Jornadas sin salida', valor: numero(js.filter((j) => j.incompleta).length), tono: js.some((j) => j.incompleta) ? 'peligro' : undefined },
      ],
      nota: 'Sólo se listan personas con alguna llegada tarde, salida anticipada o jornada sin salida. La tolerancia sale de la configuración de la empresa.',
    };
  },

  ausentismo: async (c) => {
    let qf = c.sb.from('faltas').select('empleado_id, estado, justificada, motivo').gte('detectada_en', c.r.desde).lt('detectada_en', c.r.hasta).not('empleado_id', 'is', null);
    if (c.sitioId) qf = qf.eq('sitio_id', c.sitioId);
    const ql = c.sb.from('licencias').select('empleado_id, desde, hasta').eq('estado', 'aprobada').lte('desde', c.hasta).gte('hasta', c.desde);
    const [f, l, emps] = await Promise.all([qf, ql, empleados(c)]);
    const g = new Map<string, { legajo: string; persona: string; faltas: number; injustificadas: number; justificadas: number; cubiertas: number; dias_licencia: number }>();
    const fila = (id: string) => { let a = g.get(id); if (!a) { a = { ...emps(id), faltas: 0, injustificadas: 0, justificadas: 0, cubiertas: 0, dias_licencia: 0 }; g.set(id, a); } return a; };
    for (const x of datos(f, 'faltas') as any[]) {
      if (x.motivo === 'licencia') continue; // cubrir una licencia no es una falta de la persona
      const a = fila(x.empleado_id);
      a.faltas++;
      if (x.justificada || x.estado === 'justificada') a.justificadas++; else a.injustificadas++;
      if (x.estado === 'cubierta') a.cubiertas++;
    }
    if (!c.sitioId) for (const x of datos(l, 'licencias') as any[]) fila(x.empleado_id).dias_licencia += diasSolapados(x.desde, x.hasta, c.desde, c.hasta);
    const filas = [...g.values()].sort((a, b) => b.injustificadas - a.injustificadas || b.faltas - a.faltas || b.dias_licencia - a.dias_licencia);
    const s = (k: 'faltas' | 'injustificadas' | 'dias_licencia') => filas.reduce((a, x) => a + x[k], 0);
    return {
      columnas: [
        { clave: 'legajo', titulo: 'Legajo' }, { clave: 'persona', titulo: 'Persona', ancho: 28 },
        { clave: 'faltas', titulo: 'Faltas', tipo: 'entero', barra: true }, { clave: 'injustificadas', titulo: 'Injustificadas', tipo: 'entero' },
        { clave: 'justificadas', titulo: 'Justificadas', tipo: 'entero' }, { clave: 'cubiertas', titulo: 'Cubiertas', tipo: 'entero' },
        { clave: 'dias_licencia', titulo: 'Días de licencia', tipo: 'entero' },
      ],
      filas,
      kpis: [
        { etiqueta: 'Personas con faltas', valor: numero(filas.filter((x) => x.faltas).length) },
        { etiqueta: 'Faltas', valor: numero(s('faltas')), tono: s('faltas') ? 'alerta' : 'ok' },
        { etiqueta: 'Injustificadas', valor: numero(s('injustificadas')), tono: s('injustificadas') ? 'peligro' : 'ok' },
        { etiqueta: 'Días de licencia', valor: numero(s('dias_licencia')) },
      ],
      nota: c.sitioId ? 'Con un sitio elegido no se cuentan las licencias (son de la persona, no del sitio).' : 'Días de licencia: aprobadas, sólo los que caen dentro del período.',
    };
  },

  licencias: async (c) => {
    const ls = datos(await c.sb.from('licencias').select('tipo, estado, paga, desde, hasta, empleado_id').lte('desde', c.hasta).gte('hasta', c.desde), 'licencias') as any[];
    const g = agrupar(ls, (x) => (x.tipo || 'otra').toLowerCase(), (x) => ({ tipo: x.tipo || 'otra', solicitudes: 0, aprobadas: 0, pendientes: 0, rechazadas: 0, dias: 0, pagas: 0, personas: new Set<string>() }),
      (a, x) => {
        a.solicitudes++;
        if (x.estado === 'aprobada') { a.aprobadas++; a.dias += diasSolapados(x.desde, x.hasta, c.desde, c.hasta); if (x.paga) a.pagas++; a.personas.add(x.empleado_id); }
        else if (x.estado === 'pendiente') a.pendientes++; else a.rechazadas++;
      });
    const filas = [...g.values()].map(({ personas, ...a }) => ({ ...a, tipo: a.tipo.charAt(0).toUpperCase() + a.tipo.slice(1), personas: personas.size })).sort((a, b) => b.dias - a.dias);
    return {
      columnas: [
        { clave: 'tipo', titulo: 'Tipo', ancho: 20 }, { clave: 'solicitudes', titulo: 'Solicitudes', tipo: 'entero' },
        { clave: 'aprobadas', titulo: 'Aprobadas', tipo: 'entero' }, { clave: 'pendientes', titulo: 'Pendientes', tipo: 'entero' },
        { clave: 'rechazadas', titulo: 'Rechazadas', tipo: 'entero' }, { clave: 'dias', titulo: 'Días aprobados', tipo: 'entero', barra: true },
        { clave: 'pagas', titulo: 'Pagas', tipo: 'entero' }, { clave: 'personas', titulo: 'Personas', tipo: 'entero' },
      ],
      filas,
      kpis: [
        { etiqueta: 'Solicitudes', valor: numero(ls.length) },
        { etiqueta: 'Pendientes de aprobar', valor: numero(ls.filter((x) => x.estado === 'pendiente').length), tono: ls.some((x) => x.estado === 'pendiente') ? 'alerta' : 'ok' },
        { etiqueta: 'Días de licencia', valor: numero(filas.reduce((a, x) => a + x.dias, 0)) },
        { etiqueta: 'Tipo más frecuente', valor: [...filas].sort((a, b) => b.solicitudes - a.solicitudes)[0]?.tipo ?? '—' },
      ],
      nota: 'Licencias que se superponen con el período; los días cuentan sólo la parte dentro del período.',
    };
  },

  'recibos-firmas': async (c) => {
    const rs = datos(await c.sb.from('recibos').select('prenomina_id, estado, publicado_en, firmado_en, prenominas(nombre, desde)')
      .neq('estado', 'anulado').neq('estado', 'borrador').gte('publicado_en', c.r.desde).lt('publicado_en', c.r.hasta), 'recibos') as any[];
    const g = agrupar(rs, (x) => x.prenomina_id, (x) => ({ liquidacion: x.prenominas?.nombre ?? '—', desde: x.prenominas?.desde ?? '', publicados: 0, sin_firmar: 0, conformes: 0, disconformes: 0, aprobados: 0, t: [] as number[] }),
      (a, x) => {
        a.publicados++;
        if (x.estado === 'publicado') a.sin_firmar++;
        else if (x.estado === 'observado') a.disconformes++;
        else if (x.estado === 'aprobado') a.aprobados++;
        if (x.estado === 'firmado') a.conformes++;
        const h = horasEntre(x.publicado_en, x.firmado_en); if (h != null) a.t.push(h);
      });
    const filas = [...g.values()].map(({ t, desde, ...a }) => ({ ...a, firmados: pct(a.publicados - a.sin_firmar, a.publicados), demora: n1(promedio(t)), _d: desde }))
      .sort((a, b) => b._d.localeCompare(a._d)).map(({ _d, ...a }) => a);
    const sinFirmar = rs.filter((x) => x.estado === 'publicado').length;
    const firm = pct(rs.length - sinFirmar, rs.length);
    return {
      columnas: [
        { clave: 'liquidacion', titulo: 'Liquidación', ancho: 26 }, { clave: 'publicados', titulo: 'Publicados', tipo: 'entero' },
        { clave: 'firmados', titulo: '% firmados', tipo: 'pct', barra: true }, { clave: 'sin_firmar', titulo: 'Sin firmar', tipo: 'entero' },
        { clave: 'conformes', titulo: 'Conformes sin aprobar', tipo: 'entero' }, { clave: 'disconformes', titulo: 'En disconformidad', tipo: 'entero' },
        { clave: 'aprobados', titulo: 'Aprobados', tipo: 'entero' }, { clave: 'demora', titulo: 'Demora media en firmar', tipo: 'horas' },
      ],
      filas,
      kpis: [
        { etiqueta: 'Recibos firmados', valor: fmtPct(firm), tono: firm == null ? undefined : firm === 100 ? 'ok' : 'alerta' },
        { etiqueta: 'Sin firmar', valor: numero(sinFirmar), tono: sinFirmar ? 'alerta' : 'ok' },
        { etiqueta: 'En disconformidad', valor: numero(rs.filter((x) => x.estado === 'observado').length), tono: rs.some((x) => x.estado === 'observado') ? 'peligro' : 'ok' },
        { etiqueta: 'Demora en firmar', valor: fmtH(n1(promedio(rs.map((x) => horasEntre(x.publicado_en, x.firmado_en)).filter((h): h is number => h != null)))) },
      ],
      nota: 'Recibos vigentes publicados en el período (los reemitidos cuentan una sola vez, por su versión actual).',
    };
  },

  // ---------------- Materiales ----------------
  'mas-pedidos': async (c) => {
    let q = c.sb.from('pedido_items').select('material_id, cantidad, cantidad_entregada, pedido_id, materiales(codigo, nombre, unidad), pedidos!inner(created_at, estado, sitio_id)')
      .gte('pedidos.created_at', c.r.desde).lt('pedidos.created_at', c.r.hasta).not('pedidos.estado', 'in', '(cancelado)');
    if (c.sitioId) q = q.eq('pedidos.sitio_id', c.sitioId);
    const its = datos(await q, 'pedidos') as any[];
    const g = agrupar(its, (x) => x.material_id, (x) => ({ codigo: x.materiales?.codigo ?? '—', material: x.materiales?.nombre ?? '—', unidad: x.materiales?.unidad ?? '', pedidos: new Set<string>(), pedida: 0, entregada: 0, sitios: new Set<string>() }),
      (a, x) => { a.pedidos.add(x.pedido_id); a.pedida += Number(x.cantidad); a.entregada += Number(x.cantidad_entregada ?? 0); a.sitios.add(x.pedidos?.sitio_id); });
    const filas = [...g.values()].map(({ pedidos, sitios, ...a }) => ({ ...a, pedidos: pedidos.size, sitios: sitios.size, cumplimiento: pct(a.entregada, a.pedida) }))
      .sort((a, b) => b.pedidos - a.pedidos || b.pedida - a.pedida);
    const totP = filas.reduce((a, x) => a + x.pedida, 0), totE = filas.reduce((a, x) => a + x.entregada, 0);
    return {
      columnas: [
        { clave: 'codigo', titulo: 'Código' }, { clave: 'material', titulo: 'Material', ancho: 30 }, { clave: 'unidad', titulo: 'Unidad' },
        { clave: 'pedidos', titulo: 'Veces pedido', tipo: 'entero', barra: true }, { clave: 'pedida', titulo: 'Cantidad pedida', tipo: 'decimal' },
        { clave: 'entregada', titulo: 'Entregada', tipo: 'decimal' }, { clave: 'cumplimiento', titulo: 'Cumplimiento', tipo: 'pct' },
        { clave: 'sitios', titulo: 'Sitios', tipo: 'entero' },
      ],
      filas,
      kpis: [
        { etiqueta: 'Pedidos', valor: numero(new Set(its.map((x) => x.pedido_id)).size) },
        { etiqueta: 'Materiales distintos', valor: numero(filas.length) },
        { etiqueta: 'Más pedido', valor: filas[0]?.material ?? '—' },
        { etiqueta: 'Cumplimiento de entregas', valor: fmtPct(pct(totE, totP)) },
      ],
    };
  },

  'pedidos-sitio': async (c) => {
    let q = c.sb.from('pedidos').select('sitio_id, estado, prioridad, observado, created_at, aprobado_en, recibido_en, sitios(nombre)').gte('created_at', c.r.desde).lt('created_at', c.r.hasta);
    if (c.sitioId) q = q.eq('sitio_id', c.sitioId);
    const ps = datos(await q, 'pedidos') as any[];
    const g = agrupar(ps, (x) => x.sitio_id, (x) => ({ sitio: x.sitios?.nombre ?? '—', pedidos: 0, pendientes: 0, en_curso: 0, entregados: 0, rechazados: 0, observados: 0, urgentes: 0, t: [] as number[], te: [] as number[] }),
      (a, x) => {
        a.pedidos++;
        if (x.estado === 'pendiente') a.pendientes++;
        else if (x.estado === 'aprobado' || x.estado === 'parcial' || x.estado === 'en_camino') a.en_curso++;
        else if (x.estado === 'entregado') a.entregados++;
        else a.rechazados++;
        if (x.observado) a.observados++;
        if (x.prioridad === 'urgente' || x.prioridad === 'alta') a.urgentes++;
        const h = horasEntre(x.created_at, x.aprobado_en);
        if (h != null) a.t.push(h);
        const he = horasEntre(x.created_at, x.recibido_en);
        if (he != null) a.te.push(he);
      });
    const filas = [...g.values()].map(({ t, te, ...a }) => ({ ...a, aprobacion: n1(promedio(t)), entrega: n1(promedio(te)) })).sort((a, b) => b.pedidos - a.pedidos);
    const pend = ps.filter((x) => x.estado === 'pendiente').length;
    const obs = ps.filter((x) => x.observado).length;
    return {
      columnas: [
        { clave: 'sitio', titulo: 'Sitio', ancho: 26 }, { clave: 'pedidos', titulo: 'Pedidos', tipo: 'entero', barra: true },
        { clave: 'pendientes', titulo: 'Pendientes', tipo: 'entero' }, { clave: 'en_curso', titulo: 'Aprobados / en camino', tipo: 'entero' },
        { clave: 'entregados', titulo: 'Entregados', tipo: 'entero' }, { clave: 'rechazados', titulo: 'Rechazados / cancelados', tipo: 'entero' },
        { clave: 'observados', titulo: 'Observados', tipo: 'entero' }, { clave: 'urgentes', titulo: 'Alta / urgente', tipo: 'entero' },
        { clave: 'aprobacion', titulo: 'Demora media de aprobación', tipo: 'horas' }, { clave: 'entrega', titulo: 'Demora hasta la firma', tipo: 'horas' },
      ],
      filas,
      kpis: [
        { etiqueta: 'Pedidos', valor: numero(ps.length) },
        { etiqueta: 'Pendientes', valor: numero(pend), tono: pend ? 'alerta' : 'ok' },
        { etiqueta: 'Observados', valor: numero(obs), detalle: 'Más que los 3 meses anteriores', tono: obs ? 'alerta' : 'ok' },
        { etiqueta: 'Demora de aprobación', valor: fmtH(n1(promedio(ps.map((x) => horasEntre(x.created_at, x.aprobado_en)).filter((h): h is number => h != null)))) },
      ],
    };
  },

  'pedidos-persona': async (c) => {
    let q = c.sb.from('pedidos').select('id, empleado_id, solicitante_nombre, sitio_id, estado, observado, pedido_items(cantidad, cantidad_entregada, materiales(costo_unitario)), entregas(recepcion_conforme)')
      .gte('created_at', c.r.desde).lt('created_at', c.r.hasta);
    if (c.sitioId) q = q.eq('sitio_id', c.sitioId);
    const ps = datos(await q, 'pedidos') as any[];
    const g = agrupar(ps, (x) => x.empleado_id ?? x.solicitante_nombre ?? '-', (x) => ({ persona: x.solicitante_nombre ?? 'Sin nombre', pedidos: 0, items: 0, entregados: 0, rechazados: 0, observados: 0, diferencias: 0, valor: 0, sitios: new Set<string>() }),
      (a, x) => {
        a.pedidos++;
        a.items += (x.pedido_items ?? []).length;
        if (x.estado === 'entregado') a.entregados++;
        if (x.estado === 'rechazado' || x.estado === 'cancelado') a.rechazados++;
        if (x.observado) a.observados++;
        if ((x.entregas ?? []).some((e: any) => e.recepcion_conforme === false)) a.diferencias++;
        a.valor += (x.pedido_items ?? []).reduce((s: number, i: any) => s + Number(i.cantidad_entregada) * Number(i.materiales?.costo_unitario ?? 0), 0);
        a.sitios.add(x.sitio_id);
      });
    const filas = [...g.values()].map(({ sitios, ...a }) => ({ ...a, valor: Math.round(a.valor), sitios: sitios.size })).sort((a, b) => b.valor - a.valor || b.pedidos - a.pedidos);
    const tot = filas.reduce((a, x) => a + x.valor, 0);
    return {
      columnas: [
        { clave: 'persona', titulo: 'Persona', ancho: 26 }, { clave: 'pedidos', titulo: 'Pedidos', tipo: 'entero', barra: true },
        { clave: 'items', titulo: 'Ítems', tipo: 'entero' }, { clave: 'entregados', titulo: 'Entregados', tipo: 'entero' },
        { clave: 'rechazados', titulo: 'Rechazados / cancelados', tipo: 'entero' }, { clave: 'observados', titulo: 'Observados', tipo: 'entero' },
        { clave: 'diferencias', titulo: 'Recibidos con diferencias', tipo: 'entero' }, { clave: 'sitios', titulo: 'Sitios', tipo: 'entero' },
        { clave: 'valor', titulo: 'Valorizado entregado', tipo: 'dinero' },
      ],
      filas,
      kpis: [
        { etiqueta: 'Personas que pidieron', valor: numero(filas.length) },
        { etiqueta: 'Pedidos', valor: numero(ps.length) },
        { etiqueta: 'Valorizado entregado', valor: dinero(tot, c.m) },
        { etiqueta: 'Más pidió', valor: filas[0]?.persona ?? '—' },
      ],
      nota: 'Valorizado a costo actual del catálogo.',
    };
  },

  'gasto-servicio': async (c) => {
    const ini = new Date(c.r.desde);
    const antes = new Date(Date.UTC(ini.getUTCFullYear(), ini.getUTCMonth() - 3, ini.getUTCDate(), ini.getUTCHours(), ini.getUTCMinutes())).toISOString();
    let qm = c.sb.from('stock_movimientos').select('sitio_id, cantidad, costo_unitario, created_at, sitios(nombre)').eq('tipo', 'consumo').gte('created_at', antes).lt('created_at', c.r.hasta);
    let qp = c.sb.from('pedidos').select('sitio_id, observado').gte('created_at', c.r.desde).lt('created_at', c.r.hasta);
    if (c.sitioId) { qm = qm.eq('sitio_id', c.sitioId); qp = qp.eq('sitio_id', c.sitioId); }
    const [m, p] = await Promise.all([qm, qp]);
    const ms = datos(m, 'consumos') as any[];
    const obs = new Map<string, number>();
    for (const x of datos(p, 'pedidos') as any[]) if (x.observado) obs.set(x.sitio_id, (obs.get(x.sitio_id) ?? 0) + 1);
    const g = agrupar(ms.filter((x) => x.sitio_id), (x) => x.sitio_id, (x) => ({ sitio: x.sitios?.nombre ?? '—', gasto: 0, previo: 0 }),
      (a, x) => {
        const v = Number(x.cantidad) * Number(x.costo_unitario ?? 0);
        if (Date.parse(x.created_at) >= Date.parse(c.r.desde)) a.gasto += v; else a.previo += v;
      });
    const filas = [...g.entries()].map(([id, a]) => {
      const prom = a.previo / 3;
      return { sitio: a.sitio, gasto: Math.round(a.gasto), promedio: Math.round(prom), variacion: prom > 0 ? n1(((a.gasto - prom) / prom) * 100) : null, observados: obs.get(id) ?? 0 };
    }).filter((x) => x.gasto || x.promedio).sort((a, b) => b.gasto - a.gasto);
    const tot = filas.reduce((a, x) => a + x.gasto, 0), totP = filas.reduce((a, x) => a + x.promedio, 0);
    const arriba = filas.filter((x) => (x.variacion ?? 0) > 20).length;
    return {
      columnas: [
        { clave: 'sitio', titulo: 'Servicio / sitio', ancho: 26 }, { clave: 'gasto', titulo: 'Gasto del período', tipo: 'dinero', barra: true },
        { clave: 'promedio', titulo: 'Promedio mensual 3 meses anteriores', tipo: 'dinero' }, { clave: 'variacion', titulo: 'Variación', tipo: 'pct' },
        { clave: 'observados', titulo: 'Pedidos observados', tipo: 'entero' },
      ],
      filas,
      kpis: [
        { etiqueta: 'Gasto del período', valor: dinero(tot, c.m) },
        { etiqueta: 'Promedio mensual anterior', valor: dinero(totP, c.m) },
        { etiqueta: 'Servicios más de 20 % arriba', valor: numero(arriba), tono: arriba ? 'alerta' : 'ok' },
        { etiqueta: 'Mayor gasto', valor: filas[0]?.sitio ?? '—' },
      ],
      nota: 'Para comparar parejo, elegí un mes completo como período. Valorizado al costo de cada entrega.',
    };
  },

  'consumo-materiales': async (c) => {
    const cs = await consumos(c);
    const g = agrupar(cs, (x) => x.material_id, (x) => ({ codigo: x.materiales?.codigo ?? '—', material: x.materiales?.nombre ?? '—', unidad: x.materiales?.unidad ?? '', cantidad: 0, valor: 0 }),
      (a, x) => { a.cantidad += Number(x.cantidad); a.valor += Number(x.cantidad) * Number(x.costo_unitario ?? 0); });
    const filas = [...g.values()].sort((a, b) => b.valor - a.valor);
    const tot = filas.reduce((a, x) => a + x.valor, 0);
    return {
      columnas: [
        { clave: 'codigo', titulo: 'Código' }, { clave: 'material', titulo: 'Material', ancho: 30 }, { clave: 'unidad', titulo: 'Unidad' },
        { clave: 'cantidad', titulo: 'Cantidad', tipo: 'decimal' }, { clave: 'valor', titulo: 'Valorizado', tipo: 'dinero', barra: true },
      ],
      filas,
      kpis: [
        { etiqueta: 'Consumo valorizado', valor: dinero(tot, c.m) },
        { etiqueta: 'Materiales', valor: numero(filas.length) },
        { etiqueta: 'Mayor gasto', valor: filas[0]?.material ?? '—', detalle: filas[0] ? `${numero(pct(filas[0].valor, tot) ?? 0, 1)}% del total` : undefined },
      ],
    };
  },

  'consumo-sitio': async (c) => {
    const cs = await consumos(c, true);
    const g = agrupar(cs, (x) => x.sitio_id ?? '-', (x) => ({ sitio: x.sitios?.nombre ?? 'Sin sitio', entregas: 0, materiales: new Set<string>(), valor: 0 }),
      (a, x) => { a.entregas++; a.materiales.add(x.material_id); a.valor += Number(x.cantidad) * Number(x.costo_unitario ?? 0); });
    const tot = [...g.values()].reduce((a, x) => a + x.valor, 0);
    const filas = [...g.values()].map(({ materiales, ...a }) => ({ ...a, valor: Math.round(a.valor), materiales: materiales.size, participacion: pct(a.valor, tot) })).sort((a, b) => b.valor - a.valor);
    return {
      columnas: [
        { clave: 'sitio', titulo: 'Sitio', ancho: 26 }, { clave: 'entregas', titulo: 'Movimientos', tipo: 'entero' },
        { clave: 'materiales', titulo: 'Materiales distintos', tipo: 'entero' }, { clave: 'valor', titulo: 'Valorizado', tipo: 'dinero', barra: true },
        { clave: 'participacion', titulo: '% del total', tipo: 'pct' },
      ],
      filas,
      kpis: [
        { etiqueta: 'Gasto total', valor: dinero(tot, c.m) },
        { etiqueta: 'Sitios', valor: numero(filas.length) },
        { etiqueta: 'Promedio por sitio', valor: dinero(filas.length ? tot / filas.length : 0, c.m) },
        { etiqueta: 'Mayor gasto', valor: filas[0]?.sitio ?? '—' },
      ],
    };
  },

  'stock-critico': async (c) => {
    const [mats, ex] = await Promise.all([
      c.sb.from('materiales').select('id, codigo, nombre, unidad, costo_unitario, stock_minimo, tipo').eq('activo', true).gt('stock_minimo', 0),
      c.sb.from('stock_existencias').select('material_id, cantidad'),
    ]);
    const exist = agrupar(datos(ex, 'existencias') as any[], (x) => x.material_id, () => ({ n: 0 }), (a, x) => { a.n += Number(x.cantidad); });
    const filas = (datos(mats, 'materiales') as any[]).map((x) => {
      const e = exist.get(x.id)?.n ?? 0, min = Number(x.stock_minimo), falta = Math.max(0, min - e);
      return { codigo: x.codigo, material: x.nombre, unidad: x.unidad, existencia: e, minimo: min, faltante: falta, reposicion: Math.round(falta * Number(x.costo_unitario ?? 0)), cobertura: pct(e, min) };
    }).filter((x) => x.existencia <= x.minimo).sort((a, b) => (a.cobertura ?? 0) - (b.cobertura ?? 0));
    return {
      columnas: [
        { clave: 'codigo', titulo: 'Código' }, { clave: 'material', titulo: 'Material', ancho: 30 }, { clave: 'unidad', titulo: 'Unidad' },
        { clave: 'existencia', titulo: 'Existencia', tipo: 'decimal' }, { clave: 'minimo', titulo: 'Mínimo', tipo: 'decimal' },
        { clave: 'cobertura', titulo: '% del mínimo', tipo: 'pct', barra: true }, { clave: 'faltante', titulo: 'Faltante', tipo: 'decimal' },
        { clave: 'reposicion', titulo: 'Costo de reposición', tipo: 'dinero' },
      ],
      filas,
      kpis: [
        { etiqueta: 'Bajo mínimo', valor: numero(filas.length), tono: filas.length ? 'peligro' : 'ok' },
        { etiqueta: 'Sin stock', valor: numero(filas.filter((x) => x.existencia <= 0).length), tono: filas.some((x) => x.existencia <= 0) ? 'peligro' : 'ok' },
        { etiqueta: 'Costo de reposición', valor: dinero(filas.reduce((a, x) => a + x.reposicion, 0), c.m) },
      ],
      nota: 'Foto actual de todos los depósitos sumados; no depende del período. Sólo materiales activos con stock mínimo cargado.',
    };
  },

  'compras-proveedor': async (c) => {
    const os = datos(await c.sb.from('ordenes_compra').select('id, estado, proveedor_id, proveedores(nombre), orden_compra_items(cantidad, costo_unitario, cantidad_recibida)')
      .gte('fecha', c.desde).lte('fecha', c.hasta).neq('estado', 'anulada'), 'órdenes de compra') as any[];
    const g = agrupar(os, (x) => x.proveedor_id, (x) => ({ proveedor: x.proveedores?.nombre ?? '—', ordenes: 0, pendientes: 0, total: 0, recibido: 0 }),
      (a, x) => {
        a.ordenes++;
        if (x.estado === 'emitida' || x.estado === 'parcial' || x.estado === 'borrador') a.pendientes++;
        for (const it of x.orden_compra_items ?? []) { a.total += Number(it.cantidad) * Number(it.costo_unitario); a.recibido += Number(it.cantidad_recibida) * Number(it.costo_unitario); }
      });
    const tot = [...g.values()].reduce((a, x) => a + x.total, 0);
    const filas = [...g.values()].map((a) => ({ ...a, total: Math.round(a.total), recibido: Math.round(a.recibido), pct_recibido: pct(a.recibido, a.total), participacion: pct(a.total, tot) })).sort((a, b) => b.total - a.total);
    return {
      columnas: [
        { clave: 'proveedor', titulo: 'Proveedor', ancho: 28 }, { clave: 'ordenes', titulo: 'Órdenes', tipo: 'entero' },
        { clave: 'pendientes', titulo: 'Sin recibir completas', tipo: 'entero' }, { clave: 'total', titulo: 'Comprado', tipo: 'dinero', barra: true },
        { clave: 'participacion', titulo: '% del total', tipo: 'pct' }, { clave: 'recibido', titulo: 'Recibido', tipo: 'dinero' },
        { clave: 'pct_recibido', titulo: '% recibido', tipo: 'pct' },
      ],
      filas,
      kpis: [
        { etiqueta: 'Comprado', valor: dinero(tot, c.m) },
        { etiqueta: 'Órdenes', valor: numero(os.length) },
        { etiqueta: 'Proveedores', valor: numero(filas.length) },
        { etiqueta: 'Principal proveedor', valor: filas[0]?.proveedor ?? '—' },
      ],
    };
  },

  // ---------------- Calidad ----------------
  'reclamos-sitio': async (c) => {
    let q = c.sb.from('reclamos').select('sitio_id, estado, urgencia, created_at, primera_respuesta_en, resuelto_en, sitios(nombre)').gte('created_at', c.r.desde).lt('created_at', c.r.hasta);
    if (c.sitioId) q = q.eq('sitio_id', c.sitioId);
    const rs = datos(await q, 'reclamos') as any[];
    const enAlcance = (x: any) => x.estado !== 'fuera_alcance';
    const g = agrupar(rs, (x) => x.sitio_id, (x) => ({ sitio: x.sitios?.nombre ?? '—', reclamos: 0, abiertos: 0, en_proceso: 0, resueltos: 0, fuera_alcance: 0, urgentes: 0, r1: [] as number[], rr: [] as number[] }),
      (a, x) => {
        a.reclamos++;
        if (x.estado === 'abierto') a.abiertos++; else if (x.estado === 'en_proceso') a.en_proceso++; else if (x.estado === 'resuelto') a.resueltos++; else a.fuera_alcance++;
        if (x.urgencia === 'alta') a.urgentes++;
        if (enAlcance(x)) {
          const h1 = horasEntre(x.created_at, x.primera_respuesta_en); if (h1 != null) a.r1.push(h1);
          const h2 = horasEntre(x.created_at, x.resuelto_en); if (h2 != null) a.rr.push(h2);
        }
      });
    const filas = [...g.values()].map(({ r1, rr, ...a }) => ({ ...a, primera: n1(promedio(r1)), resolucion: n1(promedio(rr)), pct_resueltos: pct(a.resueltos, a.reclamos - a.fuera_alcance) }))
      .sort((a, b) => b.reclamos - a.reclamos);
    const val = rs.filter(enAlcance);
    const abiertos = rs.filter((x) => x.estado === 'abierto' || x.estado === 'en_proceso').length;
    return {
      columnas: [
        { clave: 'sitio', titulo: 'Sitio', ancho: 26 }, { clave: 'reclamos', titulo: 'Reclamos', tipo: 'entero', barra: true },
        { clave: 'abiertos', titulo: 'Abiertos', tipo: 'entero' }, { clave: 'en_proceso', titulo: 'En proceso', tipo: 'entero' },
        { clave: 'resueltos', titulo: 'Resueltos', tipo: 'entero' }, { clave: 'pct_resueltos', titulo: '% resueltos', tipo: 'pct' },
        { clave: 'fuera_alcance', titulo: 'Fuera de alcance', tipo: 'entero' }, { clave: 'urgentes', titulo: 'Urgencia alta', tipo: 'entero' },
        { clave: 'primera', titulo: '1.ª respuesta (prom.)', tipo: 'horas' }, { clave: 'resolucion', titulo: 'Resolución (prom.)', tipo: 'horas' },
      ],
      filas,
      kpis: [
        { etiqueta: 'Reclamos', valor: numero(rs.length) },
        { etiqueta: 'Sin resolver', valor: numero(abiertos), tono: abiertos ? 'alerta' : 'ok' },
        { etiqueta: 'Primera respuesta', valor: fmtH(n1(promedio(val.map((x) => horasEntre(x.created_at, x.primera_respuesta_en)).filter((h): h is number => h != null)))) },
        { etiqueta: 'Tiempo de resolución', valor: fmtH(n1(promedio(val.map((x) => horasEntre(x.created_at, x.resuelto_en)).filter((h): h is number => h != null)))) },
      ],
      nota: 'Los reclamos fuera de alcance no entran en los promedios ni en el % de resueltos.',
    };
  },

  recorridos: async (c) => {
    let q = c.sb.from('recorridos').select('sitio_id, cumplimiento_pct, cerrado_en, sitios(nombre)').eq('estado', 'cerrado').gte('cerrado_en', c.r.desde).lt('cerrado_en', c.r.hasta);
    if (c.sitioId) q = q.eq('sitio_id', c.sitioId);
    const rs = datos(await q, 'recorridos') as any[];
    const g = agrupar(rs, (x) => x.sitio_id, (x) => ({ sitio: x.sitios?.nombre ?? '—', recorridos: 0, v: [] as number[], ultimo: '' }),
      (a, x) => { a.recorridos++; a.v.push(Number(x.cumplimiento_pct ?? 0)); if (x.cerrado_en > a.ultimo) a.ultimo = x.cerrado_en; });
    const filas = [...g.values()].map(({ v, ultimo, ...a }) => ({ ...a, cumplimiento: n1(promedio(v)), minimo: v.length ? Math.min(...v) : null, ultimo: ultimo ? fechaLocal(new Date(ultimo), c.tz) : null }))
      .sort((a, b) => (a.cumplimiento ?? 0) - (b.cumplimiento ?? 0));
    const prom = n1(promedio(rs.map((x) => Number(x.cumplimiento_pct ?? 0))));
    return {
      columnas: [
        { clave: 'sitio', titulo: 'Sitio', ancho: 26 }, { clave: 'recorridos', titulo: 'Recorridos', tipo: 'entero' },
        { clave: 'cumplimiento', titulo: 'Cumplimiento promedio', tipo: 'pct', barra: true }, { clave: 'minimo', titulo: 'Peor recorrido', tipo: 'pct' },
        { clave: 'ultimo', titulo: 'Último', tipo: 'fecha' },
      ],
      filas,
      kpis: [
        { etiqueta: 'Recorridos cerrados', valor: numero(rs.length) },
        { etiqueta: 'Cumplimiento promedio', valor: fmtPct(prom), tono: prom == null ? undefined : prom >= 90 ? 'ok' : prom >= 75 ? 'alerta' : 'peligro' },
        { etiqueta: 'Sitios bajo 80%', valor: numero(filas.filter((x) => (x.cumplimiento ?? 100) < 80).length) },
      ],
      nota: 'Ordenado del peor al mejor cumplimiento.',
    };
  },

  checklists: async (c) => {
    let q = c.sb.from('checklist_ejecuciones').select('sitio_id, plantilla_id, completada_en, empleado_id, sitios(nombre), checklist_plantillas(nombre)').gte('completada_en', c.r.desde).lt('completada_en', c.r.hasta);
    if (c.sitioId) q = q.eq('sitio_id', c.sitioId);
    const es = datos(await q, 'checklists') as any[];
    const g = agrupar(es, (x) => `${x.sitio_id}|${x.plantilla_id}`, (x) => ({ sitio: x.sitios?.nombre ?? '—', checklist: x.checklist_plantillas?.nombre ?? '—', realizados: 0, dias: new Set<string>(), personas: new Set<string>(), ultimo: '' }),
      (a, x) => { a.realizados++; a.dias.add(fechaLocal(new Date(x.completada_en), c.tz)); if (x.empleado_id) a.personas.add(x.empleado_id); if (x.completada_en > a.ultimo) a.ultimo = x.completada_en; });
    const filas = [...g.values()].map(({ dias, personas, ultimo, ...a }) => ({ ...a, dias: dias.size, personas: personas.size, ultimo: ultimo ? fechaLocal(new Date(ultimo), c.tz) : null }))
      .sort((a, b) => a.sitio.localeCompare(b.sitio) || b.realizados - a.realizados);
    return {
      columnas: [
        { clave: 'sitio', titulo: 'Sitio', ancho: 26 }, { clave: 'checklist', titulo: 'Checklist', ancho: 26 },
        { clave: 'realizados', titulo: 'Realizados', tipo: 'entero', barra: true }, { clave: 'dias', titulo: 'Días con checklist', tipo: 'entero' },
        { clave: 'personas', titulo: 'Personas', tipo: 'entero' }, { clave: 'ultimo', titulo: 'Último', tipo: 'fecha' },
      ],
      filas,
      kpis: [
        { etiqueta: 'Checklists realizados', valor: numero(es.length) },
        { etiqueta: 'Sitios', valor: numero(new Set(es.map((x) => x.sitio_id)).size) },
        { etiqueta: 'Personas', valor: numero(new Set(es.map((x) => x.empleado_id).filter(Boolean)).size) },
      ],
    };
  },

  // ---------------- Comercial ----------------
  embudo: async (c) => {
    const ps = datos(await c.sb.from('prospectos').select('etapa, valor_estimado, created_at'), 'prospectos') as any[];
    const ORDEN = ['nuevo', 'contactado', 'visita', 'propuesta', 'negociacion', 'ganado', 'perdido'];
    const filas = ORDEN.map((et) => {
      const xs = ps.filter((x) => x.etapa === et);
      return {
        etapa: ETIQUETA_ESTADO[et] ?? et, prospectos: xs.length,
        nuevos: xs.filter((x) => x.created_at >= c.r.desde && x.created_at < c.r.hasta).length,
        valor: Math.round(xs.reduce((a, x) => a + Number(x.valor_estimado ?? 0), 0)),
      };
    });
    const ganados = ps.filter((x) => x.etapa === 'ganado').length, perdidos = ps.filter((x) => x.etapa === 'perdido').length;
    const abiertos = ps.filter((x) => x.etapa !== 'ganado' && x.etapa !== 'perdido');
    return {
      columnas: [
        { clave: 'etapa', titulo: 'Etapa', ancho: 18 }, { clave: 'prospectos', titulo: 'Prospectos', tipo: 'entero', barra: true },
        { clave: 'nuevos', titulo: 'Nuevos en el período', tipo: 'entero' }, { clave: 'valor', titulo: 'Valor estimado', tipo: 'dinero' },
      ],
      filas,
      kpis: [
        { etiqueta: 'En negociación', valor: numero(abiertos.length), detalle: 'Prospectos abiertos' },
        { etiqueta: 'Valor abierto', valor: dinero(abiertos.reduce((a, x) => a + Number(x.valor_estimado ?? 0), 0), c.m) },
        { etiqueta: 'Tasa de cierre', valor: fmtPct(pct(ganados, ganados + perdidos)), detalle: 'Ganados / (ganados + perdidos)' },
        { etiqueta: 'Nuevos en el período', valor: numero(filas.reduce((a, x) => a + x.nuevos, 0)) },
      ],
      nota: 'La cantidad por etapa es la foto actual; "Nuevos" son los creados en el período.',
    };
  },

  cotizaciones: async (c) => {
    const cs = datos(await c.sb.from('cotizaciones').select('estado, total_mensual').gte('created_at', c.r.desde).lt('created_at', c.r.hasta), 'cotizaciones') as any[];
    const filas = ['borrador', 'enviada', 'aceptada', 'rechazada'].map((et) => {
      const xs = cs.filter((x) => x.estado === et);
      const tot = xs.reduce((a, x) => a + Number(x.total_mensual), 0);
      return { estado: ETIQUETA_ESTADO[et] ?? et, cotizaciones: xs.length, total: Math.round(tot), promedio: xs.length ? Math.round(tot / xs.length) : null };
    });
    const ac = cs.filter((x) => x.estado === 'aceptada');
    const decididas = cs.filter((x) => x.estado === 'aceptada' || x.estado === 'rechazada').length;
    const tasa = pct(ac.length, decididas);
    return {
      columnas: [
        { clave: 'estado', titulo: 'Estado', ancho: 16 }, { clave: 'cotizaciones', titulo: 'Cotizaciones', tipo: 'entero', barra: true },
        { clave: 'total', titulo: 'Total mensual', tipo: 'dinero' }, { clave: 'promedio', titulo: 'Promedio', tipo: 'dinero' },
      ],
      filas,
      kpis: [
        { etiqueta: 'Cotizaciones', valor: numero(cs.length) },
        { etiqueta: 'Tasa de aceptación', valor: fmtPct(tasa), detalle: 'Aceptadas / (aceptadas + rechazadas)', tono: tasa == null ? undefined : tasa >= 40 ? 'ok' : 'alerta' },
        { etiqueta: 'Abono mensual ganado', valor: dinero(ac.reduce((a, x) => a + Number(x.total_mensual), 0), c.m) },
      ],
    };
  },
};

/** Legajo y nombre por id de empleado (RLS decide qué se ve). */
async function empleados(c: Ctx) {
  const es = datos(await c.sb.from('empleados').select('id, legajo, nombre, apellido'), 'personal') as any[];
  const m = new Map(es.map((e) => [e.id, e]));
  return (id: string) => ({ legajo: m.get(id)?.legajo ?? '—', persona: nombre(m.get(id)) });
}

async function consumos(c: Ctx, conSitio = false) {
  let q = c.sb.from('stock_movimientos').select(`material_id, sitio_id, cantidad, costo_unitario, materiales(codigo, nombre, unidad)${conSitio ? ', sitios(nombre)' : ''}`)
    .eq('tipo', 'consumo').gte('created_at', c.r.desde).lt('created_at', c.r.hasta);
  if (c.sitioId) q = q.eq('sitio_id', c.sitioId);
  return datos(await q, 'consumos') as any[];
}

export async function ejecutarReporte(def: DefReporte, perfil: Perfil, f: FiltrosReporte): Promise<ResultadoReporte> {
  const ej = EJECUTORES[def.clave];
  if (!ej) throw new Error(`Reporte sin implementar: ${def.clave}`);
  const sb = await createClient();
  const tz = perfil.empresa.zona_horaria;
  let sitioNombre: string | undefined;
  const sitioId = def.porSitio && f.sitioId ? f.sitioId : undefined;
  if (sitioId) {
    const { data } = await sb.from('sitios').select('nombre').eq('id', sitioId).maybeSingle();
    sitioNombre = data?.nombre ?? '\u0000'; // sitio fuera de alcance: no coincide con nada
  }
  return ej({ ...f, sitioId, sitioNombre, perfil, sb, tz, r: rangoDias(f.desde, f.hasta, tz), m: perfil.empresa.moneda });
}

export const reportesImplementados = () => Object.keys(EJECUTORES);
