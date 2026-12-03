import { Camera, Check } from 'lucide-react';
import { Fragment } from 'react';
import { FormAccion } from '@/components/FormAccion';
import { Badge, Encabezado, Pestanas, Vacio } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { nombreEmpleado, q } from '@/lib/consultas';
import { serializarCargaRapida } from '@/lib/domain/checklist';
import { fechaHora } from '@/lib/formato';
import { urlsFirmadas } from '@/lib/storage';
import { createClient } from '@/lib/supabase/server';
import { alternarPlantilla, guardarPlantilla } from './actions';

export const metadata = { title: 'Checklists' };

export default async function Checklists({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const perfil = await requirePermiso('checklists.gestionar');
  const sp = await searchParams;
  const vista = q(sp, 'vista') ?? 'plantillas';
  const ej = q(sp, 'ejecucion');
  const supabase = await createClient();
  const [{ data: plantillas }, { data: sitios }, { data: ejecuciones }, detalle] = await Promise.all([
    supabase.from('checklist_plantillas').select('*, sitios(nombre), checklist_tareas(area, descripcion, requiere_foto, orden)').order('activo', { ascending: false }).order('nombre'),
    supabase.from('sitios').select('id, nombre').eq('activo', true).order('nombre'),
    vista === 'historial' ? supabase.from('checklist_ejecuciones').select('*, checklist_plantillas(nombre), sitios(nombre), empleados(nombre, apellido)').order('completada_en', { ascending: false }).limit(200) : Promise.resolve({ data: [] }),
    ej ? supabase.from('checklist_respuestas').select('*, checklist_tareas(area, descripcion)').eq('ejecucion_id', ej) : Promise.resolve({ data: [] }),
  ]);
  const fotos = await urlsFirmadas((detalle.data ?? []).map((r: { foto_path: string | null }) => r.foto_path));
  const tz = perfil.empresa.zona_horaria;

  return (
    <div>
      <Encabezado titulo="Checklists y plan de tareas" descripcion="Plantillas por sitio o generales, agrupadas por área. Se completan desde la app de campo." />
      <Pestanas activa={vista} items={[{ clave: 'plantillas', label: 'Plantillas', href: '/panel/checklists' }, { clave: 'historial', label: 'Historial de ejecuciones', href: '/panel/checklists?vista=historial' }]} />
      {vista === 'plantillas' ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            {(plantillas ?? []).length === 0 && <Vacio>Sin plantillas.</Vacio>}
            {(plantillas ?? []).map((p) => {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const tareas = [...((p.checklist_tareas ?? []) as any[])].sort((a, b) => a.orden - b.orden);
              const areas = [...new Set(tareas.map((t) => t.area))];
              return (
                <details key={p.id} className={`card ${p.activo ? '' : 'opacity-60'}`}>
                  <summary className="flex cursor-pointer items-center justify-between">
                    {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                    <span><strong>{p.nombre}</strong> <span className="muted">· {(p.sitios as any)?.nombre ?? 'General'} · {tareas.length} tareas</span></span>
                    <span className="flex gap-1">{p.tipo === 'recorrido' && <Badge tono="azul">recorrido</Badge>}{!p.activo && <Badge>inactiva</Badge>}</span>
                  </summary>
                  <div className="mt-3 space-y-2">
                    {areas.map((a) => (
                      <div key={a}><div className="text-xs font-semibold uppercase text-zinc-500">{a}</div>
                        <ul className="ml-4 list-disc text-sm">{tareas.filter((t) => t.area === a).map((t, i) => <li key={i}>{t.descripcion} {t.requiere_foto && <Camera className="ml-1 inline size-3.5 text-zinc-400" aria-label="requiere foto" />}</li>)}</ul></div>
                    ))}
                    <div className="flex gap-2 pt-2">
                      <FormAccion accion={alternarPlantilla} boton={p.activo ? 'Desactivar' : 'Activar'} botonClase="btn-secundario btn-chico" className=""><input type="hidden" name="id" value={p.id} /><input type="hidden" name="activo" value={p.activo ? '0' : '1'} /></FormAccion>
                    </div>
                    <details><summary className="cursor-pointer text-sm text-marca-600">Editar (crea una versión nueva)</summary>
                      <FormAccion accion={guardarPlantilla} boton="Guardar versión nueva">
                        <input type="hidden" name="reemplaza" value={p.id} /><input type="hidden" name="sitio_id" value={p.sitio_id ?? ''} /><input type="hidden" name="tipo" value={p.tipo} />
                        <input name="nombre" defaultValue={p.nombre} className="input" />
                        <textarea name="tareas" rows={8} defaultValue={serializarCargaRapida(tareas)} className="input font-mono text-xs" />
                      </FormAccion>
                    </details>
                  </div>
                </details>
              );
            })}
          </div>
          <div className="card h-fit"><h2 className="mb-3">Nueva plantilla</h2>
            <FormAccion accion={guardarPlantilla} boton="Crear" resetear>
              <div><label>Nombre</label><input name="nombre" required className="input" /></div>
              <div><label>Sitio</label><select name="sitio_id" className="input"><option value="">General (todos los sitios)</option>{(sitios ?? []).map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></div>
              <div><label>Uso</label><select name="tipo" className="input"><option value="checklist">Checklist de campo</option><option value="recorrido">Plantilla de recorrido</option></select></div>
              <div><label>Tareas (carga rápida)</label><textarea name="tareas" rows={8} className="input font-mono text-xs" placeholder={'Baños: Limpiar sanitarios *\nBaños: Reponer papel\nHall: Trapear piso\nVaciar cestos'} /></div>
              <p className="muted text-xs">Una línea por tarea. <code>Área: tarea</code>. Terminá con <code>*</code> para exigir foto.</p>
            </FormAccion>
          </div>
        </div>
      ) : (ejecuciones ?? []).length === 0 ? <Vacio>Sin ejecuciones todavía.</Vacio> : (
        <div className="tabla-wrap"><table>
          <thead><tr><th>Fecha</th><th>Plantilla</th><th>Sitio</th><th>Persona</th><th>Turno</th></tr></thead>
          <tbody>{ejecuciones!.map((e) => (
            <Fragment key={e.id}>
              <tr><td><a className="text-marca-600" href={`/panel/checklists?vista=historial&ejecucion=${e.id}`}>{fechaHora(e.completada_en, tz)}</a></td>
                {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                <td>{(e.checklist_plantillas as any)?.nombre}</td><td>{(e.sitios as any)?.nombre}</td><td>{nombreEmpleado(e.empleados as any)}</td><td>{e.turno_id ? <Check className="size-4 text-emerald-600" /> : '—'}</td></tr>
              {ej === e.id && (
                <tr><td colSpan={5}><div className="grid gap-2 md:grid-cols-2">
                  {(detalle.data ?? []).map((r: { id: string; foto_path: string | null; observacion: string | null; checklist_tareas: { area: string; descripcion: string } }) => (
                    <div key={r.id} className="flex items-center gap-2 text-sm">
                      {r.foto_path && fotos[r.foto_path] ? <a target="_blank" href={fotos[r.foto_path]}><img src={fotos[r.foto_path]} alt="" className="h-12 w-12 rounded object-cover" /></a> : <span className="grid w-12 place-items-center"><Check className="size-4 text-emerald-600" /></span>}
                      <span><span className="muted">{r.checklist_tareas?.area}:</span> {r.checklist_tareas?.descripcion}{r.observacion && <span className="muted"> — {r.observacion}</span>}</span>
                    </div>
                  ))}
                </div></td></tr>
              )}
            </Fragment>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}
