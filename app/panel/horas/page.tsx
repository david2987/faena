import Link from 'next/link';
import { ExportarExcel } from '@/components/ExportarExcel';
import { Badge, Encabezado, Vacio } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { hoy, nombreEmpleado, q } from '@/lib/consultas';
import { formatearMinutos as fm } from '@/lib/domain/horas';
import { rangoPeriodo } from '@/lib/domain/prenomina';
import { fecha, hora } from '@/lib/formato';
import { calcularHorasPeriodo } from '@/lib/horasServidor';
import { createClient } from '@/lib/supabase/server';

export const metadata = { title: 'Horas' };

export default async function Horas({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const perfil = await requirePermiso('horas.ver');
  const sp = await searchParams;
  const tz = perfil.empresa.zona_horaria;
  const def = rangoPeriodo(perfil.empresa.config.periodo_liquidacion ?? 'quincenal', hoy(tz));
  const desde = q(sp, 'desde') ?? def.desde;
  const hasta = q(sp, 'hasta') ?? def.hasta;
  const emp = q(sp, 'empleado');
  const supabase = await createClient();
  const [{ data: empleados }, { jornadas, resumen }] = await Promise.all([
    supabase.from('empleados').select('id, legajo, nombre, apellido').neq('estado', 'baja').order('apellido'),
    calcularHorasPeriodo(perfil, desde, hasta, emp),
  ]);
  const nombres = new Map((empleados ?? []).map((e) => [e.id, e]));
  const filas = [...resumen.entries()].map(([id, r]) => ({ id, e: nombres.get(id), r })).sort((a, b) => nombreEmpleado(a.e).localeCompare(nombreEmpleado(b.e)));

  return (
    <div>
      <Encabezado titulo="Horas trabajadas" descripcion="Calculadas desde los fichajes reales contra el turno planificado, en la hora de cada sitio.">
        <ExportarExcel nombre={`horas_${desde}_${hasta}`} filas={filas.map(({ e, r }) => ({
          legajo: e?.legajo, persona: nombreEmpleado(e), jornadas: r.jornadas, trabajadas: fm(r.trabajadosMin), normales: fm(r.normalesMin),
          extra: fm(r.extraMin), nocturnas: fm(r.nocturnosMin), feriado: fm(r.feriadoMin), retardo_min: r.retardoMin, salida_anticipada_min: r.salidaAnticipadaMin, incompletas: r.incompletas,
        }))} columnas={[
          { clave: 'legajo', titulo: 'Legajo' }, { clave: 'persona', titulo: 'Persona', ancho: 28 }, { clave: 'jornadas', titulo: 'Jornadas' },
          { clave: 'trabajadas', titulo: 'Trabajadas' }, { clave: 'normales', titulo: 'Normales' }, { clave: 'extra', titulo: 'Extra' },
          { clave: 'nocturnas', titulo: 'Nocturnas' }, { clave: 'feriado', titulo: 'Feriado' }, { clave: 'retardo_min', titulo: 'Retardo (min)' },
          { clave: 'salida_anticipada_min', titulo: 'Salida anticipada (min)' }, { clave: 'incompletas', titulo: 'Sin salida' },
        ]} />
      </Encabezado>
      <form className="card mb-4 flex flex-wrap items-end gap-3">
        <div><label>Desde</label><input type="date" name="desde" defaultValue={desde} className="input" /></div>
        <div><label>Hasta</label><input type="date" name="hasta" defaultValue={hasta} className="input" /></div>
        <div className="min-w-56"><label>Persona</label><select name="empleado" defaultValue={emp ?? ''} className="input"><option value="">Todas</option>{(empleados ?? []).map((e) => <option key={e.id} value={e.id}>{nombreEmpleado(e)}</option>)}</select></div>
        <button className="btn-secundario">Calcular</button>
      </form>

      {filas.length === 0 ? <Vacio>Sin jornadas en el período.</Vacio> : (
        <div className="tabla-wrap"><table>
          <thead><tr><th>Persona</th><th>Jornadas</th><th>Trabajadas</th><th>Normales</th><th>Extra</th><th>Nocturnas</th><th>Feriado</th><th>Retardo</th><th>Salida antic.</th><th>Sin salida</th></tr></thead>
          <tbody>{filas.map(({ id, e, r }) => (
            <tr key={id}>
              <td><Link className="text-marca-600" href={`/panel/horas?desde=${desde}&hasta=${hasta}&empleado=${id}`}>{nombreEmpleado(e)}</Link></td>
              <td>{r.jornadas}</td><td className="tabular-nums">{fm(r.trabajadosMin)}</td><td className="tabular-nums">{fm(r.normalesMin)}</td>
              <td className="tabular-nums">{fm(r.extraMin)}</td><td className="tabular-nums">{fm(r.nocturnosMin)}</td><td className="tabular-nums">{fm(r.feriadoMin)}</td>
              <td>{r.retardoMin ? <Badge tono="ambar">{r.retardoMin} min</Badge> : '—'}</td><td>{r.salidaAnticipadaMin ? `${r.salidaAnticipadaMin} min` : '—'}</td>
              <td>{r.incompletas ? <Badge tono="rojo">{r.incompletas}</Badge> : '—'}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}

      {emp && jornadas.length > 0 && (
        <div className="mt-6">
          <h2 className="mb-2">Día por día · {nombreEmpleado(nombres.get(emp))}</h2>
          <div className="tabla-wrap"><table>
            <thead><tr><th>Fecha</th><th>Sitio</th><th>Entrada</th><th>Salida</th><th>Pausa</th><th>Trabajadas</th><th>Extra</th><th>Nocturnas</th><th>Retardo</th><th></th></tr></thead>
            <tbody>{jornadas.map((j, i) => (
              <tr key={i}><td>{fecha(j.fecha)}</td><td>{j.sitio}</td><td>{hora(j.entrada, tz)}</td><td>{hora(j.salida, tz)}</td>
                <td>{j.pausaMin} min{j.pausaFichada ? '' : ' (plan.)'}</td><td className="tabular-nums">{fm(j.trabajadosMin)}</td><td className="tabular-nums">{fm(j.extraMin)}</td>
                <td className="tabular-nums">{fm(j.nocturnosMin)}</td><td>{j.retardoMin ? `${j.retardoMin} min` : '—'}</td><td>{j.incompleta && <Badge tono="rojo">sin salida</Badge>}</td></tr>
            ))}</tbody>
          </table></div>
        </div>
      )}
    </div>
  );
}
