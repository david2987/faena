/** Métricas de reclamos: dos relojes (primera respuesta y solución). */
export interface ReclamoMetricas {
  estado: 'abierto' | 'en_proceso' | 'resuelto' | 'fuera_alcance';
  created_at: string | Date;
  primera_respuesta_en: string | Date | null;
  resuelto_en: string | Date | null;
}

const ms = (d: string | Date) => (typeof d === 'string' ? Date.parse(d) : d.getTime());

export function promediosReclamos(reclamos: ReclamoMetricas[]): {
  primeraRespuestaMin: number | null;
  solucionMin: number | null;
  abiertos: number;
} {
  // "fuera de alcance" no cuenta en los promedios
  const validos = reclamos.filter((r) => r.estado !== 'fuera_alcance');
  const resp = validos.filter((r) => r.primera_respuesta_en).map((r) => (ms(r.primera_respuesta_en!) - ms(r.created_at)) / 60000);
  const sol = validos.filter((r) => r.resuelto_en).map((r) => (ms(r.resuelto_en!) - ms(r.created_at)) / 60000);
  const avg = (a: number[]) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
  return {
    primeraRespuestaMin: avg(resp),
    solucionMin: avg(sol),
    abiertos: reclamos.filter((r) => r.estado === 'abierto' || r.estado === 'en_proceso').length,
  };
}

export function formatearDuracion(min: number | null): string {
  if (min == null) return '—';
  if (min < 60) return `${min} min`;
  if (min < 1440) return `${Math.floor(min / 60)} h ${min % 60} min`;
  return `${Math.floor(min / 1440)} d ${Math.floor((min % 1440) / 60)} h`;
}
