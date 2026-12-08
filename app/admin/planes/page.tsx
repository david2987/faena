import { FormAccion } from '@/components/FormAccion';
import { Encabezado } from '@/components/ui';
import { requireAdminPlataforma, type Plan } from '@/lib/plataforma';
import { createClient } from '@/lib/supabase/server';
import { guardarPlan } from '../actions';

export const metadata = { title: 'Planes · Administración' };

function CamposPlan({ p }: { p?: Plan }) {
  const n = (v: number | null | undefined) => (v == null ? '' : String(v));
  return (
    <>
      {p ? <input type="hidden" name="clave" value={p.clave} /> : (
        <div><label>Clave</label><input name="clave" required pattern="[a-z0-9_]{2,30}" placeholder="pyme" className="input font-mono" /></div>
      )}
      <div><label>Nombre</label><input name="nombre" required defaultValue={p?.nombre} className="input" /></div>
      <div className="sm:col-span-2"><label>Descripción</label><input name="descripcion" defaultValue={p?.descripcion ?? ''} className="input" /></div>
      <div><label>Precio mensual</label><input name="precio_mensual" type="number" step="0.01" min="0" defaultValue={n(p?.precio_mensual)} placeholder="a convenir" className="input" /></div>
      <div><label>Moneda</label><input name="moneda" maxLength={3} defaultValue={p?.moneda ?? 'USD'} className="input uppercase" /></div>
      <div><label>Máx. empleados</label><input name="max_empleados" type="number" min="0" defaultValue={n(p?.max_empleados)} placeholder="sin límite" className="input" /></div>
      <div><label>Máx. sitios</label><input name="max_sitios" type="number" min="0" defaultValue={n(p?.max_sitios)} placeholder="sin límite" className="input" /></div>
      <div><label>Máx. usuarios oficina</label><input name="max_usuarios" type="number" min="1" defaultValue={n(p?.max_usuarios)} placeholder="sin límite" className="input" /></div>
      <div><label>Días de prueba</label><input name="dias_prueba" type="number" min="1" defaultValue={n(p?.dias_prueba)} placeholder="no es prueba" className="input" /></div>
      <div><label>Días de gracia</label><input name="dias_gracia" type="number" min="0" defaultValue={p?.dias_gracia ?? 7} className="input" /></div>
      <div><label>Orden</label><input name="orden" type="number" min="0" defaultValue={p?.orden ?? 0} className="input" /></div>
      <label className="flex items-center gap-2 self-end pb-2 font-normal"><input type="checkbox" name="activo" defaultChecked={p?.activo ?? true} />Disponible para altas</label>
    </>
  );
}

export default async function AdminPlanes() {
  await requireAdminPlataforma();
  const supabase = await createClient();
  const { data } = await supabase.from('planes').select('*').order('orden');
  const planes = (data ?? []) as Plan[];

  return (
    <>
      <Encabezado eyebrow="Plataforma" titulo="Planes"
        descripcion="Límites y precios de cada plan. Los límites se controlan en la base de datos: al llegar al tope, la empresa no puede dar de alta más empleados, sitios o usuarios de oficina. Un campo vacío es sin límite." />
      <div className="space-y-4">
        {planes.map((p) => (
          <div key={p.clave} className="card">
            <h2 className="mb-3">{p.nombre} <span className="muted font-mono text-xs">{p.clave}</span></h2>
            <FormAccion accion={guardarPlan} boton="Guardar" botonClase="btn-secundario" className="grid gap-3 sm:grid-cols-6"><CamposPlan p={p} /></FormAccion>
          </div>
        ))}
        <div className="card">
          <h2 className="mb-3">Nuevo plan</h2>
          <FormAccion accion={guardarPlan} boton="Crear plan" resetear className="grid gap-3 sm:grid-cols-6"><CamposPlan /></FormAccion>
        </div>
      </div>
    </>
  );
}
