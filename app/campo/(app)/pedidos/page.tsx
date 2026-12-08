import { AlarmClock, CalendarClock, Inbox, MapPin, PackageCheck, PackageOpen, QrCode, Truck } from 'lucide-react';
import { FormAccion } from '@/components/FormAccion';
import { Firma } from '@/components/Firma';
import { Badge, Estado, Vacio } from '@/components/ui';
import { aprobarPedido, confirmarRecepcion, despacharPedido, fijarPlazoReparto, rechazarPedido } from '@/app/panel/pedidos/actions';
import { requirePerfil } from '@/lib/auth';
import { estadoReparto, ETIQUETA_PEDIDO, PLAZOS_ENTREGA, proximoPaso, textoEntrega } from '@/lib/domain/pedidos';
import { fechaLocal, sumarDias } from '@/lib/domain/tz';
import { fecha, fechaHora, numero } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';
import { Carrito } from './Carrito';

export const metadata = { title: 'Pedidos' };

/* eslint-disable @typescript-eslint/no-explicit-any */
type PorRecibir = {
  entrega_id: string; remito: number; despachado_en: string; numero: number; sitio: string; solicitante: string | null;
  repartidor: string | null; items: { id: string; material: string; unidad: string; despachado: number; pedido: number }[];
};

export default async function PedidosCampo({ searchParams }: { searchParams: Promise<{ sitio?: string }> }) {
  const perfil = await requirePerfil('campo');
  const { sitio: sitioQr } = await searchParams;
  const supabase = await createClient();
  const aprueba = perfil.permisos.has('pedidos.aprobar');
  const reparte = perfil.permisos.has('pedidos.entregar');
  const pide = perfil.permisos.has('pedidos.crear');
  const tz = perfil.empresa.zona_horaria;
  const ahora = Date.now();
  const nada = Promise.resolve({ data: [] as any[] });
  const [{ data: materiales }, { data: hab }, { data: todos }, { data: mios }, { data: turno }, porAprobar, porRecibir, repartos, { data: depositos }] = await Promise.all([
    pide ? supabase.from('materiales').select('id, codigo, nombre, unidad, categoria').eq('activo', true).order('nombre') : nada,
    supabase.from('empleado_sitios').select('sitios(id, nombre)').eq('empleado_id', perfil.empleado_id ?? ''),
    supabase.from('sitios').select('id, nombre').eq('activo', true).order('nombre'),
    supabase.from('pedidos').select('id, numero, estado, created_at, motivo_rechazo, entrega_estimada, plazo_horas, limite_entrega, recibido_en, modificado, sitios(nombre), pedido_items(cantidad, cantidad_aprobada, cantidad_entregada, agregado, materiales(nombre))').eq('creado_por', perfil.id).order('created_at', { ascending: false }).limit(20),
    supabase.from('turnos').select('sitio_id').eq('empleado_id', perfil.empleado_id ?? '').lte('inicio', new Date(ahora + 2 * 3600000).toISOString()).gte('fin', new Date(ahora - 4 * 3600000).toISOString()).limit(1),
    aprueba ? supabase.from('pedidos').select('id, numero, prioridad, solicitante_nombre, observado, observado_motivo, sitios(nombre), pedido_items(id, cantidad, materiales(nombre, unidad))').eq('estado', 'pendiente').order('created_at') : nada,
    supabase.rpc('pedidos_por_recibir'),
    reparte ? supabase.from('pedidos').select('id, numero, estado, prioridad, created_at, solicitante_nombre, entrega_estimada, plazo_horas, limite_entrega, observaciones, sitios(nombre, direccion), pedido_items(id, cantidad, cantidad_aprobada, cantidad_entregada, materiales(nombre, unidad))').in('estado', ['pendiente', 'aprobado', 'parcial', 'en_camino']).order('entrega_estimada', { ascending: true, nullsFirst: false }).order('created_at').limit(60) : nada,
    reparte ? supabase.from('depositos').select('id, nombre').eq('activo', true) : nada,
  ]);
  const sitiosHab = (hab ?? []).map((h: any) => h.sitios).filter(Boolean) as { id: string; nombre: string }[];
  const opciones = sitiosHab.length ? sitiosHab : (todos ?? []);
  const qr = sitioQr ? (todos ?? []).find((s) => s.id === sitioQr) : undefined;
  if (qr && !opciones.some((s) => s.id === qr.id)) opciones.unshift(qr);
  const recibir = ((porRecibir.data ?? []) as PorRecibir[]);
  const reps = (repartos.data ?? []) as any[];
  const urgencia = (p: any) => estadoReparto(p.estado, p.limite_entrega)?.horasRestantes ?? 1e9;
  const paraEntregar = reps.filter((p) => p.estado === 'aprobado' || p.estado === 'parcial').sort((a, b) => urgencia(a) - urgencia(b));
  const enCamino = reps.filter((p) => p.estado === 'en_camino');
  const hoyLocal = fechaLocal(new Date(), tz);
  const enRevision = reps.filter((p) => p.estado === 'pendiente');

  return (
    <div className="space-y-5">
      {recibir.length > 0 && (
        <section className="space-y-2">
          <h2 className="flex items-center gap-2 text-base"><PackageOpen className="size-4 text-violet-500" />Llegó tu pedido: controlá y firmá</h2>
          {recibir.map((r) => (
            <FormAccion key={r.entrega_id} accion={confirmarRecepcion} boton="Recibí y firmo" botonClase="btn-primario w-full py-3" className="card space-y-3 ring-2 ring-violet-400/50">
              <input type="hidden" name="entrega_id" value={r.entrega_id} />
              <div>
                <div className="flex justify-between gap-2"><strong>#{r.numero} · {r.sitio}</strong><span className="muted text-xs">Remito #{r.remito}</span></div>
                <div className="muted text-xs">Salió {fechaHora(r.despachado_en, tz)}{r.repartidor ? ` con ${r.repartidor}` : ''} · pidió {r.solicitante ?? '—'}</div>
              </div>
              <p className="text-sm text-zinc-600 dark:text-zinc-300">Contá lo que te dejaron. Si falta algo, corregí la cantidad.</p>
              <ul className="divide-y divide-zinc-100 text-sm dark:divide-white/5">
                {r.items.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-2 py-2">
                    <span>{i.material}<span className="muted block text-xs">Pediste {numero(i.pedido, 2)} · salieron {numero(i.despachado, 2)} {i.unidad}</span></span>
                    <input type="number" name={`rec_${i.id}`} defaultValue={i.despachado} min={0} max={i.despachado} step="any" className="input w-20 text-center" aria-label={`Recibido de ${i.material}`} />
                  </li>
                ))}
              </ul>
              <div><label>Observaciones (obligatorio si falta algo)</label><input name="observaciones" className="input" placeholder="Ej.: vino un bidón menos" /></div>
              <div><label>Tu firma</label><Firma alto={140} /></div>
            </FormAccion>
          ))}
        </section>
      )}

      {reparte && (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-base"><Truck className="size-4 text-marca-600" />Para entregar</h2>
          {paraEntregar.length === 0 ? <Vacio icono={Truck}>No hay pedidos en proceso para entregar.</Vacio> : paraEntregar.map((p) => (
            <div key={p.id} className={`card space-y-3 ${estadoReparto(p.estado, p.limite_entrega)?.vencido ? 'ring-2 ring-red-500/70' : ''}`}>
              <div>
                <div className="flex justify-between gap-2"><strong>#{p.numero} · {p.sitios?.nombre}</strong><Estado valor={p.estado} etiquetas={ETIQUETA_PEDIDO} /></div>
                {p.sitios?.direccion && <div className="muted flex items-center gap-1 text-xs"><MapPin className="size-3" />{p.sitios.direccion}</div>}
                <div className="muted text-xs">Pidió {p.solicitante_nombre ?? '—'} · {fecha(p.created_at, tz)}</div>
                <PlazoReparto p={p} />
              </div>
            <FormAccion accion={fijarPlazoReparto} boton="Guardar" botonClase="btn-secundario" className="flex items-end gap-2 rounded-xl bg-zinc-50 p-2 dark:bg-white/5">
              <input type="hidden" name="id" value={p.id} />
              <div className="flex-1">
                <label className="flex items-center gap-1"><AlarmClock className="size-3.5" />¿Cuándo lo llevás?</label>
                <select name="plazo" defaultValue={p.plazo_horas ? String(p.plazo_horas) : ''} className="input">
                  <option value="">Elegir fecha →</option>
                  {PLAZOS_ENTREGA.filter((x) => { const r = estadoReparto(p.estado, p.limite_entrega); return !r || r.vencido || x.horas <= Math.max(24, r.horasRestantes + 24); }).map((x) => <option key={x.horas} value={x.horas}>En {x.etiqueta}</option>)}
                </select>
              </div>
              <input type="date" name="fecha" min={hoyLocal} max={p.limite_entrega ? fechaLocal(new Date(p.limite_entrega), tz) : sumarDias(hoyLocal, 7)} defaultValue={p.plazo_horas ? '' : p.entrega_estimada ?? ''} className="input w-36" aria-label="Fecha de entrega" />
            </FormAccion>
            <FormAccion accion={despacharPedido} boton="Salgo a entregar" botonClase="btn-primario w-full" className="space-y-3">
              <input type="hidden" name="id" value={p.id} />
              {p.observaciones && <p className="text-sm">“{p.observaciones}”</p>}
              <ul className="divide-y divide-zinc-100 text-sm dark:divide-white/5">
                {(p.pedido_items as any[]).filter((i) => Number(i.cantidad_aprobada ?? i.cantidad) > 0).map((i) => {
                  const pend = Number(i.cantidad_aprobada ?? i.cantidad) - Number(i.cantidad_entregada);
                  return (
                    <li key={i.id} className="flex items-center justify-between gap-2 py-2">
                      <span>{i.materiales?.nombre}<span className="muted block text-xs">Aprobado {numero(i.cantidad_aprobada ?? i.cantidad, 2)} {i.materiales?.unidad}{Number(i.cantidad_entregada) > 0 ? ` · ya salió ${numero(i.cantidad_entregada, 2)}` : ''}</span></span>
                      <input type="number" name={`entr_${i.id}`} defaultValue={pend > 0 ? pend : 0} min={0} max={pend} step="any" className="input w-20 text-center" aria-label={`Sale ${i.materiales?.nombre}`} />
                    </li>
                  );
                })}
              </ul>
              <div><label>Sale del depósito</label><select name="deposito_id" className="input">{(depositos ?? []).map((d: any) => <option key={d.id} value={d.id}>{d.nombre}</option>)}</select></div>
            </FormAccion>
            </div>
          ))}
          {enCamino.length > 0 && (
            <div className="card space-y-2 text-sm">
              <div className="font-medium">En camino · esperando la firma del sitio</div>
              {enCamino.map((p) => {
                const r = estadoReparto(p.estado, p.limite_entrega);
                return <div key={p.id} className="flex justify-between gap-2"><span>#{p.numero} · {p.sitios?.nombre}</span><span className={`text-xs ${r?.vencido ? 'font-medium text-red-600' : 'muted'}`}>{r?.vencido ? 'Urgente: vencido' : p.solicitante_nombre}</span></div>;
              })}
            </div>
          )}
          {enRevision.length > 0 && (
            <details className="card text-sm">
              <summary className="cursor-pointer font-medium">En revisión en la oficina ({enRevision.length})</summary>
              <ul className="mt-2 space-y-2">
                {enRevision.map((p) => (
                  <li key={p.id}><strong>#{p.numero} · {p.sitios?.nombre}</strong> <span className="muted">· {p.solicitante_nombre}</span>
                    <div className="muted text-xs">{(p.pedido_items as any[]).map((i) => `${numero(i.cantidad, 2)} × ${i.materiales?.nombre}`).join(', ')}</div></li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}

      {aprueba && (porAprobar.data ?? []).length > 0 && (
        <section className="space-y-2">
          <h2 className="flex items-center gap-2 text-base"><Inbox className="size-4 text-amber-500" />Por aprobar en tu zona</h2>
          {(porAprobar.data as any[]).map((p) => (
            <div key={p.id} className="card space-y-2">
              <div className="flex justify-between gap-2"><strong>#{p.numero} · {p.sitios?.nombre}</strong><Badge tono={p.prioridad === 'urgente' || p.prioridad === 'alta' ? 'rojo' : 'gris'}>{p.prioridad}</Badge></div>
              <div className="muted text-xs">Pidió {p.solicitante_nombre ?? '—'}</div>
              {p.observado && <div className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-400/10 dark:text-amber-200">Observado: {p.observado_motivo}</div>}
              <ul className="text-sm">{p.pedido_items.map((i: any) => <li key={i.id}>{numero(i.cantidad, 2)} {i.materiales?.unidad} · {i.materiales?.nombre}</li>)}</ul>
              <FormAccion accion={aprobarPedido} boton="Aprobar" className="flex items-end gap-2">
                <input type="hidden" name="id" value={p.id} />
                <div className="flex-1"><label>Entrega</label><select name="plazo" defaultValue="48" className="input">{PLAZOS_ENTREGA.map((x) => <option key={x.horas} value={x.horas}>En {x.etiqueta}</option>)}<option value="">Sin fecha</option></select></div>
              </FormAccion>
              <FormAccion accion={rechazarPedido} boton="Rechazar" botonClase="btn-peligro" className="flex flex-1 gap-1"><input type="hidden" name="id" value={p.id} /><input name="motivo" placeholder="Motivo" required className="input" /></FormAccion>
            </div>
          ))}
        </section>
      )}

      {pide && (
        <section className="space-y-3">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-marca-50 text-marca-600 dark:bg-marca-400/10 dark:text-marca-300"><PackageCheck className="size-5" /></span>
            <div><h1 className="text-xl">Pedir materiales</h1><p className="text-sm text-zinc-500">Armá el listado y la oficina lo aprueba</p></div>
          </div>
          {qr && <p className="flex items-center gap-2 rounded-xl bg-marca-50 px-3 py-2 text-sm text-marca-800 dark:bg-marca-400/10 dark:text-marca-200"><QrCode className="size-4" />Pedido para <strong>{qr.nombre}</strong> (QR del sitio)</p>}
          <Carrito materiales={materiales ?? []} sitios={opciones} sitioDefecto={qr?.id ?? turno?.[0]?.sitio_id} empresaId={perfil.empresa_id} />
        </section>
      )}

      {(pide || (mios ?? []).length > 0) && (
        <section className="space-y-2">
          <h2 className="pt-2 text-base">Mis pedidos</h2>
          {(mios ?? []).length === 0 ? <Vacio icono={PackageCheck}>Todavía no hiciste pedidos.</Vacio> : (
            <ul className="space-y-2">
              {mios!.map((p: any) => (
                <li key={p.id} className="card text-sm">
                  <div className="flex justify-between gap-2"><strong>#{p.numero} · {p.sitios?.nombre}</strong><Estado valor={p.estado} etiquetas={ETIQUETA_PEDIDO} /></div>
                  <div className="muted text-xs">
                    Pedido {fecha(p.created_at, tz)}
                    {['aprobado', 'parcial', 'en_camino'].includes(p.estado) && ` · llega ${textoEntrega(p.entrega_estimada, p.plazo_horas)}`}
                    {p.recibido_en && ` · recibido ${fechaHora(p.recibido_en, tz)}`}
                  </div>
                  <div className="muted mt-0.5 text-xs">{proximoPaso(p.estado)}{p.modificado ? ' · la oficina modificó cantidades' : ''}</div>
                  <ul className="mt-2 space-y-0.5 text-zinc-600 dark:text-zinc-300">{(p.pedido_items as any[]).map((i, k) => (
                    <li key={k}>{i.materiales?.nombre}: {i.agregado ? 'agregado' : numero(i.cantidad, 2)}{i.cantidad_aprobada != null && Number(i.cantidad_aprobada) !== Number(i.cantidad) && ` → aprob. ${numero(i.cantidad_aprobada, 2)}`}{Number(i.cantidad_entregada) > 0 && ` · salió ${numero(i.cantidad_entregada, 2)}`}</li>
                  ))}</ul>
                  {p.motivo_rechazo && <div className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-500/10 dark:text-red-300">Rechazado: {p.motivo_rechazo}</div>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

/** Fecha elegida y plazo máximo de reparto (7 días desde que se aprobó). */
function PlazoReparto({ p }: { p: any }) {
  const r = estadoReparto(p.estado, p.limite_entrega);
  return (
    <div className="mt-1 flex flex-wrap gap-1.5">
      <Badge tono={p.entrega_estimada ? 'azul' : 'gris'}><CalendarClock className="size-3" />{p.entrega_estimada ? `Lo llevás ${textoEntrega(p.entrega_estimada, p.plazo_horas)}` : 'Sin fecha: elegí cuándo lo llevás'}</Badge>
      {r && <Badge tono={r.vencido ? 'rojo' : r.porVencer ? 'ambar' : 'gris'}><AlarmClock className="size-3" />{r.texto}</Badge>}
      {!r?.vencido && (p.prioridad === 'urgente' || p.prioridad === 'alta') && <Badge tono="rojo">{p.prioridad}</Badge>}
    </div>
  );
}
