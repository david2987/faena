import { AlarmClock, AlertTriangle, CalendarClock, FileText, MapPin, PenLine, Truck, User, X } from 'lucide-react';
import Link from 'next/link';
import { EnVivo } from '@/components/EnVivo';
import { ExportarExcel } from '@/components/ExportarExcel';
import { Firma } from '@/components/Firma';
import { FormAccion } from '@/components/FormAccion';
import { Badge, Encabezado, Estado, Pestanas, Vacio } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { q } from '@/lib/consultas';
import { estadoReparto, ETIQUETA_PEDIDO, evaluarConsumo, PLAZOS_ENTREGA, proximoPaso, textoEntrega } from '@/lib/domain/pedidos';
import { fechaLocal, sumarDias } from '@/lib/domain/tz';
import { dinero, fecha, fechaHora, numero } from '@/lib/formato';
import { urlsFirmadas } from '@/lib/storage';
import { createClient } from '@/lib/supabase/server';
import { aprobarPedido, despacharPedido, entregarPedido, rechazarPedido, revisarObservado } from './actions';

export const metadata = { title: 'Pedidos' };

const PESTANAS: { clave: string; label: string }[] = [
  { clave: 'pendiente', label: 'Pendientes' },
  { clave: 'observados', label: 'Observados' },
  { clave: 'urgentes', label: 'Urgentes de reparto' },
  { clave: 'aprobado', label: 'En proceso' },
  { clave: 'en_camino', label: 'En camino' },
  { clave: 'parcial', label: 'Parciales' },
  { clave: 'entregado', label: 'Entregados' },
  { clave: 'rechazado', label: 'Rechazados' },
  { clave: 'todos', label: 'Todos' },
];

/* eslint-disable @typescript-eslint/no-explicit-any */
type Item = { id: string; cantidad: number; cantidad_aprobada: number | null; cantidad_entregada: number; material_id: string; agregado: boolean; materiales: { codigo: string; nombre: string; unidad: string; costo_unitario: number } | null };

export default async function Pedidos({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const perfil = await requirePermiso('pedidos.ver', 'pedidos.aprobar', 'pedidos.entregar');
  const sp = await searchParams;
  const sitioF = q(sp, 'sitio');
  const empleadoF = q(sp, 'empleado');
  const estado = q(sp, 'estado') ?? (sitioF || empleadoF ? 'todos' : 'pendiente');
  const sel = q(sp, 'id');
  const tz = perfil.empresa.zona_horaria;
  const aprueba = perfil.permisos.has('pedidos.aprobar');
  const entrega = perfil.permisos.has('pedidos.entregar');
  const supabase = await createClient();

  let c = supabase.from('pedidos')
    .select('*, sitios(nombre, direccion), pedido_items(id, cantidad, cantidad_aprobada, cantidad_entregada, material_id, agregado, materiales(codigo, nombre, unidad, costo_unitario))')
    .order('created_at', { ascending: false }).limit(200);
  if (estado === 'observados') c = c.eq('observado', true).is('observado_revisado_en', null).not('estado', 'in', '(rechazado,cancelado)');
  else if (estado === 'urgentes') c = c.in('estado', ['aprobado', 'parcial', 'en_camino']).lte('limite_entrega', new Date().toISOString());
  else if (estado !== 'todos') c = c.eq('estado', estado);
  if (sitioF) c = c.eq('sitio_id', sitioF);
  if (empleadoF) c = c.eq('empleado_id', empleadoF);

  const [{ data: pedidos }, { data: depositos }, { data: existencias }, { data: entregas }, { data: analisis }, { data: materiales }, conteos] = await Promise.all([
    c,
    supabase.from('depositos').select('id, nombre').eq('activo', true),
    supabase.from('stock_existencias').select('material_id, cantidad'),
    sel ? supabase.from('entregas').select('id, numero, created_at, estado, recibe_nombre, recibido_en, recepcion_conforme, recepcion_observaciones, firma_recepcion_path, firma_path, entregado_por, entrega_items(id, cantidad, cantidad_recibida, materiales(nombre, unidad))').eq('pedido_id', sel).order('created_at') : Promise.resolve({ data: [] as any[] }),
    sel ? supabase.rpc('analisis_consumo_pedido', { p_pedido: sel }) : Promise.resolve({ data: [] as any[] }),
    sel && aprueba ? supabase.from('materiales').select('id, codigo, nombre, unidad').eq('activo', true).order('nombre') : Promise.resolve({ data: [] as any[] }),
    Promise.all([
      supabase.from('pedidos').select('id', { count: 'exact', head: true }).eq('estado', 'pendiente'),
      supabase.from('pedidos').select('id', { count: 'exact', head: true }).eq('observado', true).is('observado_revisado_en', null).not('estado', 'in', '(rechazado,cancelado)'),
      supabase.from('pedidos').select('id', { count: 'exact', head: true }).in('estado', ['aprobado', 'parcial']),
      supabase.from('pedidos').select('id', { count: 'exact', head: true }).eq('estado', 'en_camino'),
      supabase.from('pedidos').select('id', { count: 'exact', head: true }).in('estado', ['aprobado', 'parcial', 'en_camino']).lte('limite_entrega', new Date().toISOString()),
    ]),
  ]);
  const [nPend, nObs, nEntregar, nCamino, nUrg] = conteos.map((x) => x.count ?? 0);
  const cuenta: Record<string, number> = { pendiente: nPend, observados: nObs, aprobado: nEntregar, en_camino: nCamino, urgentes: nUrg };
  const hoyLocal = fechaLocal(new Date(), tz);
  const stock = new Map<string, number>();
  for (const x of existencias ?? []) stock.set(x.material_id, (stock.get(x.material_id) ?? 0) + Number(x.cantidad));
  const consumo = new Map<string, any>((analisis ?? []).map((a: any) => [a.material_id, a]));
  const firmas = await urlsFirmadas((entregas ?? []).map((e: any) => e.firma_recepcion_path ?? e.firma_path));
  const filtros = new URLSearchParams({ ...(sitioF ? { sitio: sitioF } : {}), ...(empleadoF ? { empleado: empleadoF } : {}) });
  const url = (extra: Record<string, string>) => `/panel/pedidos?${new URLSearchParams({ ...Object.fromEntries(filtros), ...extra })}`;
  const primero = (pedidos ?? [])[0];

  return (
    <div>
      <Encabezado titulo="Pedidos de materiales" descripcion="El personal pide desde el QR del sitio, la oficina aprueba, el repartidor entrega y el sitio firma la recepción.">
        <EnVivo tablas={['pedidos', 'entregas']} />
        <ExportarExcel nombre={`pedidos_${estado}`} filas={(pedidos ?? []).flatMap((p: any) => (p.pedido_items ?? []).map((i: Item) => ({
          numero: p.numero, fecha: fecha(p.created_at, tz), sitio: p.sitios?.nombre, solicitante: p.solicitante_nombre, prioridad: p.prioridad,
          estado: p.estado, observado: p.observado ? 'Sí' : '', entrega_estimada: p.entrega_estimada ?? '', recibido: p.recibido_en ? fecha(p.recibido_en, tz) : '',
          codigo: i.materiales?.codigo, material: i.materiales?.nombre, pedido: Number(i.cantidad), aprobado: i.cantidad_aprobada, entregado: Number(i.cantidad_entregada),
          valor: Math.round(Number(i.cantidad_entregada) * Number(i.materiales?.costo_unitario ?? 0)),
        })))} columnas={[{ clave: 'numero', titulo: 'N°' }, { clave: 'fecha', titulo: 'Fecha' }, { clave: 'sitio', titulo: 'Sitio', ancho: 24 },
          { clave: 'solicitante', titulo: 'Pidió', ancho: 22 }, { clave: 'prioridad', titulo: 'Prioridad' }, { clave: 'estado', titulo: 'Estado' },
          { clave: 'observado', titulo: 'Observado' }, { clave: 'entrega_estimada', titulo: 'Entrega estimada' }, { clave: 'recibido', titulo: 'Recibido' },
          { clave: 'codigo', titulo: 'Código' }, { clave: 'material', titulo: 'Material', ancho: 28 }, { clave: 'pedido', titulo: 'Pedido' },
          { clave: 'aprobado', titulo: 'Aprobado' }, { clave: 'entregado', titulo: 'Entregado' }, { clave: 'valor', titulo: 'Valorizado' }]} />
      </Encabezado>

      <Pestanas activa={estado} items={PESTANAS.map((t) => ({ clave: t.clave, label: cuenta[t.clave] ? `${t.label} (${cuenta[t.clave]})` : t.label, href: url({ estado: t.clave }) }))} />

      {(sitioF || empleadoF) && (
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
          <span className="muted">Filtrando:</span>
          {sitioF && <Link href={`/panel/pedidos?${new URLSearchParams({ estado, ...(empleadoF ? { empleado: empleadoF } : {}) })}`} className="badge bg-zinc-100 dark:bg-white/10"><MapPin className="size-3" />{primero?.sitios?.nombre ?? 'Sitio'}<X className="size-3" /></Link>}
          {empleadoF && <Link href={`/panel/pedidos?${new URLSearchParams({ estado, ...(sitioF ? { sitio: sitioF } : {}) })}`} className="badge bg-zinc-100 dark:bg-white/10"><User className="size-3" />{primero?.solicitante_nombre ?? 'Persona'}<X className="size-3" /></Link>}
        </div>
      )}

      {(pedidos ?? []).length === 0 ? <Vacio>No hay pedidos en este estado.</Vacio> : (
        <div className="space-y-3">
          {pedidos!.map((p: any) => {
            const abierto = sel === p.id;
            const items = (p.pedido_items ?? []) as Item[];
            const rep = estadoReparto(p.estado, p.limite_entrega);
            const valor = items.reduce((a, i) => a + Number(i.cantidad_aprobada ?? i.cantidad) * Number(i.materiales?.costo_unitario ?? 0), 0);
            return (
              <div key={p.id} className={`card ${abierto ? 'border-marca-500' : ''}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={abierto ? url({ estado }) : url({ estado, id: p.id })} className="min-w-0 flex-1">
                    <div className="font-medium">#{p.numero} · {p.sitios?.nombre}</div>
                    <div className="muted">
                      {fechaHora(p.created_at, tz)} · {p.solicitante_nombre ?? 'Sin nombre'} · {items.length} ítems{valor > 0 ? ` · ${dinero(valor, perfil.empresa.moneda)}` : ''}
                      {p.entrega_estimada && ['aprobado', 'parcial', 'en_camino'].includes(p.estado) ? ` · entrega ${textoEntrega(p.entrega_estimada, p.plazo_horas)}` : ''}
                      {p.recibido_en ? ` · recibido ${fechaHora(p.recibido_en, tz)}` : ''}
                    </div>
                  </Link>
                  <div className="flex flex-wrap gap-2">
                    {rep && (rep.vencido || rep.porVencer) && <Badge tono={rep.vencido ? 'rojo' : 'ambar'}><AlarmClock className="size-3" />{rep.vencido ? 'Urgente de reparto' : rep.texto}</Badge>}
                    {p.observado && !p.observado_revisado_en && <Badge tono="ambar"><AlertTriangle className="size-3" />Observado</Badge>}
                    {p.observado && p.observado_revisado_en && <Badge tono="gris">Observado · revisado</Badge>}
                    {p.modificado && <Badge tono="azul">Modificado</Badge>}
                    <Badge tono={p.prioridad === 'urgente' || p.prioridad === 'alta' ? 'rojo' : 'gris'}>{p.prioridad}</Badge>
                    <Estado valor={p.estado} etiquetas={ETIQUETA_PEDIDO} />
                  </div>
                </div>
                {abierto && (
                  <div className="mt-4 space-y-5 border-t border-zinc-100 pt-4 dark:border-zinc-800">
                    <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
                      <span className="muted">{proximoPaso(p.estado, p.observado && !p.observado_revisado_en)}</span>
                      {rep && <span className={rep.vencido ? 'font-medium text-red-600' : rep.porVencer ? 'text-amber-700 dark:text-amber-300' : 'muted'}>{rep.texto} (máximo {fecha(p.limite_entrega, tz)})</span>}
                      {p.empleado_id && <Link className="enlace" href={`/panel/pedidos?empleado=${p.empleado_id}`}>Pedidos de {p.solicitante_nombre ?? 'esta persona'}</Link>}
                      <Link className="enlace" href={`/panel/pedidos?sitio=${p.sitio_id}`}>Pedidos de {p.sitios?.nombre}</Link>
                      {p.fecha_necesaria && <span>Lo necesita para el {fecha(p.fecha_necesaria)}</span>}
                    </div>
                    {p.observaciones && <p className="text-sm">“{p.observaciones}”</p>}
                    {p.motivo_rechazo && <p className="text-sm text-red-600">Rechazado: {p.motivo_rechazo}</p>}

                    {p.observado && (
                      <div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-inset ring-amber-600/20 dark:bg-amber-400/10 dark:text-amber-100">
                        <div className="flex items-center gap-2 font-medium"><AlertTriangle className="size-4" />Se está pidiendo más que en los últimos 3 meses</div>
                        <p className="mt-1">{p.observado_motivo}</p>
                        {p.observado_revisado_en ? (
                          <p className="mt-2"><strong>Revisado {fechaHora(p.observado_revisado_en, tz)}:</strong> {p.observado_nota}</p>
                        ) : aprueba && p.estado !== 'pendiente' && (
                          <FormAccion accion={revisarObservado} boton="Registrar motivo" botonClase="btn-secundario btn-chico" className="mt-3 flex flex-wrap items-end gap-2">
                            <input type="hidden" name="id" value={p.id} />
                            <div className="min-w-64 flex-1"><label>¿Por qué se está dejando más?</label><input name="nota" required className="input" placeholder="Ej.: se sumó un piso al servicio" /></div>
                          </FormAccion>
                        )}
                      </div>
                    )}

                    {p.estado === 'pendiente' && aprueba ? (
                      <div className="grid gap-5 lg:grid-cols-3">
                        <FormAccion accion={aprobarPedido} className="space-y-4 lg:col-span-2" boton="Aprobar y avisar al repartidor">
                          <input type="hidden" name="id" value={p.id} />
                          <div className="tabla-wrap"><table><thead><tr><th>Material</th><th>Pidió</th><th>Stock</th><th title="Entregado este mes / promedio mensual de los 3 meses anteriores">Este mes / prom. 3 meses</th><th>Aprobar</th></tr></thead><tbody>
                            {items.map((i) => {
                              const a = consumo.get(i.material_id);
                              const ev = a ? evaluarConsumo({ mesActual: Number(a.mes_actual), pedido: Number(i.cantidad), promedio3m: Number(a.promedio_3m), toleranciaPct: Number(a.tolerancia_pct) }) : null;
                              return (
                                <tr key={i.id}><td>{i.materiales?.nombre}</td><td>{numero(i.cantidad, 2)} {i.materiales?.unidad}</td>
                                  <td className={(stock.get(i.material_id) ?? 0) < i.cantidad ? 'text-red-600' : ''}>{numero(stock.get(i.material_id) ?? 0, 2)}</td>
                                  <td className={ev?.excede ? 'font-medium text-amber-700 dark:text-amber-300' : 'muted'}>{a ? `${numero(Number(a.mes_actual), 2)} / ${numero(Number(a.promedio_3m), 2)}` : '—'}{ev?.variacionPct != null && ev.excede ? ` (+${ev.variacionPct}%)` : ''}</td>
                                  <td><input type="number" step="any" min={0} name={`aprob_${i.id}`} defaultValue={i.cantidad} className="input w-28" /></td></tr>
                              );
                            })}
                          </tbody></table></div>
                          <details className="rounded-xl bg-zinc-50 p-3 dark:bg-white/5">
                            <summary className="cursor-pointer text-sm font-medium">Agregar materiales que no pidió</summary>
                            <div className="mt-3 space-y-2">
                              {[0, 1, 2].map((n) => (
                                <div key={n} className="flex gap-2">
                                  <select name={`nuevo_mat_${n}`} className="input flex-1" defaultValue=""><option value="">—</option>{(materiales ?? []).map((m: any) => <option key={m.id} value={m.id}>{m.nombre} ({m.unidad})</option>)}</select>
                                  <input type="number" step="any" min={0} name={`nuevo_cant_${n}`} placeholder="Cant." className="input w-28" />
                                </div>
                              ))}
                            </div>
                          </details>
                          <fieldset>
                            <legend className="mb-1.5 flex items-center gap-1.5 text-sm font-medium"><CalendarClock className="size-4" />Entrega estimada</legend>
                            <div className="flex flex-wrap gap-2">
                              {[...PLAZOS_ENTREGA.map((x) => ({ v: String(x.horas), l: x.etiqueta })), { v: 'fecha', l: 'Elegir fecha' }, { v: '', l: 'Sin fecha' }].map((o) => (
                                <label key={o.v} className="m-0 cursor-pointer">
                                  <input type="radio" name="plazo" value={o.v} defaultChecked={o.v === '48'} className="peer sr-only" />
                                  <span className="block rounded-lg px-3 py-1.5 text-sm ring-1 ring-inset ring-zinc-200 peer-checked:bg-marca-50 peer-checked:text-marca-700 peer-checked:ring-marca-500 dark:ring-white/10 dark:peer-checked:bg-marca-400/10 dark:peer-checked:text-marca-300">{o.l}</span>
                                </label>
                              ))}
                              <input type="date" name="entrega_fecha" min={hoyLocal} max={sumarDias(hoyLocal, perfil.empresa.config.pedidos_dias_reparto ?? 7)} className="input w-44" aria-label="Fecha de entrega" />
                            </div>
                          </fieldset>
                          {p.observado && <div><label>Motivo para aprobarlo igual (si corresponde)</label><input name="nota" className="input" placeholder="Ej.: limpieza de fin de obra este mes" /></div>}
                        </FormAccion>
                        <FormAccion accion={rechazarPedido} boton="Rechazar" botonClase="btn-peligro">
                          <input type="hidden" name="id" value={p.id} />
                          <div><label>Motivo del rechazo</label><textarea name="motivo" required className="input" rows={3} /></div>
                          <p className="muted text-xs">Se le avisa a quien lo pidió.</p>
                        </FormAccion>
                      </div>
                    ) : (p.estado === 'aprobado' || p.estado === 'parcial') && entrega ? (
                      <div className="grid gap-5 lg:grid-cols-2">
                        <FormAccion accion={despacharPedido} className="space-y-3" boton="Sale en camino">
                          <h3 className="flex items-center gap-2 text-base"><Truck className="size-4" />Despachar con el repartidor</h3>
                          <input type="hidden" name="id" value={p.id} />
                          <TablaDespacho items={items} depositos={depositos ?? []} />
                          <p className="muted text-xs">Se descuenta del depósito y el sitio firma la recepción cuando llega. Plazo máximo: {perfil.empresa.config.pedidos_dias_reparto ?? 7} días desde que se aprobó.</p>
                        </FormAccion>
                        <details className="rounded-xl bg-zinc-50 p-4 dark:bg-white/5">
                          <summary className="cursor-pointer text-sm font-medium">Entrega en mano (retira en el depósito)</summary>
                          <FormAccion accion={entregarPedido} className="mt-3 space-y-3" boton="Registrar entrega y remito">
                            <input type="hidden" name="id" value={p.id} />
                            <TablaDespacho items={items} depositos={depositos ?? []} />
                            <div><label>Recibe (nombre y apellido)</label><input name="recibe_nombre" required className="input" /></div>
                            <div><label>Firma de quien recibe</label><Firma /></div>
                          </FormAccion>
                        </details>
                      </div>
                    ) : (
                      <div className="tabla-wrap"><table><thead><tr><th>Material</th><th>Pidió</th><th>Aprobado</th><th>Despachado</th><th>Valorizado</th></tr></thead><tbody>
                        {items.map((i) => <tr key={i.id}><td>{i.materiales?.nombre}{i.agregado && <span className="muted text-xs"> · agregado por la oficina</span>}</td><td>{numero(i.cantidad, 2)}</td><td>{i.cantidad_aprobada == null ? '—' : numero(i.cantidad_aprobada, 2)}</td><td>{numero(i.cantidad_entregada, 2)}</td><td>{dinero(Number(i.cantidad_entregada) * Number(i.materiales?.costo_unitario ?? 0), perfil.empresa.moneda)}</td></tr>)}
                      </tbody></table></div>
                    )}

                    {(entregas ?? []).length > 0 && (
                      <div className="space-y-2">
                        <h3 className="flex items-center gap-2 text-base"><FileText className="size-4" />Remitos</h3>
                        {(entregas as any[]).map((en) => {
                          const firma = firmas[en.firma_recepcion_path ?? en.firma_path];
                          return (
                            <div key={en.id} className="rounded-xl bg-zinc-50 p-3 text-sm dark:bg-white/5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <Link className="enlace font-medium" href={`/panel/pedidos/remito/${en.id}`}>Remito #{en.numero}</Link>
                                <span className="muted">Salió {fechaHora(en.created_at, tz)}</span>
                                {en.estado === 'en_camino' ? <Estado valor="en_camino" /> : <Badge tono={en.recepcion_conforme === false ? 'ambar' : 'verde'} punto>{en.recepcion_conforme === false ? 'Recibido con diferencias' : 'Recibido conforme'}</Badge>}
                              </div>
                              <ul className="mt-2 grid gap-0.5 sm:grid-cols-2">
                                {(en.entrega_items ?? []).map((ei: any) => (
                                  <li key={ei.id} className={ei.cantidad_recibida != null && Number(ei.cantidad_recibida) < Number(ei.cantidad) ? 'text-amber-700 dark:text-amber-300' : ''}>
                                    {ei.materiales?.nombre}: {numero(ei.cantidad, 2)}{ei.cantidad_recibida != null && Number(ei.cantidad_recibida) !== Number(ei.cantidad) ? ` · recibió ${numero(ei.cantidad_recibida, 2)}` : ''}
                                  </li>
                                ))}
                              </ul>
                              {en.recibido_en && (
                                <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
                                  <div><PenLine className="mr-1 inline size-3.5" />Firmó {en.recibe_nombre} el {fechaHora(en.recibido_en, tz)}{en.recepcion_observaciones && <div className="muted">“{en.recepcion_observaciones}”</div>}</div>
                                  {firma && <img src={firma} alt="Firma de recepción" className="h-14 rounded bg-white" />}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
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

function TablaDespacho({ items, depositos }: { items: Item[]; depositos: { id: string; nombre: string }[] }) {
  return (
    <>
      <div><label>Depósito</label><select name="deposito_id" className="input">{depositos.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}</select></div>
      <div className="tabla-wrap"><table><thead><tr><th>Material</th><th>Aprobado</th><th>Ya salió</th><th>Sale ahora</th></tr></thead><tbody>
        {items.filter((i) => Number(i.cantidad_aprobada ?? i.cantidad) > 0).map((i) => {
          const pend = Number(i.cantidad_aprobada ?? i.cantidad) - Number(i.cantidad_entregada);
          return (<tr key={i.id}><td>{i.materiales?.nombre}</td><td>{numero(i.cantidad_aprobada ?? i.cantidad, 2)}</td><td>{numero(i.cantidad_entregada, 2)}</td>
            <td><input type="number" step="any" min={0} max={pend} name={`entr_${i.id}`} defaultValue={pend > 0 ? pend : 0} className="input w-28" /></td></tr>);
        })}
      </tbody></table></div>
    </>
  );
}
