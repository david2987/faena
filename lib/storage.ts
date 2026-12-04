import 'server-only';
import { createClient } from './supabase/server';

export const BUCKET = 'evidencias';

/** URLs firmadas de 1 hora para mostrar evidencias privadas. */
export async function urlsFirmadas(paths: (string | null | undefined)[]): Promise<Record<string, string>> {
  const validos = [...new Set(paths.filter((p): p is string => !!p))];
  if (validos.length === 0) return {};
  const supabase = await createClient();
  const { data } = await supabase.storage.from(BUCKET).createSignedUrls(validos, 3600);
  const out: Record<string, string> = {};
  for (const d of data ?? []) if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
  return out;
}

/** Sube un data URL (p. ej. una firma) y devuelve la ruta en el bucket. */
export async function subirDataUrl(empresaId: string, carpeta: string, dataUrl: string): Promise<string> {
  const m = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(dataUrl);
  if (!m) throw new Error('Imagen inválida');
  const ext = m[1].split('/')[1];
  const path = `${empresaId}/${carpeta}/${crypto.randomUUID()}.${ext}`;
  const supabase = await createClient();
  const { error } = await supabase.storage.from(BUCKET).upload(path, Buffer.from(m[2], 'base64'), { contentType: m[1] });
  if (error) throw error;
  return path;
}

/** Tipos aceptados para evidencias: fotos y PDF (nada que el navegador pueda ejecutar). */
const TIPOS: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif',
  'application/pdf': 'pdf',
};
export const MAX_ARCHIVO = 10 * 1024 * 1024;

/** Extensión segura para un tipo de archivo, o null si no está permitido. */
export function extensionPermitida(tipo: string, soloImagen = false): string | null {
  const ext = TIPOS[tipo.toLowerCase()];
  if (!ext || (soloImagen && ext === 'pdf')) return null;
  return ext;
}

/** Sube un archivo de un FormData. Sólo fotos o PDF de hasta 10 MB. */
export async function subirArchivo(empresaId: string, carpeta: string, archivo: File | null, soloImagen = false): Promise<string | null> {
  if (!archivo || archivo.size === 0) return null;
  const ext = extensionPermitida(archivo.type, soloImagen);
  if (!ext) throw new Error(soloImagen ? 'El archivo debe ser una foto (JPG, PNG, WEBP o HEIC)' : 'El archivo debe ser una foto o un PDF');
  if (archivo.size > MAX_ARCHIVO) throw new Error('El archivo supera 10 MB');
  const path = `${empresaId}/${carpeta}/${crypto.randomUUID()}.${ext}`;
  const supabase = await createClient();
  const { error } = await supabase.storage.from(BUCKET).upload(path, archivo, { contentType: archivo.type });
  if (error) throw error;
  return path;
}
