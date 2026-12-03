import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { FormAccion } from '@/components/FormAccion';
import { Encabezado, Estado } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { hoy, nombreEmpleado, q, rangoDias } from '@/lib/consultas';
import { fechaLocal, horaLocal, sumarDias } from '@/lib/domain/tz';
import { createClient } from '@/lib/supabase/server';
import { asignarVacante, cancelarTurno, cargaMasiva, crearTurno, duplicarSemana } from './actions';

export const metadata = { title: 'Turnos' };
const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

function lunesDe(ymd: string) {
  const dow = (new Date(ymd + 'T12:00:00Z').getUTCDay() + 6) % 7;
  return sumarDias(ymd, -dow);
}

export default async function Turnos({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const perfil = await requirePermiso('turnos.ver', 'turnos.gestionar');
  const sp = await searchParams;
  const tz = perfil.empresa.zona_horaria;
  const lunes = lunesDe(q(sp, 'semana') ?? hoy(tz));
  const domingo = sumarDias(lunes, 6);
  const dias = Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i));
  const r = rangoDias(lunes, domingo, tz);
  const filtroSitio = q(sp, 'sitio');
  const supabase = await createClient();
  const gestiona = perfil.permisos.has('turnos.gestionar');

  const [{ data: sitios }, { data: empleados }, { data: turnos }] = await Promise.all([
    supabase.from('sitios').select('id, nombre, zona_horaria').eq('activo', true).order('nombre'),
    supabase.from('empleados').select('id, nombre, apellido').eq('estado', 'activo').order('apellido'),
    supabase.from('turnos').select('id, sitio_id, empleado_id, inicio, fin, estado, es_cobertura, empleados(nombre, apellido)')
      .gte('inicio', r.desde).lt('inicio', r.hasta).neq('estado', 'cancelado').order('inicio'),
  ]);
  const sitiosVis = (sitios ?? []).filter((s) => !filtroSitio || s.id === filtroSitio);
  const vacantes = (turnos ?? []).filter((t) => !t.empleado_id).length;

  return (
    <div>
      <Encabezado titulo="Turnos" descripcion={`Semana del ${lunes.split('-').reverse().join('/')} · ${turnos?.length ?? 0} turnos · ${vacantes} vacantes`}>
        <Link className="btn-secundario" href={`/panel/turnos?semana=${sumarDias(lunes, -7)}${filtroSitio ? `&sitio=${filtroSitio}` : ''}`} aria-label="Semana anterior"><ChevronLeft className="size-4" />Anterior</Link>
        <Link className="btn-secundario" href="/panel/turnos">Hoy</Link>
        <Link className="btn-secundario" href={`/panel/turnos?semana=${sumarDias(lunes, 7)}${filtroSitio ? `&sitio=${filtroSitio}` : ''}`} aria-label="Semana siguiente">Siguiente<ChevronRight className="size-4" /></Link>
        {gestiona && (
          <FormAccion accion={duplicarSemana} boton="Duplicar semana" botonClase="btn-secundario" className="" confirmar="¿Copiar todos los turnos de esta semana a la siguiente?">
            <input type="hidden" name="desde" value={r.desde} /><input type="hidden" name="hasta" value={r.hasta} />
          </FormAccion>
        )}
      </Encabezado>

      <form className="mb-3 flex gap-2">
        <input type="hidden" name="semana" value={lunes} />
        <select name="sitio" defaultValue={filtroSitio ?? ''} className="input max-w-xs"><option value="">Todos los sitios</option>{(sitios ?? []).map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select>
        <button className="btn-secundario mt-1">Ver</button>
      </form>

      <div className="tabla-wrap">
        <table className="min-w-[900px]">
          <thead><tr><th className="w-40">Sitio</th>{dias.map((d, i) => <th key={d} className={d === hoy(tz) ? 'text-marca-600' : ''}>{DIAS[i]} {d.slice(8)}</th>)}</tr></thead>
          <tbody>
            {sitiosVis.map((s) => (
              <tr key={s.id}>
                <td className="font-medium">{s.nombre}</td>
                {dias.map((d) => {
                  const ts = (turnos ?? []).filter((t) => t.sitio_id === s.id && fechaLocal(new Date(t.inicio), s.zona_horaria) === d);
                  return (
                    <td key={d} className="space-y-1">
                      {ts.map((t) => (
                        <div key={t.id} className={`rounded-md border p-1.5 text-xs ${!t.empleado_id ? 'border-dashed border-red-300 bg-red-50 dark:bg-red-950/30' : t.es_cobertura ? 'border-violet-300 bg-violet-50 dark:bg-violet-950/30' : 'border-zinc-200 dark:border-zinc-700'}`}>
                          <div className="font-medium tabular-nums">{horaLocal(new Date(t.inicio), s.zona_horaria)}–{horaLocal(new Date(t.fin), s.zona_horaria)}</div>
                          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                          <div className="truncate">{t.empleado_id ? nombreEmpleado(t.empleados as any) : 'VACANTE'}</div>
                          {t.estado !== 'planificado' && <Estado valor={t.estado} />}
                          {gestiona && t.estado === 'planificado' && (
                            <details className="mt-1"><summary className="cursor-pointer text-zinc-500">editar</summary>
                              <FormAccion accion={asignarVacante} boton="Asignar" botonClase="btn-secundario btn-chico" className="mt-1 space-y-1">
                                <input type="hidden" name="id" value={t.id} />
                                <select name="empleado_id" defaultValue={t.empleado_id ?? ''} className="input text-xs"><option value="">Vacante</option>{(empleados ?? []).map((e) => <option key={e.id} value={e.id}>{nombreEmpleado(e)}</option>)}</select>
                              </FormAccion>
                              <FormAccion accion={cancelarTurno} boton="Cancelar turno" botonClase="btn-peligro btn-chico mt-1" className="" confirmar="¿Cancelar este turno?"><input type="hidden" name="id" value={t.id} /></FormAccion>
                            </details>
                          )}
                        </div>
                      ))}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {gestiona && (
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <div className="card">
            <h2 className="mb-3">Nuevo turno</h2>
            <FormAccion accion={crearTurno} className="grid grid-cols-2 gap-3" boton="Crear turno">
              <div className="col-span-2"><label>Sitio</label><select name="sitio_id" required className="input">{(sitios ?? []).map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></div>
              <div className="col-span-2"><label>Persona (vacío = vacante)</label><select name="empleado_id" className="input"><option value="">Vacante</option>{(empleados ?? []).map((e) => <option key={e.id} value={e.id}>{nombreEmpleado(e)}</option>)}</select></div>
              <div><label>Fecha</label><input type="date" name="fecha" defaultValue={lunes} required className="input" /></div>
              <div><label>Pausa (min)</label><input type="number" name="pausa_min" defaultValue={0} min={0} max={180} className="input" /></div>
              <div><label>Inicio</label><input type="time" name="hora_inicio" defaultValue="08:00" required className="input" /></div>
              <div><label>Fin</label><input type="time" name="hora_fin" defaultValue="16:00" required className="input" /></div>
              <p className="muted col-span-2 text-xs">Horas en la zona horaria del sitio. Si el fin es menor que el inicio, el turno termina al día siguiente (nocturno).</p>
            </FormAccion>
          </div>
          <div className="card">
            <h2 className="mb-3">Patrón semanal / carga masiva</h2>
            <FormAccion accion={cargaMasiva} className="grid grid-cols-2 gap-3" boton="Generar turnos">
              <div className="col-span-2"><label>Sitio</label><select name="sitio_id" required className="input">{(sitios ?? []).map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></div>
              <div className="col-span-2"><label>Persona (vacío = vacantes)</label><select name="empleado_id" className="input"><option value="">Vacante</option>{(empleados ?? []).map((e) => <option key={e.id} value={e.id}>{nombreEmpleado(e)}</option>)}</select></div>
              <div><label>Desde</label><input type="date" name="desde" defaultValue={lunes} required className="input" /></div>
              <div><label>Hasta</label><input type="date" name="hasta" defaultValue={sumarDias(lunes, 27)} required className="input" /></div>
              <div><label>Inicio</label><input type="time" name="hora_inicio" defaultValue="08:00" required className="input" /></div>
              <div><label>Fin</label><input type="time" name="hora_fin" defaultValue="16:00" required className="input" /></div>
              <div><label>Pausa (min)</label><input type="number" name="pausa_min" defaultValue={30} className="input" /></div>
              <div className="col-span-2 flex flex-wrap gap-3">{DIAS.map((d, i) => <label key={d} className="flex items-center gap-1 font-normal"><input type="checkbox" name="dias" value={i} defaultChecked={i < 5} />{d}</label>)}</div>
            </FormAccion>
          </div>
        </div>
      )}
    </div>
  );
}
