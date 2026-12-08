import { LogoEmpresa } from '@/components/Logo';
import { notFound } from 'next/navigation';
import { FormAccion } from '@/components/FormAccion';
import { Imprimir } from '@/components/Imprimir';
import { Estado } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { dinero, fecha, fechaHora, numero } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';
import { cambiarEstadoOrden, recibirOrden } from '../actions';

export default async function Orden({ params }: { params: Promise<{ id: string }> }) {
  const perfil = await requirePermiso('compras.gestionar');
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: o }, { data: recepciones }] = await Promise.all([
    supabase.from('ordenes_compra').select('*, proveedores(*), depositos(nombre), orden_compra_items(*, materiales(codigo, nombre, unidad))').eq('id', id).maybeSingle(),
    supabase.from('recepciones').select('*').eq('orden_id', id).order('created_at'),
  ]);
  if (!o) notFound();
  const m = perfil.empresa.moneda;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const items = (o.orden_compra_items ?? []) as any[];
  const total = items.reduce((a, i) => a + Number(i.cantidad) * Number(i.costo_unitario), 0);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const prov = o.proveedores as any;
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="no-print flex flex-wrap justify-end gap-2">
        {o.estado === 'borrador' && <FormAccion accion={cambiarEstadoOrden} boton="Emitir orden" className=""><input type="hidden" name="id" value={id} /><input type="hidden" name="estado" value="emitida" /></FormAccion>}
        {['borrador', 'emitida'].includes(o.estado) && <FormAccion accion={cambiarEstadoOrden} boton="Anular" botonClase="btn-peligro" className="" confirmar="¿Anular la orden?"><input type="hidden" name="id" value={id} /><input type="hidden" name="estado" value="anulada" /></FormAccion>}
        <Imprimir />
      </div>
      <div className="card space-y-6 p-8">
        <div className="flex justify-between border-b pb-4">
          <div><LogoEmpresa path={perfil.empresa.logo_path} nombre={perfil.empresa.nombre} className="mb-2 h-12 max-w-48" /><div className="text-xl font-bold">{perfil.empresa.nombre}</div><div className="muted">Orden de compra</div></div>
          <div className="text-right"><div className="text-2xl font-semibold">OC N° {String(o.numero).padStart(6, '0')}</div><div className="muted">{fecha(o.fecha)}</div><Estado valor={o.estado} /></div>
        </div>
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div><div className="muted">Proveedor</div><div className="font-medium">{prov?.nombre}</div><div>{prov?.cuit && `CUIT ${prov.cuit}`}</div><div>{prov?.email} {prov?.telefono}</div></div>
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
          <div><div className="muted">Entregar en</div>{(o.depositos as any)?.nombre}{o.observaciones && <div className="muted mt-2">{o.observaciones}</div>}</div>
        </div>
        <table><thead><tr><th>Código</th><th>Material</th><th className="text-right">Cantidad</th><th className="text-right">Recibido</th><th className="text-right">Costo unit.</th><th className="text-right">Subtotal</th></tr></thead><tbody>
          {items.map((i) => <tr key={i.id}><td>{i.materiales?.codigo}</td><td>{i.materiales?.nombre}</td><td className="text-right">{numero(i.cantidad, 2)} {i.materiales?.unidad}</td>
            <td className="text-right">{numero(i.cantidad_recibida, 2)}</td><td className="text-right">{dinero(i.costo_unitario, m)}</td><td className="text-right">{dinero(Number(i.cantidad) * Number(i.costo_unitario), m)}</td></tr>)}
          <tr><td colSpan={5} className="text-right font-medium">Total</td><td className="text-right font-semibold">{dinero(total, m)}</td></tr>
        </tbody></table>
      </div>

      {['emitida', 'parcial'].includes(o.estado) && (
        <div className="card no-print"><h2 className="mb-3">Registrar recepción</h2>
          <FormAccion accion={recibirOrden} boton="Recibir e ingresar al depósito">
            <input type="hidden" name="id" value={id} />
            <table><thead><tr><th>Material</th><th>Pendiente</th><th>Recibir</th><th>Costo unit. real</th></tr></thead><tbody>
              {items.map((i) => { const pend = Number(i.cantidad) - Number(i.cantidad_recibida); return (
                <tr key={i.id}><td>{i.materiales?.nombre}</td><td>{numero(pend, 2)}</td>
                  <td><input name={`rec_${i.id}`} type="number" step="any" min={0} defaultValue={pend > 0 ? pend : 0} className="input w-28" /></td>
                  <td><input name={`costo_${i.id}`} type="number" step="0.01" defaultValue={i.costo_unitario} className="input w-32" /></td></tr>); })}
            </tbody></table>
            <div className="grid grid-cols-2 gap-3"><div><label>Factura N°</label><input name="factura" className="input" /></div><div><label>Fecha factura</label><input name="factura_fecha" type="date" className="input" /></div></div>
          </FormAccion>
        </div>
      )}
      {(recepciones ?? []).length > 0 && (
        <div className="card no-print"><h2 className="mb-2">Recepciones</h2>
          <ul className="text-sm">{recepciones!.map((r) => <li key={r.id}>{fechaHora(r.created_at, perfil.empresa.zona_horaria)} · Factura {r.factura_numero ?? '—'} · {(r.items as unknown[]).length} ítems</li>)}</ul>
        </div>
      )}
    </div>
  );
}
