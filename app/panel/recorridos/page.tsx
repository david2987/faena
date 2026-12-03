import Link from 'next/link';
import { FormAccion } from '@/components/FormAccion';
import { crearRecorrido } from '@/components/recorridos/actions';
import { Encabezado, Estado, Vacio } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { fechaHora } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';

export const metadata = { title: 'Recorridos' };

export default async function Recorridos() {
  const perfil = await requirePermiso('recorridos.gestionar');
  const supabase = await createClient();
  const [{ data: recorridos }, { data: sitios }, { data: plantillas }] = await Promise.all([
    supabase.from('recorridos').select('*, sitios(nombre), perfiles(nombre)').order('created_at', { ascending: false }).limit(200),
    supabase.from('sitios').select('id, nombre').eq('activo', true).order('nombre'),
    supabase.from('checklist_plantillas').select('id, nombre').eq('activo', true).order('nombre'),
  ]);
  const cerrados = (recorridos ?? []).filter((r) => r.estado === 'cerrado');
  const prom = cerrados.length ? Math.round(cerrados.reduce((a, r) => a + Number(r.cumplimiento_pct ?? 0), 0) / cerrados.length) : null;
  return (
    <div>
      <Encabezado titulo="Recorridos de supervisión" descripcion={`Cumplimiento promedio: ${prom == null ? '—' : prom + '%'}`} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {(recorridos ?? []).length === 0 ? <Vacio>Sin recorridos.</Vacio> : (
            <div className="tabla-wrap"><table>
              <thead><tr><th>N°</th><th>Fecha</th><th>Sitio</th><th>Supervisor</th><th>Cumplimiento</th><th>Estado</th></tr></thead>
              <tbody>{recorridos!.map((r) => (
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                <tr key={r.id}><td><Link className="text-marca-600" href={`/panel/recorridos/${r.id}`}>{r.numero}</Link></td><td>{fechaHora(r.created_at, perfil.empresa.zona_horaria)}</td><td>{(r.sitios as any)?.nombre}</td>
                  {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                  <td>{(r.perfiles as any)?.nombre}</td><td>{r.cumplimiento_pct == null ? '—' : `${r.cumplimiento_pct}%`}</td><td><Estado valor={r.estado} /></td></tr>
              ))}</tbody>
            </table></div>
          )}
        </div>
        <div className="card h-fit"><h2 className="mb-3">Nuevo recorrido</h2>
          <FormAccion accion={crearRecorrido} boton="Comenzar">
            <input type="hidden" name="base" value="/panel/recorridos" />
            <div><label>Sitio</label><select name="sitio_id" className="input">{(sitios ?? []).map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></div>
            <div><label>Desde plantilla</label><select name="plantilla_id" className="input"><option value="">Punto por punto (vacío)</option>{(plantillas ?? []).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></div>
          </FormAccion>
        </div>
      </div>
    </div>
  );
}
