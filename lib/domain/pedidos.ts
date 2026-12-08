/**
 * Pedidos de materiales: plazos de entrega, control contra los 3 meses anteriores y
 * recepción en el sitio. La regla de «observado» es la misma que aplica la base
 * (_excede() en supabase/migrations/0019_pedidos_reparto.sql).
 */

export const ESTADOS_PEDIDO = ['pendiente', 'aprobado', 'en_camino', 'parcial', 'entregado', 'rechazado', 'cancelado'] as const;
export type EstadoPedido = (typeof ESTADOS_PEDIDO)[number];

/** Plazos rápidos para la fecha estimada de entrega. */
export const PLAZOS_ENTREGA: { horas: number; etiqueta: string }[] = [
  { horas: 24, etiqueta: '24 hs' },
  { horas: 48, etiqueta: '48 hs' },
  { horas: 72, etiqueta: '72 hs' },
  { horas: 96, etiqueta: '96 hs' },
  { horas: 168, etiqueta: '1 semana' },
];

export const TOLERANCIA_POR_DEFECTO = 20;

export interface ConsumoMaterial {
  /** entregado al sitio en el mes en curso (sin este pedido) */
  mesActual: number;
  /** cantidad de este pedido (aprobada si ya se aprobó) */
  pedido: number;
  /** promedio mensual de los 3 meses anteriores */
  promedio3m: number;
  toleranciaPct: number;
}

export interface EvaluacionConsumo {
  proyectado: number;
  limite: number;
  /** % por encima del promedio (null sin historia) */
  variacionPct: number | null;
  excede: boolean;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Con este pedido, ¿el sitio recibe en el mes más que su promedio de los 3 meses anteriores (+ tolerancia)? */
export function evaluarConsumo(c: ConsumoMaterial): EvaluacionConsumo {
  const proyectado = r2(Math.max(0, c.mesActual) + Math.max(0, c.pedido));
  const promedio = Math.max(0, c.promedio3m);
  const limite = r2(promedio * (1 + Math.max(0, c.toleranciaPct) / 100));
  return {
    proyectado,
    limite,
    variacionPct: promedio > 0 ? Math.round(((proyectado - promedio) / promedio) * 100) : null,
    excede: promedio > 0 && proyectado > limite,
  };
}

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

/** «en 48 hs · jue 10/12», «el lun 14/12» o «sin fecha». */
export function textoEntrega(entrega: string | null, plazoHoras?: number | null): string {
  if (!entrega) return 'sin fecha estimada';
  const d = new Date(`${entrega}T12:00:00Z`);
  const dia = `${DIAS[d.getUTCDay()]} ${entrega.slice(8, 10)}/${entrega.slice(5, 7)}`;
  return plazoHoras ? `en ${plazoHoras} hs · ${dia}` : `el ${dia}`;
}

/** Días hasta la entrega estimada (negativo: atrasada). */
export function diasParaEntrega(entrega: string | null, hoy: string): number | null {
  if (!entrega) return null;
  return Math.round((Date.parse(`${entrega}T00:00:00Z`) - Date.parse(`${hoy}T00:00:00Z`)) / 86_400_000);
}

export interface ItemRecepcion { despachado: number; recibido: number }

/** Lo que falta entre lo despachado y lo recibido. */
export function diferenciasRecepcion(items: ItemRecepcion[]): { conforme: boolean; faltantes: number } {
  const faltantes = r2(items.reduce((a, i) => a + Math.max(0, i.despachado - i.recibido), 0));
  return { conforme: faltantes === 0, faltantes };
}

/** Qué falta hacer con el pedido y quién lo hace. */
export function proximoPaso(estado: string, observado = false): string {
  switch (estado) {
    case 'pendiente': return observado ? 'La oficina revisa por qué se pide más que en los últimos 3 meses' : 'La oficina lo revisa';
    case 'aprobado': return 'En proceso: el repartidor lo prepara';
    case 'en_camino': return 'Al llegar, el personal controla y firma';
    case 'parcial': return 'Falta despachar una parte';
    case 'entregado': return 'Recibido y firmado';
    case 'rechazado': return 'Rechazado por la oficina';
    case 'cancelado': return 'Cancelado';
    default: return '';
  }
}

/** Días máximos entre que la oficina aprueba («en proceso») y la entrega firmada. */
export const DIAS_REPARTO_POR_DEFECTO = 7;

/** Cómo se muestra el estado del pedido: aprobado = «En proceso». */
export const ETIQUETA_PEDIDO: Record<string, string> = {
  pendiente: 'Pendiente', aprobado: 'En proceso', en_camino: 'En camino', parcial: 'Parcial',
  entregado: 'Entregado', rechazado: 'Rechazado', cancelado: 'Cancelado',
};

export interface EstadoReparto {
  vencido: boolean;
  /** quedan menos de 24 h */
  porVencer: boolean;
  horasRestantes: number;
  texto: string;
}

/** Plazo máximo de reparto: cuánto queda o si ya está urgente. null si no corre (pedido cerrado o sin aprobar). */
export function estadoReparto(estado: string, limite: string | null, ahora = Date.now()): EstadoReparto | null {
  if (!limite || !['aprobado', 'parcial', 'en_camino'].includes(estado)) return null;
  const horas = (Date.parse(limite) - ahora) / 3_600_000;
  const vencido = horas <= 0;
  const porVencer = !vencido && horas <= 24;
  const atraso = Math.floor(-horas / 24);
  const texto = vencido
    ? `Urgente de reparto: vencido${atraso >= 1 ? ` hace ${atraso} ${atraso === 1 ? 'día' : 'días'}` : ''}`
    : porVencer ? `Vence en ${Math.max(1, Math.ceil(horas))} hs`
    : `Quedan ${Math.ceil(horas / 24)} días para entregarlo`;
  return { vencido, porVencer, horasRestantes: Math.round(horas), texto };
}
