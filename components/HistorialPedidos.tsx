import { AlertTriangle, PackageCheck } from 'lucide-react';
import Link from 'next/link';
import { Estado, Stat } from '@/components/ui';
import type { Perfil } from '@/lib/auth';
import { ETIQUETA_PEDIDO } from '@/lib/domain/pedidos';
import { dinero, fecha, numero } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** Clave «2026-12» de un instante en la zona horaria de la empresa. */
const mesDe = (iso: string, tz: string) => new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', timeZone: tz }).format(new Date(iso)).slice(0, 7);

function ultimosMeses(n: number, tz: string): string[] {
  const [a, m] = mesDe(new Date().toISOString(), tz).split('-').map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(a, m - 1 - (n - 1 - i), 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  });
}

/**
 * Pedidos de una persona o de un sitio: cuántos, cuánto se entregó valorizado por mes
 * (últimos 6 meses), observados y los últimos pedidos. RLS decide qué se ve.
 */
export async function HistorialPedidos({ perfil, empleadoId, sitioId }: { perfil: Perfil; empleadoId?: string; sitioId?: string }) {
  if (!['pedidos.ver', 'pedidos.aprobar', 'pedidos.entregar'].some((p) => perfil.permisos.has(p as never))) return null;
  const tz = perfil.empresa.zona_horaria;
  const meses = ultimosMeses(6, tz);
  const desde = new Date(Date.UTC(Number(meses[0].slice(0, 4)), Number(meses[0].slice(5)) - 1, 1) - 86_400_000).toISOString();
  const supabase = await createClient();
  let c = supabase.from('pedidos')
    .select('id, numero, estado, created_at, observado, observado_revisado_en, solicitante_nombre, sitios(nombre), pedido_items(cantidad, cantidad_entregada, materiales(costo_unitario))')
    .gte('created_at', desde).order('created_at', { ascending: false }).limit(300);
  if (empleadoId) c = c.eq('empleado_id', empleadoId);
  if (sitioId) c = c.eq('sitio_id', sitioId);
  const { data } = await c;
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const pedidos = (data ?? []) as any[];
  const valor = (p: any) => (p.pedido_items ?? []).reduce((a: number, i: any) => a + Number(i.cantidad_entregada) * Number(i.materiales?.costo_unitario ?? 0), 0);
  const porMes = new Map(meses.map((m) => [m, { pedidos: 0, valor: 0 }]));
  for (const p of pedidos) {
    const x = porMes.get(mesDe(p.created_at, tz));
    if (x) { x.pedidos++; x.valor += valor(p); }
  }
  const serie = meses.map((m) => ({ m, ...porMes.get(m)! }));
  const max = Math.max(1, ...serie.map((x) => x.valor));
  const actual = serie[serie.length - 1];
  const previos = serie.slice(-4, -1);
  const promedio = previos.reduce((a, x) => a + x.valor, 0) / Math.max(1, previos.filter((x) => x.pedidos > 0).length);
  const observados = pedidos.filter((p) => p.observado).length;
  const filtro = empleadoId ? `empleado=${empleadoId}` : `sitio=${sitioId}`;

  return (
    <div className="card space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2"><PackageCheck className="size-4" />{empleadoId ? 'Pedidos que hizo' : 'Pedidos y gasto de materiales'}</h2>
        <Link href={`/panel/pedidos?${filtro}`} className="enlace text-sm">Ver todos</Link>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat etiqueta="Pedidos (6 meses)" valor={numero(pedidos.length)} />
        <Stat etiqueta="Entregado este mes" valor={dinero(actual.valor, perfil.empresa.moneda)} />
        <Stat etiqueta="Promedio 3 meses anteriores" valor={dinero(promedio, perfil.empresa.moneda)} tono={promedio > 0 && actual.valor > promedio * 1.2 ? 'alerta' : undefined} />
        <Stat etiqueta="Observados" valor={numero(observados)} tono={observados ? 'alerta' : undefined} />
      </div>
      <div>
        <div className="muted mb-2 text-xs">Valorizado entregado por mes (a costo actual del catálogo)</div>
        <div className="flex h-28 items-end gap-2">
          {serie.map((x) => (
            <div key={x.m} className="flex flex-1 flex-col items-center gap-1" title={`${dinero(x.valor, perfil.empresa.moneda)} · ${x.pedidos} pedidos`}>
              <div className="w-full rounded-t bg-marca-500/80" style={{ height: `${Math.max(2, (x.valor / max) * 88)}px` }} />
              <span className="text-[11px] text-zinc-500">{MESES[Number(x.m.slice(5)) - 1]}</span>
            </div>
          ))}
        </div>
      </div>
      {pedidos.length > 0 && (
        <div className="tabla-wrap"><table><thead><tr><th>N°</th><th>Fecha</th><th>{empleadoId ? 'Sitio' : 'Pidió'}</th><th>Estado</th><th className="text-right">Entregado</th></tr></thead><tbody>
          {pedidos.slice(0, 10).map((p) => (
            <tr key={p.id}>
              <td><Link className="enlace" href={`/panel/pedidos?estado=todos&${filtro}&id=${p.id}`}>#{p.numero}</Link></td>
              <td>{fecha(p.created_at, tz)}</td>
              <td>{empleadoId ? p.sitios?.nombre : p.solicitante_nombre}</td>
              <td><span className="flex items-center gap-1.5"><Estado valor={p.estado} etiquetas={ETIQUETA_PEDIDO} />{p.observado && !p.observado_revisado_en && <AlertTriangle className="size-3.5 text-amber-500" aria-label="Observado" />}</span></td>
              <td className="text-right tabular-nums">{dinero(valor(p), perfil.empresa.moneda)}</td>
            </tr>
          ))}
        </tbody></table></div>
      )}
    </div>
  );
}
