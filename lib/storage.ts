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
  const m = /^data:(image\/\w+);base64,(.+)$/.exec(dataUrl);
  if (!m) throw new Error('Imagen inválida');
  const ext = m[1].split('/')[1];
  const path = `${empresaId}/${carpeta}/${crypto.randomUUID()}.${ext}`;
  const supabase = await createClient();
  const { error } = await supabase.storage.from(BUCKET).upload(path, Buffer.from(m[2], 'base64'), { contentType: m[1] });
  if (error) throw error;
  return path;
}

/** Sube un archivo de un FormData. */
export async function subirArchivo(empresaId: string, carpeta: string, archivo: File | null): Promise<string | null> {
  if (!archivo || archivo.size === 0) return null;
  const ext = (archivo.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
  const path = `${empresaId}/${carpeta}/${crypto.randomUUID()}.${ext}`;
  const supabase = await createClient();
  const { error } = await supabase.storage.from(BUCKET).upload(path, archivo, { contentType: archivo.type || undefined });
  if (error) throw error;
  return path;
}
