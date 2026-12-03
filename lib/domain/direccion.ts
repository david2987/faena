/**
 * Variantes de una dirección para el buscador del mapa (OpenStreetMap no entiende "bis",
 * iniciales como "J." ni abreviaturas comunes). Se prueban en orden hasta que una da resultado.
 */
export function variantesDireccion(dir: string): string[] {
  const base = dir.replace(/\s+/g, ' ').trim();
  if (!base) return [];
  const limpia = base
    .replace(/\b(bis|ter)\b/gi, ' ')
    .replace(/\b(piso|dpto|depto|dto|of|local)\.?\s*[^\s,]+/gi, ' ')
    .replace(/\b(av|avda)\.?\s/gi, 'Avenida ')
    .replace(/\b(gral)\.?\s/gi, 'General ')
    .replace(/\b(dr)\.?\s/gi, 'Doctor ')
    .replace(/(^|[\s,])[A-Za-zÁÉÍÓÚÑáéíóúñ]\.\s*/g, '$1')
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,]+|[\s,]+$/g, '');
  const sinNumero = limpia.replace(/\s\d+[a-z]?\b/gi, '').replace(/\s+/g, ' ').trim();
  const conPais = (s: string) => (/argentina/i.test(s) ? s : `${s}, Argentina`);
  const lista = [base, limpia, conPais(limpia), conPais(sinNumero)];
  return lista.filter((v, i) => v && lista.indexOf(v) === i);
}
