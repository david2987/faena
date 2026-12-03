import Link from 'next/link';
import { FormAccion } from '@/components/FormAccion';
import { Encabezado, Estado, Vacio } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { hoy } from '@/lib/consultas';
import { rangoPeriodo } from '@/lib/domain/prenomina';
import { dinero, fecha, fechaHora } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';
import { crearPrenomina } from './actions';

export const metadata = { title: 'Prenómina' };

export default async function Prenominas() {
  const perfil = await requirePermiso('prenomina.ver', 'prenomina.generar');
  const supabase = await createClient();
  const { data } = await supabase.from('prenominas').select('*').order('desde', { ascending: false });
  const tipo = perfil.empresa.config.periodo_liquidacion ?? 'quincenal';
  const r = rangoPeriodo(tipo, hoy(perfil.empresa.zona_horaria));
  return (
    <div>
      <Encabezado titulo="Prenómina" descripcion="Del fichaje a la quincena, sin recaptura. Validada = congelada." />
      {perfil.permisos.has('prenomina.generar') && (
        <div className="card mb-6">
          <h2 className="mb-3">Nueva prenómina</h2>
          <FormAccion accion={crearPrenomina} className="grid gap-3 md:grid-cols-5" boton="Generar">
            <div className="md:col-span-2"><label>Nombre</label><input name="nombre" defaultValue={`${tipo[0].toUpperCase()}${tipo.slice(1)} ${fecha(r.desde)}–${fecha(r.hasta)}`} className="input" /></div>
            <div><label>Período</label><select name="tipo_periodo" defaultValue={tipo} className="input"><option value="semanal">Semanal</option><option value="quincenal">Quincenal</option><option value="mensual">Mensual</option><option value="libre">Rango libre</option></select></div>
            <div><label>Desde</label><input type="date" name="desde" defaultValue={r.desde} className="input" /></div>
            <div><label>Hasta</label><input type="date" name="hasta" defaultValue={r.hasta} className="input" /></div>
          </FormAccion>
        </div>
      )}
      {(data ?? []).length === 0 ? <Vacio>Todavía no hay prenóminas.</Vacio> : (
        <div className="tabla-wrap"><table>
          <thead><tr><th>Nombre</th><th>Período</th><th>Estado</th><th>Total estimado</th><th>Validada</th></tr></thead>
          <tbody>{data!.map((p) => (
            <tr key={p.id}><td><Link className="text-marca-600" href={`/panel/prenomina/${p.id}`}>{p.nombre}</Link></td><td>{fecha(p.desde)} – {fecha(p.hasta)}</td>
              <td><Estado valor={p.estado} /></td><td className="tabular-nums">{dinero(p.total, perfil.empresa.moneda)}</td><td>{p.validada_en ? fechaHora(p.validada_en, perfil.empresa.zona_horaria) : '—'}</td></tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}
