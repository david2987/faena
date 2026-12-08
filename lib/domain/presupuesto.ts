/**
 * Presupuesto por trabajo: segunda opción del cotizador, de monto cerrado.
 * El usuario elige el tipo de trabajo, carga el monto final y si va "+ IVA";
 * el documento (propuesta de servicio) se arma con textos sugeridos editables.
 * Lógica pura (sin Next ni Supabase).
 */

export const TIPOS_PRESUPUESTO = {
  final_obra: 'Final de obra',
  limpieza_profunda: 'Limpieza profunda',
  por_hora: 'Limpieza por hora',
} as const;
export type TipoPresupuesto = keyof typeof TIPOS_PRESUPUESTO;

export const INMUEBLES = {
  casa: 'Casa',
  departamento: 'Departamento',
  galpon: 'Galpón',
} as const;
export type Inmueble = keyof typeof INMUEBLES;

export const ALICUOTA_IVA = 0.21;

export interface DatosPresupuesto {
  tipo: TipoPresupuesto;
  /** Final de obra y limpieza profunda. */
  inmueble?: Inmueble;
  /** Personas asignadas (obligatorio en limpieza por hora). */
  personas?: number;
  /** Horas aproximadas por persona (obligatorio en limpieza por hora). */
  horas?: number;
  /** Monto final que carga el usuario. */
  monto: number;
  /** true: al monto se le suma el 21 % de IVA. */
  masIva: boolean;
}

export interface TotalesPresupuesto {
  importe: number;
  iva: number;
  total: number;
}

const redondear = (n: number) => Math.round(n * 100) / 100;

export function totalesPresupuesto(d: Pick<DatosPresupuesto, 'monto' | 'masIva'>): TotalesPresupuesto {
  const importe = redondear(Math.max(0, d.monto || 0));
  const iva = d.masIva ? redondear(importe * ALICUOTA_IVA) : 0;
  return { importe, iva, total: redondear(importe + iva) };
}

const usaInmueble = (tipo: TipoPresupuesto) => tipo !== 'por_hora';

/** Título del servicio, ej. "Final de obra · Departamento". */
export function tituloPresupuesto(d: Pick<DatosPresupuesto, 'tipo' | 'inmueble'>): string {
  const base = TIPOS_PRESUPUESTO[d.tipo];
  return usaInmueble(d.tipo) && d.inmueble ? `${base} · ${INMUEBLES[d.inmueble]}` : base;
}

/** "2 operarios · 3 hs cada uno (6 hs totales)"; vacío si no hay personas u horas. */
export function personalAsignado(personas = 0, horas = 0): string {
  if (personas <= 0) return '';
  const quien = personas === 1 ? '1 operario' : `${personas} operarios`;
  if (horas <= 0) return quien;
  const hs = `${numeroCorto(horas)} hs`;
  return personas === 1 ? `${quien} · ${hs}` : `${quien} · ${hs} cada uno (${numeroCorto(personas * horas)} hs totales)`;
}

const numeroCorto = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');

const ARTICULO: Record<Inmueble, string> = { casa: 'a la vivienda', departamento: 'al departamento', galpon: 'al galpón' };


/** Párrafo de presentación sugerido. */
export function introduccionSugerida(d: Pick<DatosPresupuesto, 'tipo' | 'inmueble'>, lugar: string): string {
  const donde = lugar.trim() ? ` ubicado en ${lugar.trim()}` : '';
  if (d.tipo === 'por_hora') {
    return `Tenemos el agrado de presentar nuestra propuesta de servicio de limpieza por hora${donde ? ` para el inmueble${donde}` : ''}, con personal capacitado y la carga horaria detallada a continuación.`;
  }
  if (d.tipo === 'final_obra') {
    const propiedad = d.inmueble === 'galpon' ? 'al galpón' : d.inmueble === 'departamento' ? 'al departamento' : 'a la propiedad';
    const ubicacion = lugar.trim() ? ` ${d.inmueble === 'galpon' || d.inmueble === 'departamento' ? 'ubicado' : 'ubicada'} en ${lugar.trim()}` : '';
    return `Tenemos el agrado de presentar nuestra propuesta de servicio de limpieza correspondiente ${propiedad}${ubicacion}, diseñada para realizar el acondicionamiento integral previo a su entrega y utilización, garantizando un entorno limpio, desinfectado, libre de polvillo y apto para el desarrollo de las actividades habituales.`;
  }
  return `Tenemos el agrado de presentar nuestra propuesta de servicio de limpieza profunda correspondiente ${ARTICULO[d.inmueble ?? 'casa']}${donde}, diseñada para realizar el acondicionamiento integral del lugar.`;
}

/** Tareas sugeridas por tipo e inmueble (una por viñeta; el usuario las puede editar). */
export function alcanceSugerido(d: Pick<DatosPresupuesto, 'tipo' | 'inmueble'>): string[] {
  const inm = d.inmueble ?? 'casa';
  if (d.tipo === 'por_hora') {
    return [
      'Tareas de limpieza general según las indicaciones del cliente, dentro de las horas contratadas.',
      'Pisos, baños, cocina, vidrios al alcance y superficies en general.',
      'Demás tareas que el cliente indique, sujetas al tiempo disponible.',
    ];
  }
  if (d.tipo === 'final_obra') {
    const comunes = [
      'Tareas generales: aspirado y despolvado integral de paredes, luminarias, zócalos y tomas/llaves de luz. Remoción de restos de pintura, enduido, adhesivos y polvo fino en todas las superficies.',
      'Aberturas, ventanas y marcos: limpieza de vidrios, marcos, contramarcos, rieles y persianas. Retiro de etiquetas, stickers y films protectores sin dañar perfiles ni cristales.',
    ];
    if (inm === 'galpon') {
      return [
        'Limpieza completa del galpón retirando polvillo y restos de obra; desincrustado de materiales de construcción, pintura y pastina.',
        'Pisos: limpieza con máquina rotativa con paños 3M y productos desincrustantes profesionales.',
        'Entrepiso, oficinas, vestuarios y baño de servicio: limpieza y desinfección.',
        'Aberturas, portones y vidrios: retiro de etiquetas, films y restos de obra.',
        'Demás áreas pertenecientes al lugar.',
      ];
    }
    return [
      ...comunes,
      'Dormitorios y espacios de guardado: aspirado y limpieza de frentes e interiores de placares, cajoneras y estantes. Limpieza de puertas interiores y herrajes.',
      'Cocina: limpieza de mesadas, bajo mesada, alacenas y revestimientos.',
      'Sanitarios: limpieza, desinfección profunda y sanitización de artefactos, bachas, griferías, revestimientos, mamparas y espejos. Remoción de restos de pastina, cemento o mezcla de obra.',
      'Pisos interiores: aspirado de obra y trapeado húmedo.',
      inm === 'departamento' ? 'Balcón y vidrios que dan al exterior.' : 'Galerías, patios y vidrios que dan al exterior.',
      'Demás áreas pertenecientes al lugar.',
    ];
  }
  if (inm === 'galpon') {
    return [
      'Limpieza completa del galpón retirando polvillo y grasitud de paredes y suelos.',
      'Hidrolavado de paredes laterales y suelo con hidrolavadora industrial acorde al servicio.',
      'Estanterías, portones, estructuras y superficies al alcance.',
      'Oficinas, entrepiso, vestuarios y sanitarios: limpieza y desinfección profunda.',
      'Demás áreas pertenecientes al lugar.',
    ];
  }
  return [
    'Cocina: bajo mesada, alacenas, horno, anafe y cerámicos de pared.',
    'Baños: sanitarios, grifería, paredes, mamparas y espejos.',
    'Dormitorios y ambientes: placares, muebles, zócalos, puertas y herrajes.',
    'Aberturas, ventanas y vidrios.',
    inm === 'departamento' ? 'Balcón.' : 'Galerías y patios.',
    'Pisos: lavado y secado.',
    'Demás detalles pertenecientes al lugar.',
  ];
}

/** Lo que incluye el servicio; en galpones suma el equipamiento habitual de cada trabajo. */
export function serviciosIncluidos(empresa: string, d: Pick<DatosPresupuesto, 'tipo' | 'inmueble'>): string[] {
  const base = [
    `Personal en relación de dependencia cubierto por ${empresa.toUpperCase()} con el seguro correspondiente para realizar el servicio.`,
    'Supervisor a cargo del servicio.',
    'Uniformes y elementos de seguridad del personal.',
    'Materiales e implementos profesionales de limpieza.',
    'Coordinación operativa y seguimiento del trabajo.',
  ];
  if (d.tipo !== 'por_hora' && d.inmueble === 'galpon') {
    return d.tipo === 'final_obra'
      ? [...base, 'Máquina rotativa para limpieza de pisos con paños 3M y productos desincrustantes profesionales.',
        'Cera profesional de alto tránsito para pisos de cemento alisado.']
      : [...base, 'Hidrolavadora industrial acorde al servicio.', 'Alquiler de andamios incluido (trabajo en altura con arnés).'];
  }
  if (d.tipo === 'final_obra') return [...base, 'Maquinaria correspondiente: máquina rotativa turbión y aspiradora industrial.'];
  return [...base, 'Maquinaria necesaria para realizar el servicio.'];
}

/** Viñetas desde un texto con una tarea por línea (ignora líneas vacías y viñetas tipeadas). */
export function lineas(texto: string): string[] {
  return texto.split('\n').map((l) => l.replace(/^\s*[-•*o]\s+/, '').trim()).filter(Boolean);
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** "2026-12-01" → "1 de diciembre de 2026". */
export function fechaLarga(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return `${d} de ${MESES[m - 1]} de ${y}`;
}

const UNIDADES = ['cero', 'un', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince',
  'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiún', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis',
  'veintisiete', 'veintiocho', 'veintinueve', 'treinta'];

/** Plazo de validez como en la propuesta: "cinco (5) días corridos". */
export function validezEnLetras(dias: number): string {
  const n = Math.max(1, Math.round(dias));
  const letras = n <= 30 ? UNIDADES[n] : String(n);
  return `${letras} (${n}) ${n === 1 ? 'día corrido' : 'días corridos'}`;
}

// ---------------------------------------------------------------------------
// Propuesta armada: el mismo contenido para la vista en pantalla y para el PDF.
// ---------------------------------------------------------------------------

/** Nombre del servicio como va en la propuesta. */
const SERVICIO_DOC: Record<TipoPresupuesto, string> = {
  final_obra: 'Limpieza final de obras',
  limpieza_profunda: 'Limpieza profunda',
  por_hora: 'Limpieza por hora',
};

export interface EntradaPropuesta extends DatosPresupuesto {
  empresa: { nombre: string; direccion: string; telefono: string; email: string };
  moneda: string;
  cliente: string;
  direccion: string;
  localidad: string;
  /** YYYY-MM-DD */
  fecha: string;
  validezDias: number;
  tiempo: string;
  modalidad: string;
  formaPago: string;
  anticipoPct: number;
  valorHora: number;
  /** Textos editados por el usuario; null = el sugerido. */
  intro: string | null;
  alcance: string | null;
  incluye: string | null;
}

export interface Propuesta {
  servicio: string;
  inmueble: string | null;
  portada: string[];
  barraServicio: string;
  lugarYFecha: string;
  att: string;
  intro: string;
  detalle: [string, string][];
  alcance: string[];
  incluye: string[];
  total: string;
  desgloseIva: string | null;
  notaPrecio: string;
  horaAdicional: string | null;
  condiciones: string[];
  pie: string[];
  nombreArchivo: string;
}

/** Monto sin centavos cuando son cero: "$ 1.260.000". */
export function monedaDoc(n: number, moneda = 'ARS'): string {
  const entero = Math.round(n * 100) % 100 === 0;
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency: moneda, minimumFractionDigits: entero ? 0 : 2, maximumFractionDigits: 2 }).format(n);
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function armarPropuesta(e: EntradaPropuesta): Propuesta {
  const porHora = e.tipo === 'por_hora';
  const t = totalesPresupuesto(e);
  const servicio = SERVICIO_DOC[e.tipo];
  const lugar = [e.direccion.trim(), e.localidad.trim()].filter(Boolean).join(', ');
  const fecha = fechaLarga(e.fecha);
  const personal = personalAsignado(e.personas, e.horas) || 'Equipo operativo de limpieza + Supervisor a cargo';
  const tiempo = porHora && (e.horas ?? 0) > 0 && e.tiempo === '1 día de trabajo' ? `${numeroCorto(e.horas ?? 0)} hs aproximadas` : e.tiempo;
  const detalle: [string, string][] = ([
    ['Tipo de servicio', porHora ? servicio : `${servicio} – ${INMUEBLES[e.inmueble ?? 'casa']}`],
    ['Tiempo estimado', tiempo],
    ['Personal asignado', personal],
    ['Modalidad', e.modalidad],
    ['Forma de pago', e.formaPago],
  ] as [string, string][]).filter(([, v]) => v.trim() !== '');
  const condiciones = [
    ...(e.anticipoPct > 0 ? [
      `Para confirmar la reserva operativa del servicio deberá abonarse el ${e.anticipoPct}% del valor total presupuestado en concepto de reserva de fecha y asignación de personal.`,
      'El saldo restante será cancelado al finalizar las tareas operativas.',
    ] : []),
    `El presente presupuesto posee una validez de ${validezEnLetras(e.validezDias)} a partir de la fecha de emisión.`,
  ];
  const cliente = e.cliente.trim();
  return {
    servicio,
    inmueble: porHora ? null : INMUEBLES[e.inmueble ?? 'casa'],
    portada: [
      ...(e.direccion.trim() ? [`Dirección: ${e.direccion.trim()}`] : []),
      ...(e.localidad.trim() ? [`Localidad: ${e.localidad.trim()}`] : []),
      `Fecha: ${fecha}`,
    ],
    barraServicio: porHora ? 'Servicio de limpieza por hora' : `Servicio integral de ${servicio.toLowerCase()}`,
    lugarYFecha: `${e.localidad.trim() ? `${capital(e.localidad.trim())}, ` : ''}${fecha}.-`,
    att: cliente || '______________________',
    intro: (e.intro ?? introduccionSugerida(e, lugar)).trim(),
    detalle,
    alcance: lineas(e.alcance ?? alcanceSugerido(e).join('\n')),
    incluye: lineas(e.incluye ?? serviciosIncluidos(e.empresa.nombre, e).join('\n')),
    total: monedaDoc(t.total, e.moneda),
    desgloseIva: e.masIva ? `${monedaDoc(t.importe, e.moneda)} + IVA (${ALICUOTA_IVA * 100}%) ${monedaDoc(t.iva, e.moneda)} · IVA incluido` : null,
    notaPrecio: e.masIva ? 'Total con IVA incluido' : 'Precio final',
    horaAdicional: e.valorHora > 0 ? monedaDoc(e.valorHora, e.moneda) : null,
    condiciones,
    pie: [e.empresa.nombre.toUpperCase(), e.empresa.direccion, e.empresa.telefono, e.empresa.email].map((x) => x.trim()).filter(Boolean),
    nombreArchivo: `Presupuesto ${servicio}${cliente ? ` - ${cliente}` : ''}.pdf`.replace(/[\\/:*?"<>|]+/g, ''),
  };
}
