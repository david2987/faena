/**
 * Cotizador paramétrico: salario, cargas, turno, transporte, uniformes y materiales
 * en una sola cuenta. Los parámetros están versionados en cotizador_parametros.
 */

export const SEMANAS_POR_MES = 4.33;

export interface DatosServicio {
  personas: number;
  horasDia: number;
  diasSemana: number; // lunes a viernes
  diasFinde: number; // sábado/domingo por semana
  pctNocturno: number; // % de horas en franja nocturna
  materialesMes: number;
  equiposMes: number;
  otrosMes: number;
}

export interface ParametrosCosto {
  salario_hora: number;
  cargas_sociales_pct: number;
  aguinaldo_vacaciones_pct: number;
  art_seguros_pct: number;
  adicional_nocturno_pct: number;
  adicional_finde_pct: number;
  uniforme_persona_mes: number;
  transporte_dia: number;
  supervision_pct: number;
  estructura_pct: number;
  margen_pct: number; // margen sobre el precio de venta neto
  iva_pct: number;
}

/** Parámetros por defecto, ilustrativos. */
export const PARAMETROS_POR_DEFECTO: ParametrosCosto = {
  salario_hora: 4000,
  cargas_sociales_pct: 27,
  aguinaldo_vacaciones_pct: 13.5,
  art_seguros_pct: 8,
  adicional_nocturno_pct: 20,
  adicional_finde_pct: 50,
  uniforme_persona_mes: 25000,
  transporte_dia: 3000,
  supervision_pct: 6,
  estructura_pct: 10,
  margen_pct: 20,
  iva_pct: 21,
};

export const ETIQUETAS_PARAMETROS: Record<keyof ParametrosCosto, string> = {
  salario_hora: 'Salario por hora',
  cargas_sociales_pct: 'Cargas sociales %',
  aguinaldo_vacaciones_pct: 'Aguinaldo y vacaciones %',
  art_seguros_pct: 'ART y seguros %',
  adicional_nocturno_pct: 'Adicional nocturno %',
  adicional_finde_pct: 'Adicional fin de semana %',
  uniforme_persona_mes: 'Uniforme por persona / mes',
  transporte_dia: 'Transporte por día',
  supervision_pct: 'Supervisión %',
  estructura_pct: 'Gastos de estructura %',
  margen_pct: 'Margen %',
  iva_pct: 'IVA %',
};

export interface ResultadoCotizacion {
  horasMes: number;
  desglose: {
    salariosYAdicionales: number;
    aguinaldoCargasArt: number;
    uniformesYTransporte: number;
    materialesYEquipos: number;
    supervisionYEstructura: number;
    margen: number;
    iva: number;
  };
  costoTotal: number;
  precioNeto: number;
  precioHoraNeto: number;
  totalConIva: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const nn = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);

export function cotizar(d: DatosServicio, p: ParametrosCosto): ResultadoCotizacion {
  const personas = nn(d.personas);
  const horasDia = nn(d.horasDia);
  const diasSem = nn(d.diasSemana);
  const diasFinde = nn(d.diasFinde);

  const diasMes = (diasSem + diasFinde) * SEMANAS_POR_MES;
  const horasMes = personas * horasDia * diasMes;
  const horasFindeMes = personas * horasDia * diasFinde * SEMANAS_POR_MES;
  const horasNocturnasMes = horasMes * (Math.min(100, nn(d.pctNocturno)) / 100);

  const salarios = horasMes * p.salario_hora;
  const adicNocturno = horasNocturnasMes * p.salario_hora * (p.adicional_nocturno_pct / 100);
  const adicFinde = horasFindeMes * p.salario_hora * (p.adicional_finde_pct / 100);
  const salariosYAdicionales = salarios + adicNocturno + adicFinde;

  const aguinaldoCargasArt =
    salariosYAdicionales * ((p.aguinaldo_vacaciones_pct + p.cargas_sociales_pct + p.art_seguros_pct) / 100);
  const uniformesYTransporte = personas * p.uniforme_persona_mes + personas * diasMes * p.transporte_dia;
  const materialesYEquipos = nn(d.materialesMes) + nn(d.equiposMes) + nn(d.otrosMes);

  const costoDirecto = salariosYAdicionales + aguinaldoCargasArt + uniformesYTransporte + materialesYEquipos;
  const supervisionYEstructura = costoDirecto * ((p.supervision_pct + p.estructura_pct) / 100);
  const costoTotal = costoDirecto + supervisionYEstructura;

  const m = Math.min(95, Math.max(0, p.margen_pct)) / 100;
  const precioNeto = costoTotal / (1 - m);
  const margen = precioNeto - costoTotal;
  const iva = precioNeto * (p.iva_pct / 100);

  return {
    horasMes: r2(horasMes),
    desglose: {
      salariosYAdicionales: r2(salariosYAdicionales),
      aguinaldoCargasArt: r2(aguinaldoCargasArt),
      uniformesYTransporte: r2(uniformesYTransporte),
      materialesYEquipos: r2(materialesYEquipos),
      supervisionYEstructura: r2(supervisionYEstructura),
      margen: r2(margen),
      iva: r2(iva),
    },
    costoTotal: r2(costoTotal),
    precioNeto: r2(precioNeto),
    precioHoraNeto: horasMes > 0 ? r2(precioNeto / horasMes) : 0,
    totalConIva: r2(precioNeto + iva),
  };
}

export const DATOS_EJEMPLO: DatosServicio = {
  personas: 3,
  horasDia: 8,
  diasSemana: 5,
  diasFinde: 0,
  pctNocturno: 0,
  materialesMes: 0,
  equiposMes: 0,
  otrosMes: 0,
};
