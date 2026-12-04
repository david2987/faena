/**
 * Recibos: lectura de la foto de liquidación que guarda la base (`recibos.contenido`)
 * y reglas de estado. Puro: sin Next ni Supabase.
 */

export type EstadoRecibo = 'borrador' | 'publicado' | 'firmado' | 'observado' | 'aprobado' | 'anulado';

export interface ContenidoRecibo {
  empresa: string;
  moneda: string;
  periodo: { nombre: string; tipo: string; desde: string; hasta: string };
  empleado: { legajo: string; nombre: string; apellido: string; cuil?: string | null; dni?: string | null; puesto?: string | null };
  liquidacion: Record<string, number | string | null>;
}

export interface LineaRecibo { concepto: string; cantidad?: string; importe: number; tipo: 'haber' | 'descuento' }

const num = (v: unknown) => Number(v ?? 0) || 0;
const hs = (min: unknown) => {
  const m = Math.round(num(min));
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} h`;
};

/** Conceptos del detalle, en el orden en que se leen en un recibo. Omite los que están en cero. */
export function lineasRecibo(c: ContenidoRecibo): { lineas: LineaRecibo[]; haberes: number; descuentos: number; total: number } {
  const l = c.liquidacion;
  const modalidad = String(l.modalidad ?? '');
  const basico = modalidad === 'mensual' ? 'Sueldo básico' : modalidad === 'jornal' ? `Jornales (${num(l.jornadas)})` : 'Horas normales';
  const todas: LineaRecibo[] = [
    { concepto: basico, cantidad: modalidad === 'hora' ? hs(l.min_normales) : undefined, importe: num(l.basico), tipo: 'haber' },
    { concepto: 'Horas extra', cantidad: hs(l.min_extra), importe: num(l.importe_extra), tipo: 'haber' },
    { concepto: 'Adicional nocturno', cantidad: hs(l.min_nocturnos), importe: num(l.importe_nocturno), tipo: 'haber' },
    { concepto: 'Feriados trabajados', cantidad: hs(l.min_feriado), importe: num(l.importe_feriado), tipo: 'haber' },
    { concepto: 'Bonos', importe: num(l.bonos), tipo: 'haber' },
    { concepto: 'Descuento por llegadas tarde', cantidad: `${num(l.min_retardo)} min`, importe: num(l.descuento_retardos), tipo: 'descuento' },
    { concepto: 'Descuento por faltas', cantidad: `${num(l.faltas_injustificadas)}`, importe: num(l.descuento_faltas), tipo: 'descuento' },
    { concepto: 'Otros descuentos', importe: num(l.descuentos), tipo: 'descuento' },
  ];
  const lineas = todas.filter((x, i) => i === 0 || x.importe !== 0);
  const haberes = lineas.filter((x) => x.tipo === 'haber').reduce((a, x) => a + x.importe, 0);
  const descuentos = lineas.filter((x) => x.tipo === 'descuento').reduce((a, x) => a + x.importe, 0);
  return { lineas, haberes, descuentos, total: num(l.total) };
}

/** Resumen de horas para mostrar arriba del detalle. */
export function horasRecibo(c: ContenidoRecibo) {
  const l = c.liquidacion;
  return [
    { etiqueta: 'Jornadas', valor: String(num(l.jornadas)) },
    { etiqueta: 'Trabajadas', valor: hs(l.min_trabajados) },
    { etiqueta: 'Extra', valor: hs(l.min_extra) },
    { etiqueta: 'Nocturnas', valor: hs(l.min_nocturnos) },
  ];
}

export const ETIQUETA_RECIBO: Record<EstadoRecibo, string> = {
  borrador: 'Preparado', publicado: 'Para firmar', firmado: 'Firmado conforme', observado: 'Firmado en disconformidad',
  aprobado: 'Aprobado', anulado: 'Anulado',
};

export const puedeFirmar = (estado: string) => estado === 'publicado';
export const puedeAprobar = (estado: string) => estado === 'firmado' || estado === 'observado';
export const puedeReemitir = (estado: string) => estado === 'publicado' || estado === 'firmado' || estado === 'observado';
export const puedeCambiarPdf = (estado: string, firmado: boolean) => !firmado && (estado === 'borrador' || estado === 'publicado');

/** Legajo al principio del nombre de archivo: "D001.pdf", "D001 - Pérez.pdf", "d001_marzo.pdf". */
export function legajoDeArchivo(nombre: string): string | null {
  const m = /^([A-Za-z0-9]+)(?:[\s._-]|$)/.exec(nombre.trim());
  return m ? m[1].toUpperCase() : null;
}

/** Avance de firmas de una tanda de recibos vigentes (sin anulados). */
export function avanceFirmas(estados: string[]) {
  const vig = estados.filter((e) => e !== 'anulado');
  const cuenta = (...es: string[]) => vig.filter((e) => es.includes(e)).length;
  const firmados = cuenta('firmado', 'observado', 'aprobado');
  return {
    total: vig.length, borradores: cuenta('borrador'), pendientes: cuenta('publicado'), firmados,
    disconformes: cuenta('observado'), aprobados: cuenta('aprobado'),
    pct: vig.length - cuenta('borrador') > 0 ? Math.round((100 * firmados) / (vig.length - cuenta('borrador'))) : 0,
  };
}
