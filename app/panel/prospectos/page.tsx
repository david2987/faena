import { FormAccion } from '@/components/FormAccion';
import { Encabezado } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { hoy } from '@/lib/consultas';
import { dinero, fecha } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';
import { guardarProspecto, moverEtapa } from './actions';

export const metadata = { title: 'Prospectos' };
const ETAPAS: [string, string][] = [['nuevo', 'Nuevo'], ['contactado', 'Contactado'], ['visita', 'Visita'], ['propuesta', 'Propuesta'], ['negociacion', 'Negociación'], ['ganado', 'Ganado'], ['perdido', 'Perdido']];

export default async function Prospectos() {
  const perfil = await requirePermiso('prospectos.gestionar');
  const supabase = await createClient();
  const { data } = await supabase.from('prospectos').select('*').order('proxima_fecha', { ascending: true, nullsFirst: false });
  const h = hoy(perfil.empresa.zona_horaria);
  const m = perfil.empresa.moneda;
  return (
    <div>
      <Encabezado titulo="Prospectos" descripcion="Tablero por etapa. El prospecto ganado se convierte en cliente." />
      <div className="mb-6 flex gap-3 overflow-x-auto pb-2">
        {ETAPAS.map(([k, l]) => {
          const items = (data ?? []).filter((p) => p.etapa === k);
          const total = items.reduce((a, p) => a + Number(p.valor_estimado ?? 0), 0);
          return (
            <div key={k} className="w-64 shrink-0 rounded-xl bg-zinc-100 p-2 dark:bg-zinc-900">
              <div className="mb-2 flex justify-between px-1 text-sm font-medium"><span>{l} ({items.length})</span><span className="muted text-xs">{total ? dinero(total, m) : ''}</span></div>
              <div className="space-y-2">
                {items.map((p) => (
                  <details key={p.id} className="rounded-lg bg-white p-2 text-sm shadow-sm dark:bg-zinc-800">
                    <summary className="cursor-pointer list-none">
                      <div className="font-medium">{p.nombre}</div>
                      {p.valor_estimado && <div className="text-xs text-marca-600">{dinero(p.valor_estimado, m)}/mes</div>}
                      {p.proxima_accion && <div className={`text-xs ${p.proxima_fecha && p.proxima_fecha < h ? 'text-red-600' : 'text-zinc-500'}`}>→ {p.proxima_accion}{p.proxima_fecha ? ` · ${fecha(p.proxima_fecha)}` : ''}</div>}
                    </summary>
                    <div className="mt-2 space-y-2 border-t pt-2 dark:border-zinc-700">
                      <div className="text-xs text-zinc-500">{p.contacto} {p.telefono} {p.email}</div>
                      <FormAccion accion={moverEtapa} boton="Mover" botonClase="btn-secundario btn-chico" className="flex gap-1">
                        <input type="hidden" name="id" value={p.id} />
                        <select name="etapa" defaultValue={p.etapa} className="input text-xs">{ETAPAS.map(([ek, el]) => <option key={ek} value={ek}>{el}</option>)}</select>
                      </FormAccion>
                      <FormAccion accion={guardarProspecto} boton="Guardar" botonClase="btn-secundario btn-chico" className="space-y-1">
                        <input type="hidden" name="id" value={p.id} /><input type="hidden" name="nombre" value={p.nombre} /><input type="hidden" name="etapa" value={p.etapa} />
                        <input type="hidden" name="contacto" value={p.contacto ?? ''} /><input type="hidden" name="email" value={p.email ?? ''} /><input type="hidden" name="telefono" value={p.telefono ?? ''} /><input type="hidden" name="rubro" value={p.rubro ?? ''} />
                        <input name="proxima_accion" defaultValue={p.proxima_accion ?? ''} placeholder="Próxima acción" className="input text-xs" />
                        <input name="proxima_fecha" type="date" defaultValue={p.proxima_fecha ?? ''} className="input text-xs" />
                        <input name="valor_estimado" type="number" defaultValue={p.valor_estimado ?? ''} placeholder="Valor mensual" className="input text-xs" />
                        <textarea name="notas" defaultValue={p.notas ?? ''} rows={2} className="input text-xs" />
                      </FormAccion>
                    </div>
                  </details>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <div className="card max-w-2xl"><h2 className="mb-3">Nuevo prospecto</h2>
        <FormAccion accion={guardarProspecto} className="grid grid-cols-2 gap-3" boton="Crear" resetear>
          <div className="col-span-2"><label>Empresa / nombre</label><input name="nombre" required className="input" /></div>
          <div><label>Contacto</label><input name="contacto" className="input" /></div><div><label>Rubro</label><input name="rubro" className="input" /></div>
          <div><label>Email</label><input name="email" type="email" className="input" /></div><div><label>Teléfono</label><input name="telefono" className="input" /></div>
          <div><label>Valor mensual estimado</label><input name="valor_estimado" type="number" className="input" /></div>
          <div><label>Etapa</label><select name="etapa" className="input">{ETAPAS.slice(0, 5).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          <div><label>Próxima acción</label><input name="proxima_accion" className="input" /></div><div><label>Fecha</label><input name="proxima_fecha" type="date" className="input" /></div>
        </FormAccion>
      </div>
    </div>
  );
}
