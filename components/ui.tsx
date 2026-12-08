import Link from 'next/link';
import { AlertTriangle, CheckCircle2, Inbox, Info, type LucideIcon } from 'lucide-react';
import { ETIQUETA_ESTADO } from '@/lib/formato';

/** Encabezado de página: antetítulo opcional, título, descripción y acciones. */
export function Encabezado({ titulo, descripcion, eyebrow, children }: {
  titulo: string; descripcion?: string; eyebrow?: string; children?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 animate-aparecer">
      <div className="min-w-0">
        {eyebrow && <div className="eyebrow mb-1.5">{eyebrow}</div>}
        <h1 className="text-2xl sm:text-[1.7rem]">{titulo}</h1>
        {descripcion && <p className="mt-1.5 max-w-2xl text-sm text-zinc-500 dark:text-zinc-400">{descripcion}</p>}
      </div>
      {children && <div className="no-print flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

const TONO_STAT = {
  ok: { valor: 'text-marca-700 dark:text-marca-400', chip: 'bg-marca-50 text-marca-600 ring-marca-600/15 dark:bg-marca-400/10 dark:text-marca-400' },
  alerta: { valor: 'text-amber-600 dark:text-amber-400', chip: 'bg-amber-50 text-amber-600 ring-amber-600/15 dark:bg-amber-400/10 dark:text-amber-400' },
  peligro: { valor: 'text-red-600 dark:text-red-400', chip: 'bg-red-50 text-red-600 ring-red-600/15 dark:bg-red-400/10 dark:text-red-400' },
  neutro: { valor: 'text-zinc-950 dark:text-white', chip: 'bg-zinc-100 text-zinc-600 ring-zinc-900/5 dark:bg-white/5 dark:text-zinc-300' },
};

/** Indicador: etiqueta, valor grande, detalle y un ícono con el color del estado. */
export function Stat({ etiqueta, valor, detalle, tono, icono: Icono, href }: {
  etiqueta: string; valor: React.ReactNode; detalle?: React.ReactNode; tono?: 'ok' | 'alerta' | 'peligro';
  icono?: LucideIcon; href?: string;
}) {
  const t = TONO_STAT[tono ?? 'neutro'];
  const cuerpo = (
    <div className={`card relative h-full overflow-hidden ${href ? 'card-hover' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="text-sm font-medium text-zinc-500 dark:text-zinc-400">{etiqueta}</div>
        {Icono && (
          <span className={`grid size-9 shrink-0 place-items-center rounded-xl ring-1 ring-inset ${t.chip}`}>
            <Icono className="size-[18px]" strokeWidth={2} />
          </span>
        )}
      </div>
      <div className={`mt-2 text-3xl font-semibold tracking-tight tabular-nums ${t.valor}`}>{valor}</div>
      {detalle && <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">{detalle}</div>}
    </div>
  );
  return href ? <Link href={href} className="block h-full">{cuerpo}</Link> : cuerpo;
}

const TONOS = {
  verde: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-400/10 dark:text-emerald-300 dark:ring-emerald-400/20',
  ambar: 'bg-amber-50 text-amber-800 ring-amber-600/20 dark:bg-amber-400/10 dark:text-amber-300 dark:ring-amber-400/20',
  rojo: 'bg-red-50 text-red-700 ring-red-600/15 dark:bg-red-400/10 dark:text-red-300 dark:ring-red-400/20',
  azul: 'bg-sky-50 text-sky-700 ring-sky-600/15 dark:bg-sky-400/10 dark:text-sky-300 dark:ring-sky-400/20',
  gris: 'bg-zinc-50 text-zinc-600 ring-zinc-500/15 dark:bg-white/5 dark:text-zinc-300 dark:ring-white/10',
  violeta: 'bg-violet-50 text-violet-700 ring-violet-600/15 dark:bg-violet-400/10 dark:text-violet-300 dark:ring-violet-400/20',
};
const PUNTO: Record<keyof typeof TONOS, string> = {
  verde: 'bg-emerald-500', ambar: 'bg-amber-500', rojo: 'bg-red-500', azul: 'bg-sky-500', gris: 'bg-zinc-400', violeta: 'bg-violet-500',
};

const TONO_ESTADO: Record<string, keyof typeof TONOS> = {
  valido: 'verde', observado: 'ambar', rechazado: 'rojo',
  planificado: 'gris', en_curso: 'azul', completado: 'verde', ausente: 'rojo', licencia: 'violeta', cancelado: 'gris',
  abierta: 'rojo', cubierta: 'verde', sin_cubrir: 'rojo', justificada: 'gris',
  pendiente: 'ambar', aprobada: 'verde', rechazada: 'rojo', aprobado: 'azul', parcial: 'ambar', entregado: 'verde', en_camino: 'violeta',
  borrador: 'gris', validada: 'verde', emitida: 'azul', recibida: 'verde', anulada: 'gris',
  abierto: 'rojo', en_proceso: 'ambar', resuelto: 'verde', fuera_alcance: 'gris', cerrado: 'verde',
  enviada: 'azul', aceptada: 'verde',
  nuevo: 'gris', contactado: 'azul', visita: 'azul', propuesta: 'violeta', negociacion: 'ambar', ganado: 'verde', perdido: 'rojo',
  activo: 'verde', baja: 'gris',
  alta: 'rojo', urgente: 'rojo', media: 'ambar', normal: 'gris', baja_p: 'gris',
};

export function Badge({ children, tono = 'gris', punto = false }: { children: React.ReactNode; tono?: keyof typeof TONOS; punto?: boolean }) {
  return (
    <span className={`badge ${TONOS[tono]}`}>
      {punto && <span className={`size-1.5 rounded-full ${PUNTO[tono]}`} />}
      {children}
    </span>
  );
}

/** Estado de un registro con su color convencional. */
export function Estado({ valor, etiquetas }: { valor: string; etiquetas?: Record<string, string> }) {
  return <Badge tono={TONO_ESTADO[valor] ?? 'gris'} punto>{etiquetas?.[valor] ?? ETIQUETA_ESTADO[valor] ?? valor}</Badge>;
}

export function Vacio({ children, icono: Icono = Inbox, titulo }: { children: React.ReactNode; icono?: LucideIcon; titulo?: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-300 bg-zinc-50/50 px-6 py-10 text-center dark:border-zinc-700 dark:bg-white/[0.02]">
      <span className="mb-3 grid size-11 place-items-center rounded-xl bg-white text-zinc-400 shadow-suave ring-1 ring-zinc-950/5 dark:bg-zinc-800 dark:ring-white/10">
        <Icono className="size-5" />
      </span>
      {titulo && <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{titulo}</div>}
      <div className="mt-0.5 max-w-sm text-sm text-zinc-500 dark:text-zinc-400">{children}</div>
    </div>
  );
}

export function Aviso({ tono = 'info', children }: { tono?: 'info' | 'error' | 'ok'; children: React.ReactNode }) {
  const estilos = {
    error: { c: 'bg-red-50 text-red-800 ring-red-600/15 dark:bg-red-400/10 dark:text-red-200 dark:ring-red-400/20', I: AlertTriangle },
    ok: { c: 'bg-emerald-50 text-emerald-800 ring-emerald-600/15 dark:bg-emerald-400/10 dark:text-emerald-200 dark:ring-emerald-400/20', I: CheckCircle2 },
    info: { c: 'bg-sky-50 text-sky-800 ring-sky-600/15 dark:bg-sky-400/10 dark:text-sky-200 dark:ring-sky-400/20', I: Info },
  }[tono];
  const I = estilos.I;
  return (
    <div className={`flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-sm ring-1 ring-inset ${estilos.c}`}>
      <I className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Pestañas con forma de control segmentado. */
export function Pestanas({ items, activa }: { items: { href: string; label: string; clave: string }[]; activa: string }) {
  return (
    <div className="no-print mb-5 inline-flex max-w-full gap-1 overflow-x-auto rounded-xl bg-zinc-100 p-1 ring-1 ring-inset ring-zinc-950/5 dark:bg-white/5 dark:ring-white/10">
      {items.map((i) => (
        <Link key={i.clave} href={i.href}
          className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition ${i.clave === activa
            ? 'bg-white text-zinc-950 shadow-suave ring-1 ring-zinc-950/5 dark:bg-zinc-800 dark:text-white dark:ring-white/10'
            : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'}`}>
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
      {ayuda && <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">{ayuda}</p>}
    </div>
  );
}

/** Título de bloque dentro de una tarjeta, con acción opcional a la derecha. */
export function TituloTarjeta({ titulo, descripcion, accion, icono: Icono }: {
  titulo: string; descripcion?: string; accion?: React.ReactNode; icono?: LucideIcon;
}) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div className="flex items-start gap-3">
        {Icono && (
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-zinc-100 text-zinc-600 dark:bg-white/5 dark:text-zinc-300">
            <Icono className="size-4" />
          </span>
        )}
        <div>
          <h2>{titulo}</h2>
          {descripcion && <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">{descripcion}</p>}
        </div>
      </div>
      {accion}
    </div>
  );
}

/** Avatar con iniciales y color estable por nombre. */
export function Avatar({ nombre, className = 'size-8 text-xs' }: { nombre: string; className?: string }) {
  const iniciales = nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?';
  const paletas = [
    'from-marca-400 to-marca-700', 'from-sky-400 to-indigo-600', 'from-amber-400 to-orange-600',
    'from-fuchsia-400 to-purple-600', 'from-rose-400 to-red-600', 'from-teal-400 to-cyan-700',
  ];
  let h = 0;
  for (const c of nombre) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return (
    <span className={`inline-grid shrink-0 place-items-center rounded-full bg-gradient-to-br font-semibold text-white ring-2 ring-white dark:ring-zinc-900 ${paletas[h % paletas.length]} ${className}`}>
      {iniciales}
    </span>
  );
}
