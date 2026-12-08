import { AlertTriangle } from 'lucide-react';
import Link from 'next/link';
import type { MiPlan } from '@/lib/cuenta';
import { estadoVencimiento, porcentajeUso } from '@/lib/domain/plan';
import { fecha, numero } from '@/lib/formato';

function Barra({ etiqueta, uso, max }: { etiqueta: string; uso: number; max: number | null }) {
  const pct = porcentajeUso(uso, max);
  const color = pct == null ? 'bg-marca-500' : pct >= 100 ? 'bg-red-500' : pct >= 80 ? 'bg-amber-500' : 'bg-marca-500';
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-sm">
        <span>{etiqueta}</span>
        <span className="tabular-nums text-zinc-500">{numero(uso)}{max != null ? ` de ${numero(max)}` : ' · sin límite'}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-white/10">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct ?? 100}%`, opacity: pct == null ? 0.35 : 1 }} />
      </div>
    </div>
  );
}

/** Uso del plan contra sus límites. */
export function UsoPlan({ plan }: { plan: MiPlan }) {
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Barra etiqueta="Empleados activos" uso={plan.uso_empleados} max={plan.max_empleados} />
      <Barra etiqueta="Sitios activos" uso={plan.uso_sitios} max={plan.max_sitios} />
      <Barra etiqueta="Usuarios de oficina" uso={plan.uso_usuarios} max={plan.max_usuarios} />
    </div>
  );
}

/** Texto del vencimiento ("La prueba termina en 3 días", "Vence el 01/02/2027"). */
export function textoVencimiento(plan: MiPlan, hoy: string): string | null {
  const v = estadoVencimiento(plan.vence_el, hoy);
  if (v.nivel === 'sin_vencimiento') return null;
  const que = plan.es_prueba ? 'La prueba' : `El plan ${plan.nombre}`;
  if (v.nivel === 'vencido') return `${que} venció el ${fecha(plan.vence_el)}`;
  if (v.dias === 0) return `${que} vence hoy`;
  if (v.nivel === 'aviso') return `${que} vence en ${v.dias} ${v.dias === 1 ? 'día' : 'días'} (${fecha(plan.vence_el)})`;
  return `${que} vence el ${fecha(plan.vence_el)}`;
}

/** Franja superior del panel cuando el plan está por vencer o vencido (sólo a quien gestiona la cuenta). */
export function AvisoVencimiento({ plan, hoy }: { plan: MiPlan; hoy: string }) {
  const v = estadoVencimiento(plan.vence_el, hoy);
  if (v.nivel !== 'aviso' && v.nivel !== 'vencido' && !(plan.es_prueba && v.nivel === 'ok')) return null;
  const urgente = v.nivel !== 'ok';
  return (
    <div className={`no-print flex items-center gap-2 px-4 py-2 text-sm lg:px-8 ${urgente ? 'bg-amber-50 text-amber-900 dark:bg-amber-500/10 dark:text-amber-200' : 'bg-marca-50 text-marca-900 dark:bg-marca-500/10 dark:text-marca-200'}`}>
      <AlertTriangle className="size-4 shrink-0" />
      <span className="min-w-0 flex-1 truncate">{textoVencimiento(plan, hoy)}. Para seguir sin cortes, comunicate con Jornix.</span>
      <Link href="/panel/configuracion#plan" className="shrink-0 font-medium underline underline-offset-2">Ver plan</Link>
    </div>
  );
}
