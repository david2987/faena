import { EditorGeocerca } from '@/components/EditorGeocerca';
import { FormAccion } from '@/components/FormAccion';
import { guardarSitio } from './actions';

const ZONAS_HORARIAS = [
  'America/Argentina/Buenos_Aires', 'America/Montevideo', 'America/Santiago', 'America/Asuncion', 'America/La_Paz', 'America/Lima',
  'America/Bogota', 'America/Mexico_City', 'America/Sao_Paulo', 'America/New_York', 'Europe/Madrid', 'UTC',
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function FormSitio({ s = {}, clienteId, zonas }: { s?: Record<string, any>; clienteId?: string; zonas: { id: string; nombre: string }[] }) {
  return (
    <FormAccion accion={guardarSitio} boton={s.id ? 'Guardar sitio' : 'Crear sitio'}>
      {s.id && <input type="hidden" name="id" value={s.id} />}
      {clienteId && <input type="hidden" name="cliente_id" value={clienteId} />}
      <div className="grid gap-3 md:grid-cols-4">
        <div><label>Nombre del sitio</label><input name="nombre" defaultValue={s.nombre} required className="input" /></div>
        <div><label>Código del QR</label><input name="codigo" defaultValue={s.codigo ?? ''} maxLength={12} className="input font-mono uppercase" placeholder="Automático (ej.: SUR-004)" /></div>
        <div><label>Zona</label><select name="zona_id" defaultValue={s.zona_id ?? ''} className="input"><option value="">—</option>{zonas.map((z) => <option key={z.id} value={z.id}>{z.nombre}</option>)}</select></div>
        <div><label>Zona horaria</label><select name="zona_horaria" defaultValue={s.zona_horaria ?? ZONAS_HORARIAS[0]} className="input">{ZONAS_HORARIAS.map((z) => <option key={z}>{z}</option>)}</select></div>
      </div>
      <EditorGeocerca lat={s.lat} lng={s.lng} radio={s.radio_m} direccion={s.direccion} />
      <details><summary className="cursor-pointer text-sm text-zinc-500">Avanzado: polígono y límites</summary>
        <div className="mt-2 grid gap-3 md:grid-cols-3">
          <div className="md:col-span-2"><label>Polígono (opcional, reemplaza al radio)</label><textarea name="poligono" defaultValue={s.poligono ? JSON.stringify(s.poligono) : ''} rows={3} className="input font-mono text-xs" placeholder="[[-34.60,-58.38],[-34.60,-58.37],[-34.61,-58.37]]" /></div>
          <div><label>Límite de reclamos QR por hora</label><input name="reclamos_limite_hora" type="number" min={1} max={100} defaultValue={s.reclamos_limite_hora ?? 10} className="input" />
            {s.id && <><label className="mt-2">Estado</label><select name="activo" defaultValue={s.activo === false ? 'no' : 'si'} className="input"><option value="si">Activo</option><option value="no">Inactivo</option></select></>}
          </div>
        </div>
      </details>
    </FormAccion>
  );
}
