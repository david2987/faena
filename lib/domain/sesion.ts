/**
 * Corte de sesión por inactividad en la app de campo (/campo), pensada para celulares
 * compartidos. Se lleva la hora del último uso en una cookie propia; el middleware la
 * actualiza en cada request con sesión y, si en /campo pasó más del límite, cierra la sesión.
 */

export const COOKIE_ULTIMO_USO = 'jx_ultimo_uso';

/** Horas sin uso tras las que se cierra la sesión en /campo. */
export const LIMITE_INACTIVIDAD_MS = 12 * 60 * 60 * 1000;

/** No se reescribe la cookie en cada request: alcanza con hacerlo cada 5 minutos. */
export const REFRESCO_ULTIMO_USO_MS = 5 * 60 * 1000;

/** La cookie dura un poco más que el límite para que el corte se pueda detectar. */
export const MAX_AGE_ULTIMO_USO_S = Math.ceil((LIMITE_INACTIVIDAD_MS * 2) / 1000);

export function leerUltimoUso(valor: string | undefined | null): number | null {
  if (!valor || !/^\d{1,15}$/.test(valor)) return null;
  return Number(valor);
}

export function aplicaCorteInactividad(path: string): boolean {
  return (path === '/campo' || path.startsWith('/campo/')) && !path.startsWith('/campo/login');
}

/**
 * Vencida si pasó más del límite desde el último uso registrado. Sin registro (sesiones
 * anteriores a este control, o cookie borrada) no se corta: se empieza a contar desde ahora.
 */
export function sesionInactivaVencida(ultimoUso: number | null, ahora: number): boolean {
  return ultimoUso !== null && ahora - ultimoUso > LIMITE_INACTIVIDAD_MS;
}

export function debeRefrescarUltimoUso(ultimoUso: number | null, ahora: number): boolean {
  return ultimoUso === null || ahora - ultimoUso >= REFRESCO_ULTIMO_USO_MS || ultimoUso > ahora;
}
