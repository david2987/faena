import { ExportarExcel } from '@/components/ExportarExcel';
import { Encabezado, Pestanas, Vacio } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { hoy, q, rangoDias } from '@/lib/consultas';
import { formatearMinutos as fm } from '@/lib/domain/horas';
import { sumarDias } from '@/lib/domain/tz';
import { dinero, numero } from '@/lib/formato';
import { calcularHorasPeriodo } from '@/lib/horasServidor';
import { createClient } from '@/lib/supabase/server';

export const metadata = { title: 'Reportes' };

export default async function Reportes({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const perfil = await requirePermiso('reportes.ver');
  const sp = await searchParams;
  const tz = perfil.empresa.zona_horaria;
  const hasta = q(sp, 'hasta') ?? hoy(tz);
  const desde = q(sp, 'desde') ?? sumarDias(hasta, -29);
  const vista = q(sp, 'vista') ?? 'sitios';
  const r = rangoDias(desde, hasta, tz);
  const m = perfil.empresa.moneda;
  const supabase = await createClient();

  const [{ data: sitios }, { data: turnos }, { data: faltas }, { data: consumos }, { data: recorridos }, { data: reclamos }, horas] = await Promise.all([
    supabase.from('sitios').select('id, nombre').order('nombre'),
    supabase.from('turnos').select('sitio_id, estado, empleado_id').gte('inicio', r.desde).lt('inicio', r.hasta).neq('estado', 'cancelado'),
    supabase.from('faltas').select('sitio_id, estado, motivo').gte('detectada_en', r.desde).lt('detectada_en', r.hasta),
    supabase.from('stock_movimientos').select('sitio_id, material_id, cantidad, costo_unitario, materiales(codigo, nombre, unidad)').eq('tipo', 'consumo').gte('created_at', r.desde).lt('created_at', r.hasta),
    supabase.from('recorridos').select('sitio_id, cumplimiento_pct').eq('estado', 'cerrado').gte('cerrado_en', r.desde).lt('cerrado_en', r.hasta),
    supabase.from('reclamos').select('sitio_id, estado').gte('created_at', r.desde).lt('created_at', r.hasta),
    calcularHorasPeriodo(perfil, desde, hasta),
  ]);

  const porSitio = (sitios ?? []).map((s) => {
    const ts = (turnos ?? []).filter((t) => t.sitio_id === s.id);
    const conEntrada = ts.filter((t) => t.estado === 'en_curso' || t.estado === 'completado').length;
    const fs = (faltas ?? []).filter((f) => f.sitio_id === s.id);
    const mat = (consumos ?? []).filter((c) => c.sitio_id === s.id).reduce((a, c) => a + Number(c.cantidad) * Number(c.costo_unitario ?? 0), 0);
    const rec = (recorridos ?? []).filter((x) => x.sitio_id === s.id);
    const hs = horas.jornadas.filter((j) => j.sitio === s.nombre).reduce((a, j) => a + j.trabajadosMin, 0);
    return {
      sitio: s.nombre, turnos: ts.length, cobertura: ts.length ? Math.round((100 * conEntrada) / ts.length) : null,
      faltas: fs.length, faltasCubiertas: fs.filter((f) => f.estado === 'cubierta').length, horas: fm(hs), materiales: Math.round(mat),
      recorridos: rec.length, cumplimiento: rec.length ? Math.round(rec.reduce((a, x) => a + Number(x.cumplimiento_pct), 0) / rec.length) : null,
      reclamos: (reclamos ?? []).filter((x) => x.sitio_id === s.id).length,
    };
  }).filter((x) => x.turnos || x.materiales || x.reclamos || x.recorridos);

  const porMaterial = new Map<string, { codigo: string; material: string; unidad: string; cantidad: number; valor: number }>();
  for (const c of consumos ?? []) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mt = c.materiales as any;
    const x = porMaterial.get(c.material_id) ?? { codigo: mt?.codigo, material: mt?.nombre, unidad: mt?.unidad, cantidad: 0, valor: 0 };
    x.cantidad += Number(c.cantidad);
    x.valor += Number(c.cantidad) * Number(c.costo_unitario ?? 0);
    porMaterial.set(c.material_id, x);
  }
  const { data: empleados } = await supabase.from('empleados').select('id, legajo, nombre, apellido');
  const nombres = new Map((empleados ?? []).map((e) => [e.id, e]));
  const porPersona = [...horas.resumen.entries()].map(([id, h]) => ({
    legajo: nombres.get(id)?.legajo, persona: `${nombres.get(id)?.apellido ?? ''}, ${nombres.get(id)?.nombre ?? ''}`,
    jornadas: h.jornadas, trabajadas: fm(h.trabajadosMin), extra: fm(h.extraMin), nocturnas: fm(h.nocturnosMin), retardo: h.retardoMin, incompletas: h.incompletas,
  })).sort((a, b) => a.persona.localeCompare(b.persona));

  const base = `/panel/reportes?desde=${desde}&hasta=${hasta}`;
  return (
    <div>
      <Encabezado titulo="Reportes" descripcion="Todo exportable a Excel." />
      <form className="card mb-4 flex flex-wrap items-end gap-3">
        <div><label>Desde</label><input type="date" name="desde" defaultValue={desde} className="input" /></div>
        <div><label>Hasta</label><input type="date" name="hasta" defaultValue={hasta} className="input" /></div>
        <input type="hidden" name="vista" value={vista} /><button className="btn-secundario">Actualizar</button>
      </form>
      <Pestanas activa={vista} items={[{ clave: 'sitios', label: 'Por sitio', href: `${base}&vista=sitios` }, { clave: 'personas', label: 'Horas por persona', href: `${base}&vista=personas` }, { clave: 'materiales', label: 'Consumo de materiales', href: `${base}&vista=materiales` }]} />

      {vista === 'sitios' && (porSitio.length === 0 ? <Vacio>Sin datos en el período.</Vacio> : (
        <>
          <div className="mb-2 flex justify-end"><ExportarExcel nombre={`reporte_sitios_${desde}_${hasta}`} filas={porSitio} columnas={[
            { clave: 'sitio', titulo: 'Sitio', ancho: 26 }, { clave: 'turnos', titulo: 'Turnos' }, { clave: 'cobertura', titulo: 'Cobertura %' }, { clave: 'faltas', titulo: 'Faltas' },
            { clave: 'faltasCubiertas', titulo: 'Faltas cubiertas' }, { clave: 'horas', titulo: 'Horas' }, { clave: 'materiales', titulo: 'Materiales ($)' },
            { clave: 'recorridos', titulo: 'Recorridos' }, { clave: 'cumplimiento', titulo: 'Cumplimiento %' }, { clave: 'reclamos', titulo: 'Reclamos' }]} /></div>
          <div className="tabla-wrap"><table>
            <thead><tr><th>Sitio</th><th>Turnos</th><th>Cobertura</th><th>Faltas</th><th>Horas</th><th className="text-right">Materiales</th><th>Recorridos</th><th>Cumplimiento</th><th>Reclamos</th></tr></thead>
            <tbody>{porSitio.map((x) => (
              <tr key={x.sitio}><td>{x.sitio}</td><td>{x.turnos}</td><td>{x.cobertura == null ? '—' : `${x.cobertura}%`}</td><td>{x.faltas} <span className="muted text-xs">({x.faltasCubiertas} cubiertas)</span></td>
                <td className="tabular-nums">{x.horas}</td><td className="text-right tabular-nums">{dinero(x.materiales, m)}</td><td>{x.recorridos}</td><td>{x.cumplimiento == null ? '—' : `${x.cumplimiento}%`}</td><td>{x.reclamos}</td></tr>
            ))}</tbody>
          </table></div>
        </>
      ))}

      {vista === 'personas' && (porPersona.length === 0 ? <Vacio>Sin jornadas.</Vacio> : (
        <>
          <div className="mb-2 flex justify-end"><ExportarExcel nombre={`horas_personas_${desde}_${hasta}`} filas={porPersona} columnas={[
            { clave: 'legajo', titulo: 'Legajo' }, { clave: 'persona', titulo: 'Persona', ancho: 28 }, { clave: 'jornadas', titulo: 'Jornadas' }, { clave: 'trabajadas', titulo: 'Trabajadas' },
            { clave: 'extra', titulo: 'Extra' }, { clave: 'nocturnas', titulo: 'Nocturnas' }, { clave: 'retardo', titulo: 'Retardo (min)' }, { clave: 'incompletas', titulo: 'Sin salida' }]} /></div>
          <div className="tabla-wrap"><table><thead><tr><th>Legajo</th><th>Persona</th><th>Jornadas</th><th>Trabajadas</th><th>Extra</th><th>Nocturnas</th><th>Retardo</th><th>Sin salida</th></tr></thead>
            <tbody>{porPersona.map((x) => <tr key={x.legajo + x.persona}><td>{x.legajo}</td><td>{x.persona}</td><td>{x.jornadas}</td><td>{x.trabajadas}</td><td>{x.extra}</td><td>{x.nocturnas}</td><td>{x.retardo} min</td><td>{x.incompletas}</td></tr>)}</tbody></table></div>
        </>
      ))}

      {vista === 'materiales' && (porMaterial.size === 0 ? <Vacio>Sin consumos.</Vacio> : (
        <>
          <div className="mb-2 flex justify-end"><ExportarExcel nombre={`consumo_${desde}_${hasta}`} filas={[...porMaterial.values()]} columnas={[{ clave: 'codigo', titulo: 'Código' }, { clave: 'material', titulo: 'Material', ancho: 28 }, { clave: 'unidad', titulo: 'Unidad' }, { clave: 'cantidad', titulo: 'Cantidad' }, { clave: 'valor', titulo: 'Valor' }]} /></div>
          <div className="tabla-wrap"><table><thead><tr><th>Código</th><th>Material</th><th className="text-right">Cantidad</th><th className="text-right">Valorizado</th></tr></thead>
            <tbody>{[...porMaterial.values()].sort((a, b) => b.valor - a.valor).map((x) => <tr key={x.codigo}><td>{x.codigo}</td><td>{x.material}</td><td className="text-right">{numero(x.cantidad, 2)} {x.unidad}</td><td className="text-right">{dinero(x.valor, m)}</td></tr>)}</tbody></table></div>
        </>
      ))}
    </div>
  );
}
