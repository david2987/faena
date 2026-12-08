import type { Permiso } from './permisos';
import { diasEntre, sumarDias } from './tz';

/**
 * Catálogo de reportes. Cada reporte declara los permisos que lo habilitan (alcanza con
 * uno): así cada sector ve sólo los suyos. La seguridad real sigue en RLS: los permisos
 * elegidos coinciden con los que dan lectura a las tablas que consulta el reporte.
 */
export type AreaReporte = 'operacion' | 'rrhh' | 'materiales' | 'calidad' | 'comercial' | 'direccion';

export interface DefReporte {
  clave: string;
  titulo: string;
  descripcion: string;
  area: AreaReporte;
  permisos: Permiso[];
  /** admite filtro por sitio */
  porSitio?: boolean;
  /** foto actual: no usa el período */
  sinPeriodo?: boolean;
}

export const AREAS_REPORTE: { clave: AreaReporte; titulo: string }[] = [
  { clave: 'direccion', titulo: 'Dirección' },
  { clave: 'operacion', titulo: 'Operación y asistencia' },
  { clave: 'rrhh', titulo: 'Personal y horas' },
  { clave: 'materiales', titulo: 'Materiales y compras' },
  { clave: 'calidad', titulo: 'Calidad y clientes' },
  { clave: 'comercial', titulo: 'Comercial' },
];

export const REPORTES: DefReporte[] = [
  { clave: 'resumen-sitios', area: 'direccion', titulo: 'Resumen por sitio', permisos: ['reportes.ver'], porSitio: true,
    descripcion: 'Turnos, cobertura, faltas, horas, materiales, recorridos y reclamos de cada sitio.' },

  { clave: 'asistencia-diaria', area: 'operacion', titulo: 'Asistencia día por día', permisos: ['asistencia.ver'], porSitio: true,
    descripcion: 'Turnos, presentes, ausentes y fichajes observados de cada día.' },
  { clave: 'fichajes-observados', area: 'operacion', titulo: 'Fichajes con problemas', permisos: ['asistencia.ver'], porSitio: true,
    descripcion: 'Fichajes observados y rechazados agrupados por motivo (geocerca, GPS, selfie…).' },
  { clave: 'cobertura-faltas', area: 'operacion', titulo: 'Faltas y cobertura por sitio', permisos: ['ausencias.ver'], porSitio: true,
    descripcion: 'Faltas detectadas, cuántas se cubrieron y cuánto se tardó en cubrirlas.' },

  { clave: 'horas-persona', area: 'rrhh', titulo: 'Horas por persona', permisos: ['horas.ver', 'prenomina.ver'], porSitio: true,
    descripcion: 'Horas trabajadas, extra, nocturnas y de feriado de cada persona.' },
  { clave: 'puntualidad', area: 'rrhh', titulo: 'Llegadas tarde y salidas anticipadas', permisos: ['horas.ver'], porSitio: true,
    descripcion: 'Ranking de impuntualidad: cantidad de llegadas tarde, minutos y jornadas sin salida.' },
  { clave: 'ausentismo', area: 'rrhh', titulo: 'Ausentismo por persona', permisos: ['ausencias.ver'], porSitio: true,
    descripcion: 'Faltas (justificadas o no) y días de licencia de cada persona.' },
  { clave: 'recibos-firmas', area: 'rrhh', titulo: 'Firmas de recibos', permisos: ['recibos.gestionar'],
    descripcion: 'Por liquidación: publicados, firmados, en disconformidad, aprobados y demora en firmar.' },
  { clave: 'licencias', area: 'rrhh', titulo: 'Licencias por tipo', permisos: ['ausencias.ver', 'personal.ver'],
    descripcion: 'Solicitudes, aprobadas y días de licencia por tipo (enfermedad, vacaciones…).' },

  { clave: 'mas-pedidos', area: 'materiales', titulo: 'Materiales más pedidos', permisos: ['pedidos.ver'], porSitio: true,
    descripcion: 'Qué se pide más, cuánto se entregó y el cumplimiento de cada material.' },
  { clave: 'pedidos-sitio', area: 'materiales', titulo: 'Pedidos por sitio', permisos: ['pedidos.ver'], porSitio: true,
    descripcion: 'Pedidos por estado, observados, urgentes y tiempo promedio de aprobación.' },
  { clave: 'pedidos-persona', area: 'materiales', titulo: 'Pedidos por persona', permisos: ['pedidos.ver'], porSitio: true,
    descripcion: 'Qué pidió cada persona: pedidos, observados, rechazados, recepciones con diferencias y valorizado.' },
  { clave: 'gasto-servicio', area: 'materiales', titulo: 'Gasto por servicio vs. 3 meses anteriores', permisos: ['stock.ver', 'reportes.ver'], porSitio: true,
    descripcion: 'Cuánto gasta cada servicio en materiales en el período contra su promedio mensual de los 3 meses anteriores.' },
  { clave: 'consumo-materiales', area: 'materiales', titulo: 'Consumo de materiales', permisos: ['stock.ver'], porSitio: true,
    descripcion: 'Cantidades entregadas y valorizadas de cada material.' },
  { clave: 'consumo-sitio', area: 'materiales', titulo: 'Gasto de materiales por sitio', permisos: ['stock.ver'], porSitio: true,
    descripcion: 'Cuánto se consumió en cada sitio y su peso sobre el total.' },
  { clave: 'stock-critico', area: 'materiales', titulo: 'Stock bajo mínimo', permisos: ['stock.ver'], sinPeriodo: true,
    descripcion: 'Materiales con existencia igual o menor al stock mínimo, con costo de reposición.' },
  { clave: 'compras-proveedor', area: 'materiales', titulo: 'Compras por proveedor', permisos: ['compras.gestionar'],
    descripcion: 'Órdenes de compra y montos por proveedor.' },

  { clave: 'reclamos-sitio', area: 'calidad', titulo: 'Reclamos por sitio', permisos: ['reclamos.ver', 'reclamos.gestionar'], porSitio: true,
    descripcion: 'Cantidad, estado y tiempos de primera respuesta y resolución.' },
  { clave: 'recorridos', area: 'calidad', titulo: 'Cumplimiento de recorridos', permisos: ['recorridos.gestionar', 'reportes.ver'], porSitio: true,
    descripcion: 'Recorridos cerrados y porcentaje de cumplimiento por sitio.' },
  { clave: 'checklists', area: 'calidad', titulo: 'Checklists realizados', permisos: ['checklists.gestionar'], porSitio: true,
    descripcion: 'Checklists completados por sitio y plantilla.' },

  { clave: 'embudo', area: 'comercial', titulo: 'Embudo de prospectos', permisos: ['prospectos.gestionar'],
    descripcion: 'Prospectos y valor estimado en cada etapa, y nuevos del período.' },
  { clave: 'cotizaciones', area: 'comercial', titulo: 'Cotizaciones', permisos: ['cotizador.usar'],
    descripcion: 'Cotizaciones por estado, montos y tasa de aceptación.' },
];

export function puedeVerReporte(permisos: ReadonlySet<string>, r: DefReporte): boolean {
  return r.permisos.some((p) => permisos.has(p));
}

export function reportesVisibles(permisos: ReadonlySet<string>): DefReporte[] {
  return REPORTES.filter((r) => puedeVerReporte(permisos, r));
}

/** Permisos que dan acceso a la sección (alguno de los reportes). */
export const PERMISOS_REPORTES: Permiso[] = [...new Set(REPORTES.flatMap((r) => r.permisos))];

export function buscarReporte(clave: string | undefined): DefReporte | undefined {
  return REPORTES.find((r) => r.clave === clave);
}

// ---------- períodos ----------

export interface Periodo { clave: string; label: string; desde: string; hasta: string }

export function periodosRapidos(hoy: string): Periodo[] {
  const [y, m] = hoy.split('-').map(Number);
  const iniMes = `${y}-${String(m).padStart(2, '0')}-01`;
  const finMesAnt = sumarDias(iniMes, -1);
  const iniMesAnt = `${finMesAnt.slice(0, 7)}-01`;
  return [
    { clave: 'hoy', label: 'Hoy', desde: hoy, hasta: hoy },
    { clave: '7d', label: '7 días', desde: sumarDias(hoy, -6), hasta: hoy },
    { clave: '30d', label: '30 días', desde: sumarDias(hoy, -29), hasta: hoy },
    { clave: 'mes', label: 'Este mes', desde: iniMes, hasta: hoy },
    { clave: 'mes-ant', label: 'Mes anterior', desde: iniMesAnt, hasta: finMesAnt },
  ];
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** Normaliza el período pedido: fechas válidas, ordenadas y como mucho 366 días. */
export function normalizarPeriodo(desde: string | undefined, hasta: string | undefined, hoy: string): { desde: string; hasta: string } {
  let h = hasta && YMD.test(hasta) ? hasta : hoy;
  let d = desde && YMD.test(desde) ? desde : sumarDias(h, -29);
  if (d > h) [d, h] = [h, d];
  if (diasEntre(d, h) > 366) d = sumarDias(h, -365); // diasEntre es inclusivo
  return { desde: d, hasta: h };
}

// ---------- agregados ----------

export function pct(parte: number, total: number): number | null {
  return total > 0 ? Math.round((1000 * parte) / total) / 10 : null;
}

export function promedio(valores: number[]): number | null {
  return valores.length ? valores.reduce((a, v) => a + v, 0) / valores.length : null;
}

/** Horas entre dos marcas de tiempo (null si falta alguna o es negativa). */
export function horasEntre(desde: string | null | undefined, hasta: string | null | undefined): number | null {
  if (!desde || !hasta) return null;
  const h = (Date.parse(hasta) - Date.parse(desde)) / 3600000;
  return Number.isFinite(h) && h >= 0 ? h : null;
}

/** Agrupa y acumula en un objeto por clave, preservando el orden de aparición. */
export function agrupar<T, A>(items: T[], clave: (t: T) => string, inicial: (t: T) => A, sumar: (acc: A, t: T) => void): Map<string, A> {
  const m = new Map<string, A>();
  for (const it of items) {
    const k = clave(it);
    let acc = m.get(k);
    if (acc === undefined) {
      acc = inicial(it);
      m.set(k, acc);
    }
    sumar(acc, it);
  }
  return m;
}

/** Días de [desde, hasta] que caen dentro del período [pDesde, pHasta] (fechas YYYY-MM-DD). */
export function diasSolapados(desde: string, hasta: string, pDesde: string, pHasta: string): number {
  const d = desde > pDesde ? desde : pDesde;
  const h = hasta < pHasta ? hasta : pHasta;
  return d > h ? 0 : diasEntre(d, h);
}
