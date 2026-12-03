import { FormAccion } from '@/components/FormAccion';
import type { Resultado } from '@/lib/auth';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type E = Record<string, any>;

export function FormEmpleado({ accion, e = {}, zonas, boton }: {
  accion: (p: Resultado<unknown> | null, fd: FormData) => Promise<Resultado<unknown>>; e?: E; zonas: { id: string; nombre: string }[]; boton: string;
}) {
  return (
    <FormAccion accion={accion} className="grid gap-3 md:grid-cols-4" boton={boton}>
      {e.id && <input type="hidden" name="id" value={e.id} />}
      <div><label>Legajo</label><input name="legajo" defaultValue={e.legajo} required className="input" /></div>
      <div><label>Nombre</label><input name="nombre" defaultValue={e.nombre} required className="input" /></div>
      <div><label>Apellido</label><input name="apellido" defaultValue={e.apellido} required className="input" /></div>
      <div><label>Estado</label><select name="estado" defaultValue={e.estado ?? 'activo'} className="input"><option value="activo">Activo</option><option value="licencia">Licencia</option><option value="baja">Baja</option></select></div>
      <div><label>DNI</label><input name="dni" defaultValue={e.dni} className="input" /></div>
      <div><label>CUIL</label><input name="cuil" defaultValue={e.cuil} className="input" /></div>
      <div><label>Puesto</label><input name="puesto" defaultValue={e.puesto} className="input" /></div>
      <div><label>Ingreso</label><input type="date" name="fecha_ingreso" defaultValue={e.fecha_ingreso ?? ''} className="input" /></div>
      <div><label>Zona</label><select name="zona_id" defaultValue={e.zona_id ?? ''} className="input"><option value="">—</option>{zonas.map((z) => <option key={z.id} value={z.id}>{z.nombre}</option>)}</select></div>
      <div><label>Teléfono</label><input name="telefono" defaultValue={e.telefono} className="input" /></div>
      <div><label>Email</label><input name="email" type="email" defaultValue={e.email} className="input" /></div>
      <div className="flex items-end"><label className="flex items-center gap-2 font-normal"><input type="checkbox" name="es_cubrefaltas" defaultChecked={e.es_cubrefaltas} /> Cubrefaltas</label></div>
      <div><label>Modalidad</label><select name="modalidad" defaultValue={e.modalidad ?? 'hora'} className="input"><option value="hora">Por hora</option><option value="jornal">Por jornal</option><option value="mensual">Mensual</option></select></div>
      <div><label>Valor hora</label><input type="number" step="0.01" name="valor_hora" defaultValue={e.valor_hora ?? 0} className="input" /></div>
      <div><label>Valor jornal</label><input type="number" step="0.01" name="valor_jornal" defaultValue={e.valor_jornal ?? 0} className="input" /></div>
      <div><label>Sueldo mensual</label><input type="number" step="0.01" name="sueldo_mensual" defaultValue={e.sueldo_mensual ?? 0} className="input" /></div>
      <div><label>Recargo extra % (propio)</label><input type="number" step="0.01" name="recargo_extra_pct" defaultValue={e.recargo_extra_pct ?? ''} placeholder="empresa" className="input" /></div>
      <div><label>Recargo nocturno %</label><input type="number" step="0.01" name="recargo_nocturno_pct" defaultValue={e.recargo_nocturno_pct ?? ''} placeholder="empresa" className="input" /></div>
      <div><label>Recargo feriado %</label><input type="number" step="0.01" name="recargo_feriado_pct" defaultValue={e.recargo_feriado_pct ?? ''} placeholder="empresa" className="input" /></div>
    </FormAccion>
  );
}
