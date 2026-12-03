/**
 * Cálculo de horas trabajadas desde los fichajes reales contra el turno planificado.
 * Todos los cálculos de calendario (nocturnidad, feriado, fecha de la jornada) se hacen
 * en la zona horaria del SITIO.
 */
import { fechaLocal, hmAMinutos, offsetMinutos } from './tz';

export type TipoFichaje = 'entrada' | 'salida' | 'pausa_inicio' | 'pausa_fin';

export interface FichajeHoras {
  id: string;
  tipo: TipoFichaje;
  hora: Date;
  estado: 'valido' | 'observado' | 'rechazado';
  turno_id?: string | null;
  corrige_id?: string | null;
}

export interface TurnoHoras {
  id: string;
  inicio: Date;
  fin: Date;
  pausa_min: number;
}

export interface ConfigHoras {
  zonaHoraria: string;
  toleranciaMin: number; // por defecto 5
  jornadaNormalMin: number; // por defecto 480
  nocturnaInicio: string; // 'HH:MM', por defecto '21:00'
  nocturnaFin: string; // 'HH:MM', por defecto '06:00'
  feriados: ReadonlySet<string>; // 'YYYY-MM-DD'
}

export const CONFIG_HORAS_POR_DEFECTO: Omit<ConfigHoras, 'zonaHoraria' | 'feriados'> = {
  toleranciaMin: 5,
  jornadaNormalMin: 480,
  nocturnaInicio: '21:00',
  nocturnaFin: '06:00',
};

export interface ResultadoJornada {
  fecha: string; // fecha local del sitio en que empezó la jornada
  turnoId: string | null;
  trabajadosMin: number;
  pausaMin: number;
  pausaFichada: boolean;
  normalesMin: number;
  extraMin: number;
  nocturnosMin: number;
  feriadoMin: number;
  retardoMin: number;
  salidaAnticipadaMin: number;
  incompleta: boolean;
  entrada: Date | null;
  salida: Date | null;
}

const MIN = 60000;
const minutosEntre = (a: Date, b: Date) => Math.max(0, Math.round((b.getTime() - a.getTime()) / MIN));

/**
 * Deja sólo los fichajes vigentes: descarta rechazados y los originales que tienen
 * una corrección posterior (la corrección es un registro nuevo con corrige_id).
 */
export function fichajesVigentes<T extends FichajeHoras>(fichajes: T[]): T[] {
  const corregidos = new Set(fichajes.filter((f) => f.corrige_id).map((f) => f.corrige_id as string));
  return fichajes
    .filter((f) => f.estado !== 'rechazado' && !corregidos.has(f.id))
    .sort((a, b) => a.hora.getTime() - b.hora.getTime());
}

/** Minutos de un tramo [desde, hasta) que caen en la franja nocturna y en feriados. */
export function minutosEspeciales(desde: Date, hasta: Date, cfg: ConfigHoras): { nocturnos: number; feriado: number } {
  const total = minutosEntre(desde, hasta);
  if (total === 0) return { nocturnos: 0, feriado: 0 };
  const ini = hmAMinutos(cfg.nocturnaInicio);
  const fin = hmAMinutos(cfg.nocturnaFin);
  const cruza = ini > fin; // 21:00 → 06:00 cruza medianoche
  const offset = offsetMinutos(desde, cfg.zonaHoraria);
  let nocturnos = 0;
  let feriado = 0;
  let fechaActual = '';
  let esFeriado = false;
  const baseLocal = Math.floor(desde.getTime() / MIN) + offset; // minutos locales "absolutos"
  for (let i = 0; i < total; i++) {
    const minLocalAbs = baseLocal + i;
    const minDelDia = ((minLocalAbs % 1440) + 1440) % 1440;
    if (cruza ? minDelDia >= ini || minDelDia < fin : minDelDia >= ini && minDelDia < fin) nocturnos++;
    if (cfg.feriados.size > 0) {
      if (i === 0 || minDelDia === 0) {
        fechaActual = fechaLocal(new Date((minLocalAbs - offset) * MIN), cfg.zonaHoraria);
        esFeriado = cfg.feriados.has(fechaActual);
      }
      if (esFeriado) feriado++;
    }
  }
  return { nocturnos, feriado };
}

/**
 * Calcula una jornada a partir de sus fichajes vigentes (ordenados) y su turno (si lo hay).
 */
export function calcularJornada(
  fichajes: FichajeHoras[],
  turno: TurnoHoras | null,
  cfg: ConfigHoras,
): ResultadoJornada {
  const fs = [...fichajes].sort((a, b) => a.hora.getTime() - b.hora.getTime());
  const tramos: [Date, Date][] = [];
  let abierto: Date | null = null;
  let pausaDesde: Date | null = null;
  let pausaFichadaMin = 0;
  let pausaFichada = false;
  let entrada: Date | null = null;
  let salida: Date | null = null;

  for (const f of fs) {
    switch (f.tipo) {
      case 'entrada':
        if (!abierto && !pausaDesde) abierto = f.hora;
        entrada ??= f.hora;
        break;
      case 'pausa_inicio':
        if (abierto) {
          tramos.push([abierto, f.hora]);
          abierto = null;
          pausaDesde = f.hora;
        }
        break;
      case 'pausa_fin':
        if (pausaDesde) {
          pausaFichadaMin += minutosEntre(pausaDesde, f.hora);
          pausaFichada = true;
          pausaDesde = null;
          abierto = f.hora;
        }
        break;
      case 'salida':
        if (abierto) {
          tramos.push([abierto, f.hora]);
          abierto = null;
        } else if (pausaDesde) {
          // salió estando en pausa: la pausa termina con la salida
          pausaFichadaMin += minutosEntre(pausaDesde, f.hora);
          pausaFichada = true;
          pausaDesde = null;
        }
        salida = f.hora;
        break;
    }
  }

  const incompleta = entrada !== null && (abierto !== null || pausaDesde !== null || salida === null);

  let brutoMin = 0;
  let nocturnosMin = 0;
  let feriadoMin = 0;
  for (const [a, b] of tramos) {
    brutoMin += minutosEntre(a, b);
    const esp = minutosEspeciales(a, b, cfg);
    nocturnosMin += esp.nocturnos;
    feriadoMin += esp.feriado;
  }

  // Si no se fichó la pausa, se descuenta la pausa planificada del turno
  const pausaPlanificada = !pausaFichada && turno && tramos.length > 0 ? Math.min(turno.pausa_min, brutoMin) : 0;
  const trabajadosMin = Math.max(0, brutoMin - pausaPlanificada);
  nocturnosMin = Math.min(nocturnosMin, trabajadosMin);
  feriadoMin = Math.min(feriadoMin, trabajadosMin);

  const baseMin = turno ? Math.max(0, minutosEntre(turno.inicio, turno.fin) - turno.pausa_min) : cfg.jornadaNormalMin;
  const extraMin = incompleta ? 0 : Math.max(0, trabajadosMin - baseMin);
  const normalesMin = trabajadosMin - extraMin;

  let retardoMin = 0;
  let salidaAnticipadaMin = 0;
  if (turno && entrada) {
    const tarde = Math.round((entrada.getTime() - turno.inicio.getTime()) / MIN);
    retardoMin = tarde > cfg.toleranciaMin ? tarde : 0;
  }
  if (turno && salida && !incompleta) {
    const antes = Math.round((turno.fin.getTime() - salida.getTime()) / MIN);
    salidaAnticipadaMin = antes > 0 ? antes : 0;
  }

  const ref = entrada ?? turno?.inicio ?? fs[0]?.hora ?? new Date();
  return {
    fecha: fechaLocal(ref, cfg.zonaHoraria),
    turnoId: turno?.id ?? null,
    trabajadosMin,
    pausaMin: pausaFichada ? pausaFichadaMin : pausaPlanificada,
    pausaFichada,
    normalesMin,
    extraMin,
    nocturnosMin,
    feriadoMin,
    retardoMin,
    salidaAnticipadaMin,
    incompleta,
    entrada,
    salida,
  };
}

/**
 * Agrupa fichajes vigentes en jornadas: por turno si lo tienen; si no, cada 'entrada'
 * (después de una salida) abre una jornada nueva.
 */
export function agruparJornadas<T extends FichajeHoras>(fichajes: T[]): { turnoId: string | null; fichajes: T[] }[] {
  const vigentes = fichajesVigentes(fichajes);
  const porTurno = new Map<string, T[]>();
  const sueltas: { turnoId: null; fichajes: T[] }[] = [];
  let actual: T[] | null = null;
  for (const f of vigentes) {
    if (f.turno_id) {
      const arr = porTurno.get(f.turno_id) ?? [];
      arr.push(f);
      porTurno.set(f.turno_id, arr);
      continue;
    }
    if (!actual) {
      actual = [f];
      sueltas.push({ turnoId: null, fichajes: actual });
    } else {
      actual.push(f); // incluye "entrada sobre entrada": sigue la misma jornada
    }
    if (f.tipo === 'salida') actual = null;
  }
  return [...[...porTurno.entries()].map(([turnoId, fs]) => ({ turnoId, fichajes: fs })), ...sueltas].sort(
    (a, b) => a.fichajes[0].hora.getTime() - b.fichajes[0].hora.getTime(),
  );
}

export interface ResumenHoras {
  jornadas: number;
  trabajadosMin: number;
  normalesMin: number;
  extraMin: number;
  nocturnosMin: number;
  feriadoMin: number;
  retardoMin: number;
  salidaAnticipadaMin: number;
  incompletas: number;
}

export function resumir(jornadas: ResultadoJornada[]): ResumenHoras {
  const r: ResumenHoras = {
    jornadas: 0, trabajadosMin: 0, normalesMin: 0, extraMin: 0, nocturnosMin: 0,
    feriadoMin: 0, retardoMin: 0, salidaAnticipadaMin: 0, incompletas: 0,
  };
  for (const j of jornadas) {
    r.jornadas += j.trabajadosMin > 0 || j.incompleta ? 1 : 0;
    r.trabajadosMin += j.trabajadosMin;
    r.normalesMin += j.normalesMin;
    r.extraMin += j.extraMin;
    r.nocturnosMin += j.nocturnosMin;
    r.feriadoMin += j.feriadoMin;
    r.retardoMin += j.retardoMin;
    r.salidaAnticipadaMin += j.salidaAnticipadaMin;
    r.incompletas += j.incompleta ? 1 : 0;
  }
  return r;
}

export function formatearMinutos(min: number): string {
  const signo = min < 0 ? '-' : '';
  const m = Math.abs(Math.round(min));
  return `${signo}${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}
