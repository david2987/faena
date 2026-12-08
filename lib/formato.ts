import { fechaLocal, horaLocal } from './domain/tz';

export const TZ_DEFECTO = 'America/Argentina/Buenos_Aires';

export function dinero(n: number | string | null | undefined, moneda = 'ARS'): string {
  const v = Number(n ?? 0);
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency: moneda, maximumFractionDigits: 2 }).format(v);
}

export function numero(n: number | string | null | undefined, dec = 0): string {
  return new Intl.NumberFormat('es-AR', { maximumFractionDigits: dec, minimumFractionDigits: 0 }).format(Number(n ?? 0));
}

export function fechaHora(iso: string | Date | null | undefined, tz = TZ_DEFECTO): string {
  if (!iso) return '—';
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  const [y, m, dd] = fechaLocal(d, tz).split('-');
  return `${dd}/${m}/${y} ${horaLocal(d, tz)}`;
}

export function fecha(iso: string | Date | null | undefined, tz = TZ_DEFECTO): string {
  if (!iso) return '—';
  if (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  }
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  const [y, m, dd] = fechaLocal(d, tz).split('-');
  return `${dd}/${m}/${y}`;
}

export function hora(iso: string | Date | null | undefined, tz = TZ_DEFECTO): string {
  if (!iso) return '—';
  return horaLocal(typeof iso === 'string' ? new Date(iso) : iso, tz);
}

export function hoyLocal(tz = TZ_DEFECTO): string {
  return fechaLocal(new Date(), tz);
}

export const ETIQUETA_ESTADO: Record<string, string> = {
  valido: 'Válido', observado: 'Observado', rechazado: 'Rechazado',
  planificado: 'Planificado', en_curso: 'En curso', completado: 'Completado', ausente: 'Ausente', licencia: 'Licencia', cancelado: 'Cancelado',
  abierta: 'Abierta', cubierta: 'Cubierta', sin_cubrir: 'Sin cubrir', justificada: 'Justificada',
  pendiente: 'Pendiente', aprobada: 'Aprobada', rechazada: 'Rechazada', aprobado: 'Aprobado', parcial: 'Parcial', entregado: 'Entregado', en_camino: 'En camino',
  borrador: 'Borrador', validada: 'Validada', emitida: 'Emitida', recibida: 'Recibida', anulada: 'Anulada',
  abierto: 'Abierto', en_proceso: 'En proceso', resuelto: 'Resuelto', fuera_alcance: 'Fuera de alcance', cerrado: 'Cerrado',
  enviada: 'Enviada', aceptada: 'Aceptada',
  nuevo: 'Nuevo', contactado: 'Contactado', visita: 'Visita', propuesta: 'Propuesta', negociacion: 'Negociación', ganado: 'Ganado', perdido: 'Perdido',
  activo: 'Activo', baja: 'Baja',
};

export const MOTIVOS_FICHAJE: Record<string, string> = {
  fuera_geocerca: 'Fuera de la geocerca',
  gps_impreciso: 'GPS impreciso',
  entrada_sobre_entrada: 'Entrada sobre entrada',
  salida_sin_entrada: 'Salida sin entrada',
  secuencia_invalida: 'Secuencia inválida',
  sin_selfie: 'Sin selfie',
  sin_legajo: 'Sin legajo',
  sin_permiso: 'Sin permiso',
  sin_sitio: 'Sin sitio',
  sin_ubicacion: 'Sin ubicación',
  sin_senal: 'Sin señal',
  sin_senal_fuera_de_ventana: 'Sin señal, fuera de la ventana',
  correccion: 'Corrección',
  sin_qr: 'Sin QR del sitio',
  qr_invalido: 'QR inválido',
  qr_otro_sitio: 'QR de otro sitio (su turno es en otro lugar)',
  selfie_invalida: 'Selfie inválida',
  revision_aprobada: 'Validado por la oficina',
  revision_rechazada: 'Rechazado por la oficina',
  sin_usuario: 'Sin usuario',
};

/** true si es una ruta interna de la app (evita redirigir o enlazar a otro sitio: //x, /\x, https:). */
export const esRutaInterna = (v: unknown): v is string => typeof v === 'string' && /^\/(?![/\\])/.test(v);
