/**
 * Una falta se puede cubrir si al turno le queda al menos 1 hora (la duración mínima de un
 * turno): el de cobertura empieza en max(inicio, ahora) y termina con el original.
 * La misma regla la aplica `asignar_cubrefaltas` en la base (migración 0018).
 */
export const MIN_COBERTURA_MS = 60 * 60 * 1000;

export type EstadoCobertura = 'cubrible' | 'poco_tiempo' | 'terminado';

export function estadoCobertura(inicio: string | null | undefined, fin: string | null | undefined, ahora = Date.now()): EstadoCobertura {
  const i = inicio ? Date.parse(inicio) : NaN;
  const f = fin ? Date.parse(fin) : NaN;
  if (Number.isNaN(i) || Number.isNaN(f)) return 'cubrible'; // sin datos: que decida la base
  const desde = Math.max(i, ahora);
  if (f <= desde) return 'terminado';
  return f - desde < MIN_COBERTURA_MS ? 'poco_tiempo' : 'cubrible';
}

export const TEXTO_NO_CUBRIBLE: Record<Exclude<EstadoCobertura, 'cubrible'>, string> = {
  terminado: 'Turno terminado',
  poco_tiempo: 'Queda menos de 1 h',
};
