/**
 * Prenómina: importes estimados para el liquidador de sueldos (sin retenciones ni aportes).
 * Modalidades: por hora, por jornal o mensual.
 */
import type { ResumenHoras } from './horas';

export type Modalidad = 'hora' | 'jornal' | 'mensual';
export type TipoPeriodo = 'semanal' | 'quincenal' | 'mensual' | 'libre';

export interface EmpleadoPrenomina {
  id: string;
  modalidad: Modalidad;
  valor_hora: number;
  valor_jornal: number;
  sueldo_mensual: number;
  recargo_extra_pct: number | null;
  recargo_nocturno_pct: number | null;
  recargo_feriado_pct: number | null;
}

export interface ConfigPrenomina {
  recargoExtraPct: number; // def. 50
  recargoNocturnoPct: number; // def. 20
  recargoFeriadoPct: number; // def. 100
  jornadaNormalMin: number; // def. 480
  diasHabilesMes: number; // def. 22 (para valor hora de mensuales)
}

export const CONFIG_PRENOMINA_POR_DEFECTO: ConfigPrenomina = {
  recargoExtraPct: 50,
  recargoNocturnoPct: 20,
  recargoFeriadoPct: 100,
  jornadaNormalMin: 480,
  diasHabilesMes: 22,
};

export interface EntradaItem {
  empleado: EmpleadoPrenomina;
  horas: ResumenHoras;
  /** Faltas sin entrada que NO están cubiertas por licencia paga aprobada */
  faltasInjustificadas: number;
  /** Días calendario del período */
  diasPeriodo: number;
  tipoPeriodo: TipoPeriodo;
  bonos?: number;
  descuentos?: number;
}

export interface ItemPrenomina {
  modalidad: Modalidad;
  valorHora: number;
  basico: number;
  importeExtra: number;
  importeNocturno: number;
  importeFeriado: number;
  descuentoRetardos: number;
  descuentoFaltas: number;
  bonos: number;
  descuentos: number;
  total: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Valor hora efectivo según modalidad. */
export function valorHora(e: EmpleadoPrenomina, cfg: ConfigPrenomina): number {
  const hsJornada = cfg.jornadaNormalMin / 60;
  switch (e.modalidad) {
    case 'hora':
      return e.valor_hora;
    case 'jornal':
      return hsJornada > 0 ? e.valor_jornal / hsJornada : 0;
    case 'mensual':
      return cfg.diasHabilesMes > 0 && hsJornada > 0 ? e.sueldo_mensual / (cfg.diasHabilesMes * hsJornada) : 0;
  }
}

export function calcularItem(entrada: EntradaItem, cfg: ConfigPrenomina = CONFIG_PRENOMINA_POR_DEFECTO): ItemPrenomina {
  const { empleado: e, horas: h } = entrada;
  const vh = valorHora(e, cfg);
  const recExtra = e.recargo_extra_pct ?? cfg.recargoExtraPct;
  const recNoct = e.recargo_nocturno_pct ?? cfg.recargoNocturnoPct;
  const recFer = e.recargo_feriado_pct ?? cfg.recargoFeriadoPct;

  let basico = 0;
  let descuentoRetardos = 0;
  let descuentoFaltas = 0;

  switch (e.modalidad) {
    case 'hora':
      basico = (h.normalesMin / 60) * vh;
      break;
    case 'jornal':
      basico = h.jornadas * e.valor_jornal;
      break;
    case 'mensual': {
      const fraccion = entrada.tipoPeriodo === 'mensual' ? 1 : Math.min(1, entrada.diasPeriodo / 30);
      basico = e.sueldo_mensual * fraccion;
      descuentoRetardos = (h.retardoMin / 60) * vh;
      descuentoFaltas = entrada.faltasInjustificadas * (e.sueldo_mensual / 30);
      break;
    }
  }

  const importeExtra = (h.extraMin / 60) * vh * (1 + recExtra / 100);
  // Adicionales: porcentaje sobre el valor hora de las horas nocturnas / en feriado
  const importeNocturno = (h.nocturnosMin / 60) * vh * (recNoct / 100);
  const importeFeriado = (h.feriadoMin / 60) * vh * (recFer / 100);
  const bonos = entrada.bonos ?? 0;
  const descuentos = entrada.descuentos ?? 0;

  const total =
    basico + importeExtra + importeNocturno + importeFeriado - descuentoRetardos - descuentoFaltas + bonos - descuentos;

  return {
    modalidad: e.modalidad,
    valorHora: r2(vh),
    basico: r2(basico),
    importeExtra: r2(importeExtra),
    importeNocturno: r2(importeNocturno),
    importeFeriado: r2(importeFeriado),
    descuentoRetardos: r2(descuentoRetardos),
    descuentoFaltas: r2(descuentoFaltas),
    bonos: r2(bonos),
    descuentos: r2(descuentos),
    total: r2(total),
  };
}

/** Rango por defecto de un período que contiene `hoyYmd`. */
export function rangoPeriodo(tipo: Exclude<TipoPeriodo, 'libre'>, hoyYmd: string): { desde: string; hasta: string } {
  const [y, m, d] = hoyYmd.split('-').map(Number);
  const pad = (n: number) => String(n).padStart(2, '0');
  const ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate();
  if (tipo === 'mensual') return { desde: `${y}-${pad(m)}-01`, hasta: `${y}-${pad(m)}-${pad(ultimo)}` };
  if (tipo === 'quincenal') {
    return d <= 15
      ? { desde: `${y}-${pad(m)}-01`, hasta: `${y}-${pad(m)}-15` }
      : { desde: `${y}-${pad(m)}-16`, hasta: `${y}-${pad(m)}-${pad(ultimo)}` };
  }
  // semanal: lunes a domingo
  const fecha = new Date(Date.UTC(y, m - 1, d));
  const dow = (fecha.getUTCDay() + 6) % 7;
  const lunes = new Date(fecha.getTime() - dow * 86400000);
  const domingo = new Date(lunes.getTime() + 6 * 86400000);
  const f = (t: Date) => `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
  return { desde: f(lunes), hasta: f(domingo) };
}
