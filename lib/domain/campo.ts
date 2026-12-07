/**
 * Identidad de los usuarios de la app de campo (celular + PIN).
 * El email interno es `{celular}.{codigo}@campo.jornix.app`: el código de empresa permite
 * que el mismo celular trabaje para dos empresas. Sin código se obtiene el formato anterior
 * (`{celular}@…`), que se migra solo la primera vez que la persona entra con el código.
 */
export const DOMINIO_CAMPO = 'campo.jornix.app';

export const emailDeCelular = (celular: string, codigoEmpresa?: string) => {
  const cel = celular.replace(/\D/g, '');
  return codigoEmpresa ? `${cel}.${codigoEmpresa.toLowerCase()}@${DOMINIO_CAMPO}` : `${cel}@${DOMINIO_CAMPO}`;
};

/** Celular a partir del email interno de campo (ambos formatos). */
export const celularDeEmail = (email: string) => email.split('@')[0].split('.')[0];

/** Normaliza lo que escribe la persona: mayúsculas, sólo letras y números. */
export const normalizarCodigoEmpresa = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
