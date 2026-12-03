import Link from 'next/link';
import { FormAccion } from '@/components/FormAccion';
import { Encabezado, Estado, Pestanas, Vacio } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { q } from '@/lib/consultas';
import { fecha } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';
import { crearOrden, crearProveedor } from './actions';
import { ItemsOrden } from './ItemsOrden';

export const metadata = { title: 'Compras' };

export default async function Compras({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requirePermiso('compras.gestionar');
  const sp = await searchParams;
  const vista = q(sp, 'vista') ?? 'ordenes';
  const supabase = await createClient();
  const [{ data: ordenes }, { data: proveedores }, { data: depositos }, { data: materiales }] = await Promise.all([
    supabase.from('ordenes_compra').select('*, proveedores(nombre), depositos(nombre), orden_compra_items(cantidad, costo_unitario)').order('created_at', { ascending: false }).limit(200),
    supabase.from('proveedores').select('*').order('nombre'),
    supabase.from('depositos').select('id, nombre').eq('activo', true),
    supabase.from('materiales').select('id, nombre, costo_unitario').eq('activo', true).order('nombre'),
  ]);
  return (
    <div>
      <Encabezado titulo="Compras" descripcion="Proveedores, órdenes numeradas y recepción que ingresa al depósito." />
      <Pestanas activa={vista} items={[{ clave: 'ordenes', label: 'Órdenes de compra', href: '/panel/compras' }, { clave: 'proveedores', label: 'Proveedores', href: '/panel/compras?vista=proveedores' }]} />
      {vista === 'ordenes' ? (
        <>
          {(ordenes ?? []).length === 0 ? <Vacio>Sin órdenes de compra.</Vacio> : (
            <div className="tabla-wrap mb-6"><table>
              <thead><tr><th>N°</th><th>Fecha</th><th>Proveedor</th><th>Depósito</th><th>Ítems</th><th>Estado</th></tr></thead>
              <tbody>{ordenes!.map((o) => (
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                <tr key={o.id}><td><Link className="text-marca-600" href={`/panel/compras/${o.id}`}>OC {o.numero}</Link></td><td>{fecha(o.fecha)}</td><td>{(o.proveedores as any)?.nombre}</td><td>{(o.depositos as any)?.nombre}</td>
                  <td>{o.orden_compra_items?.length}</td><td><Estado valor={o.estado} /></td></tr>
              ))}</tbody>
            </table></div>
          )}
          <div className="card"><h2 className="mb-3">Nueva orden de compra</h2>
            {(proveedores ?? []).length === 0 ? <p className="muted">Primero cargá un proveedor.</p> : (
              <FormAccion accion={crearOrden} boton="Crear orden">
                <div className="grid gap-3 md:grid-cols-2">
                  <div><label>Proveedor</label><select name="proveedor_id" className="input">{proveedores!.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></div>
                  <div><label>Depósito de destino</label><select name="deposito_id" className="input">{(depositos ?? []).map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}</select></div>
                </div>
                <ItemsOrden materiales={(materiales ?? []).map((m) => ({ ...m, costo_unitario: Number(m.costo_unitario) }))} />
                <div><label>Observaciones</label><input name="observaciones" className="input" /></div>
              </FormAccion>
            )}
          </div>
        </>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="tabla-wrap lg:col-span-2"><table><thead><tr><th>Proveedor</th><th>CUIT</th><th>Contacto</th><th>Email</th><th>Teléfono</th></tr></thead>
            <tbody>{(proveedores ?? []).map((p) => <tr key={p.id}><td>{p.nombre}</td><td>{p.cuit}</td><td>{p.contacto}</td><td>{p.email}</td><td>{p.telefono}</td></tr>)}</tbody></table></div>
          <div className="card"><h2 className="mb-3">Nuevo proveedor</h2>
            <FormAccion accion={crearProveedor} boton="Crear" resetear>
              <div><label>Nombre</label><input name="nombre" required className="input" /></div>
              <div><label>CUIT</label><input name="cuit" className="input" /></div>
              <div><label>Contacto</label><input name="contacto" className="input" /></div>
              <div><label>Email</label><input name="email" type="email" className="input" /></div>
              <div><label>Teléfono</label><input name="telefono" className="input" /></div>
            </FormAccion>
          </div>
        </div>
      )}
    </div>
  );
}
