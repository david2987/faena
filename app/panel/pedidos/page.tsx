import Link from 'next/link';
import { EnVivo } from '@/components/EnVivo';
import { ExportarExcel } from '@/components/ExportarExcel';
import { Firma } from '@/components/Firma';
import { FormAccion } from '@/components/FormAccion';
import { Badge, Encabezado, Estado, Pestanas, Vacio } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { nombreEmpleado, q } from '@/lib/consultas';
import { fecha, fechaHora, numero } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';
import { aprobarPedido, entregarPedido, rechazarPedido } from './actions';

export const metadata = { title: 'Pedidos' };
const ESTADOS = ['pendiente', 'aprobado', 'parcial', 'entregado', 'rechazado', 'cancelado'];

export default async function Pedidos({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const perfil = await requirePermiso('pedidos.ver', 'pedidos.aprobar', 'pedidos.entregar');
  const sp = await searchParams;
  const estado = q(sp, 'estado') ?? 'pendiente';
  const sel = q(sp, 'id');
  const tz = perfil.empresa.zona_horaria;
  const supabase = await createClient();
  let c = supabase.from('pedidos').select('*, sitios(nombre), empleados(nombre, apellido), pedido_items(id, cantidad, cantidad_aprobada, cantidad_entregada, material_id, materiales(codigo, nombre, unidad))').order('created_at', { ascending: false }).limit(200);
  if (estado !== 'todos') c = c.eq('estado', estado);
  const [{ data: pedidos }, { data: depositos }, { data: existencias }, { data: entregas }] = await Promise.all([
    c,
    supabase.from('depositos').select('id, nombre').eq('activo', true),
    supabase.from('stock_existencias').select('material_id, cantidad'),
    sel ? supabase.from('entregas').select('id, numero, created_at, recibe_nombre').eq('pedido_id', sel) : Promise.resolve({ data: [] }),
  ]);
  const stock = new Map<string, number>();
  for (const x of existencias ?? []) stock.set(x.material_id, (stock.get(x.material_id) ?? 0) + Number(x.cantidad));

  return (
    <div>
      <Encabezado titulo="Pedidos de materiales" descripcion="El campo pide, la oficina aprueba, el depósito entrega con firma.">
        <EnVivo tablas={['pedidos']} />
        <ExportarExcel nombre={`pedidos_${estado}`} filas={(pedidos ?? []).flatMap((p) => (p.pedido_items ?? []).map((i: { cantidad: number; cantidad_aprobada: number | null; cantidad_entregada: number; materiales: { codigo: string; nombre: string } }) => ({
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          numero: p.numero, fecha: fecha(p.created_at, tz), sitio: (p.sitios as any)?.nombre, prioridad: p.prioridad, estado: p.estado,
          codigo: i.materiales?.codigo, material: i.materiales?.nombre, pedido: Number(i.cantidad), aprobado: i.cantidad_aprobada, entregado: Number(i.cantidad_entregada),
        })))} columnas={[{ clave: 'numero', titulo: 'N°' }, { clave: 'fecha', titulo: 'Fecha' }, { clave: 'sitio', titulo: 'Sitio', ancho: 24 }, { clave: 'prioridad', titulo: 'Prioridad' },
          { clave: 'estado', titulo: 'Estado' }, { clave: 'codigo', titulo: 'Código' }, { clave: 'material', titulo: 'Material', ancho: 28 }, { clave: 'pedido', titulo: 'Pedido' },
          { clave: 'aprobado', titulo: 'Aprobado' }, { clave: 'entregado', titulo: 'Entregado' }]} />
      </Encabezado>
      <Pestanas activa={estado} items={[...ESTADOS, 'todos'].map((e) => ({ clave: e, label: e === 'todos' ? 'Todos' : e[0].toUpperCase() + e.slice(1), href: `/panel/pedidos?estado=${e}` }))} />

      {(pedidos ?? []).length === 0 ? <Vacio>No hay pedidos en este estado.</Vacio> : (
        <div className="space-y-3">
          {pedidos!.map((p) => {
            const abierto = sel === p.id;
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const items = (p.pedido_items ?? []) as any[];
            return (
              <div key={p.id} className={`card ${abierto ? 'border-marca-500' : ''}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={abierto ? `/panel/pedidos?estado=${estado}` : `/panel/pedidos?estado=${estado}&id=${p.id}`} className="flex-1">
                    {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                    <div className="font-medium">#{p.numero} · {(p.sitios as any)?.nombre}</div>
                    {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                    <div className="muted">{fechaHora(p.created_at, tz)} · {nombreEmpleado(p.empleados as any)} · {items.length} ítems{p.fecha_necesaria ? ` · para el ${fecha(p.fecha_necesaria)}` : ''}</div>
                  </Link>
                  <div className="flex gap-2"><Badge tono={p.prioridad === 'urgente' || p.prioridad === 'alta' ? 'rojo' : 'gris'}>{p.prioridad}</Badge><Estado valor={p.estado} /></div>
                </div>
                {abierto && (
                  <div className="mt-4 space-y-4 border-t border-zinc-100 pt-4 dark:border-zinc-800">
                    {p.observaciones && <p className="text-sm">“{p.observaciones}”</p>}
                    {p.motivo_rechazo && <p className="text-sm text-red-600">Rechazado: {p.motivo_rechazo}</p>}
                    {p.estado === 'pendiente' && perfil.permisos.has('pedidos.aprobar') ? (
                      <div className="grid gap-4 lg:grid-cols-3">
                        <FormAccion accion={aprobarPedido} className="space-y-2 lg:col-span-2" boton="Aprobar">
                          <input type="hidden" name="id" value={p.id} />
                          <table><thead><tr><th>Material</th><th>Pedido</th><th>Stock disp.</th><th>Aprobar</th></tr></thead><tbody>
                            {items.map((i) => (
                              <tr key={i.id}><td>{i.materiales?.nombre}</td><td>{numero(i.cantidad, 2)} {i.materiales?.unidad}</td>
                                <td className={(stock.get(i.material_id) ?? 0) < i.cantidad ? 'text-red-600' : ''}>{numero(stock.get(i.material_id) ?? 0, 2)}</td>
                                <td><input type="number" step="any" min={0} name={`aprob_${i.id}`} defaultValue={i.cantidad} className="input w-28" /></td></tr>
                            ))}
                          </tbody></table>
                        </FormAccion>
                        <FormAccion accion={rechazarPedido} boton="Rechazar" botonClase="btn-peligro">
                          <input type="hidden" name="id" value={p.id} />
                          <div><label>Motivo del rechazo</label><textarea name="motivo" required className="input" rows={3} /></div>
                        </FormAccion>
                      </div>
                    ) : (p.estado === 'aprobado' || p.estado === 'parcial') && perfil.permisos.has('pedidos.entregar') ? (
                      <FormAccion accion={entregarPedido} className="grid gap-4 lg:grid-cols-2" boton="Registrar entrega y remito">
                        <input type="hidden" name="id" value={p.id} />
                        <div className="space-y-2">
                          <div><label>Depósito</label><select name="deposito_id" className="input">{(depositos ?? []).map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}</select></div>
                          <table><thead><tr><th>Material</th><th>Aprobado</th><th>Entregado</th><th>Entregar ahora</th></tr></thead><tbody>
                            {items.map((i) => {
                              const pend = Number(i.cantidad_aprobada ?? i.cantidad) - Number(i.cantidad_entregada);
                              return (<tr key={i.id}><td>{i.materiales?.nombre}</td><td>{numero(i.cantidad_aprobada ?? i.cantidad, 2)}</td><td>{numero(i.cantidad_entregada, 2)}</td>
                                <td><input type="number" step="any" min={0} max={pend} name={`entr_${i.id}`} defaultValue={pend > 0 ? pend : 0} className="input w-28" /></td></tr>);
                            })}
                          </tbody></table>
                        </div>
                        <div className="space-y-2">
                          <div><label>Recibe (nombre y apellido)</label><input name="recibe_nombre" required className="input" /></div>
                          <div><label>Firma de quien recibe</label><Firma /></div>
                        </div>
                      </FormAccion>
                    ) : (
                      <table><thead><tr><th>Material</th><th>Pedido</th><th>Aprobado</th><th>Entregado</th></tr></thead><tbody>
                        {items.map((i) => <tr key={i.id}><td>{i.materiales?.nombre}</td><td>{numero(i.cantidad, 2)}</td><td>{i.cantidad_aprobada == null ? '—' : numero(i.cantidad_aprobada, 2)}</td><td>{numero(i.cantidad_entregada, 2)}</td></tr>)}
                      </tbody></table>
                    )}
                    {(entregas ?? []).length > 0 && (
                      <div className="flex flex-wrap gap-2 text-sm">Remitos: {(entregas ?? []).map((en) => <Link key={en.id} className="text-marca-600 underline" href={`/panel/pedidos/remito/${en.id}`}>#{en.numero} ({en.recibe_nombre})</Link>)}</div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
