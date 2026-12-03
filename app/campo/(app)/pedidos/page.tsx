import { Inbox, PackageCheck } from 'lucide-react';
import { FormAccion } from '@/components/FormAccion';
import { Badge, Estado, Vacio } from '@/components/ui';
import { aprobarPedido, rechazarPedido } from '@/app/panel/pedidos/actions';
import { requirePerfil } from '@/lib/auth';
import { fecha, numero } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';
import { Carrito } from './Carrito';

export const metadata = { title: 'Pedidos' };

export default async function PedidosCampo() {
  const perfil = await requirePerfil('campo');
  const supabase = await createClient();
  const aprueba = perfil.permisos.has('pedidos.aprobar');
  const ahora = Date.now();
  const [{ data: materiales }, { data: hab }, { data: todos }, { data: mios }, { data: turno }, porAprobar] = await Promise.all([
    supabase.from('materiales').select('id, codigo, nombre, unidad, categoria').eq('activo', true).order('nombre'),
    supabase.from('empleado_sitios').select('sitios(id, nombre)').eq('empleado_id', perfil.empleado_id ?? ''),
    supabase.from('sitios').select('id, nombre').eq('activo', true).order('nombre'),
    supabase.from('pedidos').select('id, numero, estado, created_at, motivo_rechazo, sitios(nombre), pedido_items(cantidad, cantidad_aprobada, cantidad_entregada, materiales(nombre))').eq('creado_por', perfil.id).order('created_at', { ascending: false }).limit(20),
    supabase.from('turnos').select('sitio_id').eq('empleado_id', perfil.empleado_id ?? '').lte('inicio', new Date(ahora + 2 * 3600000).toISOString()).gte('fin', new Date(ahora - 4 * 3600000).toISOString()).limit(1),
    aprueba ? supabase.from('pedidos').select('id, numero, prioridad, sitios(nombre), pedido_items(id, cantidad, materiales(nombre, unidad))').eq('estado', 'pendiente').order('created_at') : Promise.resolve({ data: [] }),
  ]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sitiosHab = (hab ?? []).map((h) => h.sitios as any).filter(Boolean);
  return (
    <div className="space-y-4">
      {aprueba && (porAprobar.data ?? []).length > 0 && (
        <div className="space-y-2">
          <h2 className="flex items-center gap-2 text-base"><Inbox className="size-4 text-amber-500" />Por aprobar en tu zona</h2>
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
          {(porAprobar.data as any[]).map((p) => (
            <div key={p.id} className="card space-y-2">
              <div className="flex justify-between"><strong>#{p.numero} · {p.sitios?.nombre}</strong><Badge tono={p.prioridad === 'urgente' || p.prioridad === 'alta' ? 'rojo' : 'gris'}>{p.prioridad}</Badge></div>
              <ul className="text-sm">{p.pedido_items.map((i: { id: string; cantidad: number; materiales: { nombre: string; unidad: string } }) => <li key={i.id}>{numero(i.cantidad, 2)} {i.materiales?.unidad} · {i.materiales?.nombre}</li>)}</ul>
              <div className="flex gap-2">
                <FormAccion accion={aprobarPedido} boton="Aprobar" className=""><input type="hidden" name="id" value={p.id} /></FormAccion>
                <FormAccion accion={rechazarPedido} boton="Rechazar" botonClase="btn-peligro" className="flex flex-1 gap-1"><input type="hidden" name="id" value={p.id} /><input name="motivo" placeholder="Motivo" required className="input" /></FormAccion>
              </div>
            </div>
          ))}
        </div>
      )}
      {perfil.permisos.has('pedidos.crear') && (
        <>
          <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-marca-50 text-marca-600 dark:bg-marca-400/10 dark:text-marca-300"><PackageCheck className="size-5" /></span>
        <div><h1 className="text-xl">Pedir materiales</h1><p className="text-sm text-zinc-500">Armá el pedido y lo aprueba tu supervisor</p></div>
      </div>
          <Carrito materiales={materiales ?? []} sitios={sitiosHab.length ? sitiosHab : (todos ?? [])} sitioDefecto={turno?.[0]?.sitio_id} empresaId={perfil.empresa_id} />
        </>
      )}
      <h2 className="pt-2 text-base">Mis pedidos</h2>
      {(mios ?? []).length === 0 ? <Vacio icono={PackageCheck}>Todavía no hiciste pedidos.</Vacio> : (
        <ul className="space-y-2">
          {mios!.map((p) => (
            <li key={p.id} className="card text-sm">
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              <div className="flex justify-between"><strong>#{p.numero} · {(p.sitios as any)?.nombre}</strong><Estado valor={p.estado} /></div>
              <div className="muted text-xs">{fecha(p.created_at, perfil.empresa.zona_horaria)}</div>
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              <ul className="mt-2 space-y-0.5 text-zinc-600 dark:text-zinc-300">{(p.pedido_items as any[]).map((i, k) => <li key={k}>{i.materiales?.nombre}: {numero(i.cantidad, 2)}{i.cantidad_aprobada != null && ` · aprob. ${numero(i.cantidad_aprobada, 2)}`}{Number(i.cantidad_entregada) > 0 && ` · entreg. ${numero(i.cantidad_entregada, 2)}`}</li>)}</ul>
              {p.motivo_rechazo && <div className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-500/10 dark:text-red-300">Rechazado: {p.motivo_rechazo}</div>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
