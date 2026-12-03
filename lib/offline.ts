'use client';
/**
 * Cola sin conexión de la app de campo (IndexedDB).
 * Fichajes, checklists y pedidos se guardan con la hora real del dispositivo y se envían
 * solos al volver la conexión. Cada operación lleva un id_local para que el servidor
 * descarte reenvíos (idempotencia).
 */
import { getSupabase } from './supabase/client';

export type TipoOperacion = 'fichaje' | 'checklist' | 'pedido';

export interface Operacion {
  id: string; // id_local
  tipo: TipoOperacion;
  creada: string; // ISO, hora del dispositivo
  payload: Record<string, unknown>;
  archivos: Record<string, Blob>; // clave → blob a subir
  intentos: number;
  error?: string;
}

const DB = 'jornix-campo';
const STORE = 'cola';

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, mal) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => ok(req.result);
    req.onerror = () => mal(req.error);
  });
}

async function tx<T>(modo: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await abrir();
  return new Promise((ok, mal) => {
    const r = fn(db.transaction(STORE, modo).objectStore(STORE));
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error);
  });
}

export const encolar = (op: Operacion) => tx('readwrite', (s) => s.put(op));
export const listarCola = () => tx<Operacion[]>('readonly', (s) => s.getAll() as IDBRequest<Operacion[]>);
const quitar = (id: string) => tx('readwrite', (s) => s.delete(id));

export function nuevoIdLocal() {
  return crypto.randomUUID();
}

async function subir(empresaId: string, carpeta: string, nombre: string, blob: Blob): Promise<string> {
  const path = `${empresaId}/${carpeta}/${nombre}.jpg`;
  const { error } = await getSupabase().storage.from('evidencias').upload(path, blob, { contentType: 'image/jpeg', upsert: true });
  if (error) throw error;
  return path;
}

/** Ejecuta una operación contra Supabase. `sinSenal` = se había encolado offline. */
export async function ejecutar(op: Operacion, empresaId: string, sinSenal: boolean): Promise<unknown> {
  const sb = getSupabase();
  if (op.tipo === 'fichaje') {
    const selfie = op.archivos.selfie ? await subir(empresaId, 'selfies', op.id, op.archivos.selfie) : null;
    const { data, error } = await sb.rpc('registrar_fichaje', {
      p_tipo: op.payload.tipo, p_lat: op.payload.lat, p_lng: op.payload.lng, p_precision: op.payload.precision,
      p_selfie_path: selfie, p_hora_dispositivo: sinSenal ? op.creada : null, p_sin_senal: sinSenal, p_id_local: op.id,
      p_qr_token: (op.payload.qr as string | undefined) ?? null,
    });
    if (error) throw error;
    return data;
  }
  if (op.tipo === 'checklist') {
    const respuestas = op.payload.respuestas as { tarea_id: string; hecho: boolean; observacion?: string; foto_path?: string | null }[];
    for (const r of respuestas) {
      const b = op.archivos[r.tarea_id];
      if (b) r.foto_path = await subir(empresaId, 'tareas', `${op.id}-${r.tarea_id}`, b);
    }
    const { data, error } = await sb.rpc('registrar_checklist', { p_plantilla: op.payload.plantilla_id, p_sitio: op.payload.sitio_id, p_respuestas: respuestas, p_id_local: op.id });
    if (error) throw error;
    return data;
  }
  if (op.tipo === 'pedido') {
    const { data, error } = await sb.rpc('crear_pedido', {
      p_sitio: op.payload.sitio_id, p_prioridad: op.payload.prioridad, p_fecha: op.payload.fecha || null,
      p_observaciones: op.payload.observaciones || null, p_items: op.payload.items, p_id_local: op.id,
    });
    if (error) throw error;
    return data;
  }
  throw new Error('Operación desconocida');
}

const esErrorDeRed = (e: unknown) =>
  !navigator.onLine || (e instanceof TypeError) || /fetch|network|Failed to fetch|Load failed/i.test(String((e as Error)?.message ?? e));

/**
 * Intenta en línea; si no hay red, encola. Devuelve el resultado del servidor o `{ encolado: true }`.
 */
export async function enviarOEncolar(op: Operacion, empresaId: string): Promise<{ encolado: true } | { encolado: false; data: unknown }> {
  if (!navigator.onLine) {
    await encolar(op);
    return { encolado: true };
  }
  try {
    return { encolado: false, data: await ejecutar(op, empresaId, false) };
  } catch (e) {
    if (esErrorDeRed(e)) {
      await encolar(op);
      return { encolado: true };
    }
    throw e;
  }
}

let sincronizando = false;
/** Envía todo lo pendiente. Los errores de negocio quedan registrados en la operación. */
export async function sincronizar(empresaId: string): Promise<{ enviadas: number; pendientes: number }> {
  if (sincronizando || !navigator.onLine) return { enviadas: 0, pendientes: (await listarCola()).length };
  sincronizando = true;
  let enviadas = 0;
  try {
    for (const op of await listarCola()) {
      try {
        await ejecutar(op, empresaId, true);
        await quitar(op.id);
        enviadas++;
      } catch (e) {
        if (esErrorDeRed(e)) break;
        await encolar({ ...op, intentos: op.intentos + 1, error: String((e as Error)?.message ?? e) });
        if (op.intentos + 1 >= 5) await quitar(op.id); // descartar tras 5 rechazos del servidor
      }
    }
  } finally {
    sincronizando = false;
  }
  return { enviadas, pendientes: (await listarCola()).length };
}
