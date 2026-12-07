import 'server-only';
import { createHash } from 'node:crypto';
import { createClient as clienteSinSesion } from '@supabase/supabase-js';
import { claveCampo } from './acceso';
import { celularDeEmail, DOMINIO_CAMPO } from './auth';
import { BUCKET } from './storage';
import { createAdminClient } from './supabase/admin';
import { createClient } from './supabase/server';

export const sha256Hex = (datos: ArrayBuffer | Buffer) => createHash('sha256').update(Buffer.from(datos as ArrayBuffer)).digest('hex');

/**
 * URLs firmadas (1 h) de PDFs y firmas de recibos. Se firman con service role porque el
 * empleado no es dueño del PDF que subió RRHH: por eso SÓLO se aceptan rutas de recibos
 * que el usuario ya pudo leer por RLS (se vuelven a consultar acá con su sesión).
 */
export async function urlsDeRecibos(ids: string[]): Promise<Record<string, { pdf?: string; firma?: string }>> {
  if (ids.length === 0) return {};
  const supabase = await createClient();
  const { data } = await supabase.from('recibos').select('id, pdf_path, firma_path').in('id', ids);
  const rutas = (data ?? []).flatMap((r) => [r.pdf_path, r.firma_path]).filter((p): p is string => !!p);
  if (rutas.length === 0) return {};
  const { data: firmadas } = await createAdminClient().storage.from(BUCKET).createSignedUrls(rutas, 3600);
  const url = new Map((firmadas ?? []).map((f) => [f.path, f.signedUrl]));
  return Object.fromEntries((data ?? []).map((r) => [r.id, {
    pdf: r.pdf_path ? url.get(r.pdf_path) ?? undefined : undefined,
    firma: r.firma_path ? url.get(r.firma_path) ?? undefined : undefined,
  }]));
}

/**
 * Verifica el PIN del usuario de campo logueado sin tocar su sesión (cliente aparte,
 * sin cookies). Acepta la contraseña derivada y, por compatibilidad, el PIN crudo.
 */
export async function pinCorrecto(pin: string): Promise<boolean> {
  if (!/^\d{6}$/.test(pin)) return false;
  const { data } = await (await createClient()).auth.getUser();
  const email = data.user?.email ?? '';
  if (!email.endsWith(`@${DOMINIO_CAMPO}`)) return false;
  const celular = celularDeEmail(email);
  const sb = clienteSinSesion(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  for (const password of [claveCampo(celular, pin), pin]) {
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (!error) {
      await sb.auth.signOut({ scope: 'local' });
      return true;
    }
  }
  return false;
}
