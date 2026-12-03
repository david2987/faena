/**
 * Reglas de qué se le pide al operario en cada fichaje (espejo de registrar_fichaje).
 *   Entrada : QR del sitio + GPS + selfie
 *   Salida  : QR del sitio + GPS
 *   Pausas  : un botón
 */
export type TipoFichaje = 'entrada' | 'salida' | 'pausa_inicio' | 'pausa_fin';
export type ModoSelfie = 'entrada' | 'todos' | 'nunca';

export const esPausa = (t: TipoFichaje) => t === 'pausa_inicio' || t === 'pausa_fin';

/** Modo de selfie de la empresa; las configuraciones viejas sólo tienen exigir_selfie. */
export function modoSelfie(cfg: { selfie_modo?: string | null; exigir_selfie?: boolean | null }): ModoSelfie {
  if (cfg.selfie_modo === 'entrada' || cfg.selfie_modo === 'todos' || cfg.selfie_modo === 'nunca') return cfg.selfie_modo;
  return cfg.exigir_selfie === false ? 'nunca' : 'entrada';
}

export function pideSelfie(modo: ModoSelfie, tipo: TipoFichaje): boolean {
  if (esPausa(tipo)) return false;
  return modo === 'todos' || (modo === 'entrada' && tipo === 'entrada');
}

/** Las pausas son un botón: no piden ubicación ni QR. */
export const pideUbicacion = (tipo: TipoFichaje) => !esPausa(tipo);
