/**
 * Zonas horarias por sitio. Todo se guarda en UTC; retardos, nocturnidad y feriados
 * se calculan en la hora local del SITIO (aunque la oficina esté en otra zona).
 */

const cacheFmt = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string): Intl.DateTimeFormat {
  let f = cacheFmt.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    cacheFmt.set(tz, f);
  }
  return f;
}

export interface PartesFecha {
  anio: number;
  mes: number;
  dia: number;
  hora: number;
  minuto: number;
  segundo: number;
}

export function partesEnZona(fecha: Date, tz: string): PartesFecha {
  const p: Record<string, number> = {};
  for (const { type, value } of fmt(tz).formatToParts(fecha)) {
    if (type !== 'literal') p[type] = Number(value);
  }
  return { anio: p.year, mes: p.month, dia: p.day, hora: p.hour % 24, minuto: p.minute, segundo: p.second };
}

/** Diferencia en minutos entre la hora local de `tz` y UTC en ese instante. */
export function offsetMinutos(fecha: Date, tz: string): number {
  const p = partesEnZona(fecha, tz);
  const comoUtc = Date.UTC(p.anio, p.mes - 1, p.dia, p.hora, p.minuto, p.segundo);
  return Math.round((comoUtc - Math.floor(fecha.getTime() / 1000) * 1000) / 60000);
}

const pad = (n: number) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' en la zona indicada. */
export function fechaLocal(fecha: Date, tz: string): string {
  const p = partesEnZona(fecha, tz);
  return `${p.anio}-${pad(p.mes)}-${pad(p.dia)}`;
}

/** 'HH:MM' en la zona indicada. */
export function horaLocal(fecha: Date, tz: string): string {
  const p = partesEnZona(fecha, tz);
  return `${pad(p.hora)}:${pad(p.minuto)}`;
}

/** Convierte una fecha/hora de pared en `tz` a instante UTC. */
export function desdeHoraLocal(fechaYmd: string, horaHm: string, tz: string): Date {
  const [y, m, d] = fechaYmd.split('-').map(Number);
  const [h, mi] = horaHm.split(':').map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, h, mi));
  // Dos pasadas para cubrir cambios de horario
  let off = offsetMinutos(guess, tz);
  let utc = new Date(guess.getTime() - off * 60000);
  const off2 = offsetMinutos(utc, tz);
  if (off2 !== off) {
    off = off2;
    utc = new Date(guess.getTime() - off * 60000);
  }
  return utc;
}

/** 'HH:MM' → minutos desde medianoche. */
export function hmAMinutos(hm: string): number {
  const [h, m] = hm.split(':').map(Number);
  return h * 60 + (m || 0);
}

export function sumarDias(fechaYmd: string, dias: number): string {
  const [y, m, d] = fechaYmd.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + dias));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export function diasEntre(desdeYmd: string, hastaYmd: string): number {
  const a = Date.parse(desdeYmd + 'T00:00:00Z');
  const b = Date.parse(hastaYmd + 'T00:00:00Z');
  return Math.round((b - a) / 86400000) + 1;
}
