/**
 * Esquemas zod comunes para validar el FormData de las Server Actions.
 * La base vuelve a verificar todo (RLS y funciones SQL); esto da errores claros
 * y corta antes la entrada malformada.
 */
import { z } from 'zod';
import { esRutaInterna } from './formato';

/** Identificador de registro (uuid). */
export const id = (error = 'Identificador inválido') => z.guid({ error });

/** uuid opcional: vacío o ausente → null. */
export const idOpc = (error = 'Identificador inválido') =>
  z.union([z.literal(''), z.guid({ error })]).optional().transform((v) => v || null);

/** Texto obligatorio (recortado, no vacío). */
export const texto = (error: string, max = 2000) =>
  z.string({ error }).trim().min(1, { error }).max(max, { error: `Máximo ${max} caracteres` });

/** Texto libre opcional: ausente → '' (recortado). */
export const textoLibre = (max = 5000) =>
  z.string().max(max, { error: `Máximo ${max} caracteres` }).optional().transform((v) => (v ?? '').trim());

/** Texto opcional: vacío o ausente → null. */
export const textoOpc = (max = 5000) => textoLibre(max).transform((v) => v || null);

export const fecha = (error = 'Fecha inválida') => z.string({ error }).regex(/^\d{4}-\d{2}-\d{2}$/, { error });

/** Fecha opcional: vacía o ausente → null. */
export const fechaOpc = (error = 'Fecha inválida') =>
  z.union([z.literal(''), fecha(error)]).optional().transform((v) => v || null);

export const hora = (error = 'Hora inválida') => z.string({ error }).regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error });

/** Número finito y no negativo; vacío o ausente → 0. */
export const numero = (error = 'Número inválido') =>
  z.preprocess(
    (v) => (v === '' || v == null ? 0 : v),
    z.coerce.number({ error }).refine(Number.isFinite, { error }).min(0, { error: 'No puede ser negativo' }),
  );

/** Entero no negativo opcional; vacío o ausente → null (p. ej. "sin límite"). */
export const enteroOpc = (error = 'Número inválido') =>
  z.preprocess(
    (v) => (v === '' || v == null ? null : v),
    z.coerce.number({ error }).int({ error }).min(0, { error: 'No puede ser negativo' }).nullable(),
  );

/** Ruta interna de la app (evita redirecciones a otros sitios). */
export const rutaInterna = (porDefecto?: string) => {
  const r = z.string().refine((v) => esRutaInterna(v), { error: 'Ruta inválida' });
  return porDefecto ? r.optional().transform((v) => v || porDefecto) : r;
};

export type Lectura<T> = { ok: true; data: T } | { ok: false; error: string };

/** Valida los campos simples del FormData contra un esquema. */
export function leer<S extends z.ZodType>(esquema: S, fd: FormData): Lectura<z.output<S>> {
  const r = esquema.safeParse(Object.fromEntries(fd));
  return r.success ? { ok: true, data: r.data } : { ok: false, error: r.error.issues[0]?.message ?? 'Datos inválidos' };
}

/** Lista de uuids de un campo repetido (checkboxes, selects múltiples). */
export function idsDe(fd: FormData, campo: string): Lectura<string[]> {
  const r = z.array(z.guid()).safeParse(fd.getAll(campo).map(String));
  return r.success ? { ok: true, data: r.data } : { ok: false, error: 'Identificador inválido' };
}

/** Ítems con la forma `<prefijo><uuid> = cantidad`; valida uuid y cantidad ≥ 0. */
export function itemsConPrefijo(fd: FormData, prefijo: string): Lectura<{ id: string; valor: number }[]> {
  const out: { id: string; valor: number }[] = [];
  for (const [k, v] of fd.entries()) {
    if (!k.startsWith(prefijo)) continue;
    const idOk = z.guid().safeParse(k.slice(prefijo.length));
    const valor = numero().safeParse(v);
    if (!idOk.success || !valor.success) return { ok: false, error: 'Cantidad inválida en un ítem' };
    out.push({ id: idOk.data, valor: valor.data });
  }
  return { ok: true, data: out };
}
