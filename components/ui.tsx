import Link from 'next/link';
import { ETIQUETA_ESTADO } from '@/lib/formato';

export function Encabezado({ titulo, descripcion, children }: { titulo: string; descripcion?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1>{titulo}</h1>
        {descripcion && <p className="muted mt-1">{descripcion}</p>}
      </div>
      {children && <div className="no-print flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Stat({ etiqueta, valor, detalle, tono }: { etiqueta: string; valor: React.ReactNode; detalle?: React.ReactNode; tono?: 'ok' | 'alerta' | 'peligro' }) {
  const color = tono === 'ok' ? 'text-marca-600' : tono === 'alerta' ? 'text-amber-600' : tono === 'peligro' ? 'text-red-600' : '';
  return (
    <div className="card">
      <div className="muted">{etiqueta}</div>
      <div className={`mt-1 text-3xl font-semibold tabular-nums ${color}`}>{valor}</div>
      {detalle && <div className="muted mt-1 text-xs">{detalle}</div>}
    </div>
  );
}

const TONOS: Record<string, string> = {
  verde: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  ambar: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  rojo: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
  azul: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300',
  gris: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
  violeta: 'bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-300',
};

const TONO_ESTADO: Record<string, keyof typeof TONOS> = {
  valido: 'verde', observado: 'ambar', rechazado: 'rojo',
  planificado: 'gris', en_curso: 'azul', completado: 'verde', ausente: 'rojo', licencia: 'violeta', cancelado: 'gris',
  abierta: 'rojo', cubierta: 'verde', sin_cubrir: 'rojo', justificada: 'gris',
  pendiente: 'ambar', aprobada: 'verde', rechazada: 'rojo', aprobado: 'azul', parcial: 'ambar', entregado: 'verde',
  borrador: 'gris', validada: 'verde', emitida: 'azul', recibida: 'verde', anulada: 'gris',
  abierto: 'rojo', en_proceso: 'ambar', resuelto: 'verde', fuera_alcance: 'gris', cerrado: 'verde',
  enviada: 'azul', aceptada: 'verde',
  nuevo: 'gris', contactado: 'azul', visita: 'azul', propuesta: 'violeta', negociacion: 'ambar', ganado: 'verde', perdido: 'rojo',
  activo: 'verde', baja: 'gris',
  alta: 'rojo', urgente: 'rojo', media: 'ambar', normal: 'gris', baja_p: 'gris',
};

export function Badge({ children, tono = 'gris' }: { children: React.ReactNode; tono?: keyof typeof TONOS }) {
  return <span className={`badge ${TONOS[tono]}`}>{children}</span>;
}

export function Estado({ valor }: { valor: string }) {
  return <Badge tono={TONO_ESTADO[valor] ?? 'gris'}>{ETIQUETA_ESTADO[valor] ?? valor}</Badge>;
}

export function Vacio({ children }: { children: React.ReactNode }) {
  return <div className="rounded-xl border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500 dark:border-zinc-700">{children}</div>;
}

export function Aviso({ tono = 'info', children }: { tono?: 'info' | 'error' | 'ok'; children: React.ReactNode }) {
  const c = tono === 'error' ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200'
    : tono === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200'
    : 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900 dark:bg-sky-950 dark:text-sky-200';
  return <div className={`rounded-lg border px-3 py-2 text-sm ${c}`}>{children}</div>;
}

export function Pestanas({ items, activa }: { items: { href: string; label: string; clave: string }[]; activa: string }) {
  return (
    <div className="no-print mb-4 flex gap-1 overflow-x-auto border-b border-zinc-200 dark:border-zinc-800">
      {items.map((i) => (
        <Link key={i.clave} href={i.href}
          className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm ${i.clave === activa ? 'border-marca-600 font-medium text-marca-700 dark:text-marca-500' : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'}`}>
          {i.label}
        </Link>
      ))}
    </div>
  );
}

export function Campo({ label, children, ayuda }: { label: string; children: React.ReactNode; ayuda?: string }) {
  return (
    <div>
      <label>{label}</label>
      {children}
      {ayuda && <p className="mt-1 text-xs text-zinc-500">{ayuda}</p>}
    </div>
  );
}
