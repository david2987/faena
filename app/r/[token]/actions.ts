'use server';
import { errorDe, type Resultado } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { BUCKET, extensionPermitida } from '@/lib/storage';

const MAX_FOTO = 5 * 1024 * 1024;

/**
 * Alta pública de reclamos desde el QR del sitio (sin login).
 * El límite anti-abuso por hora y las validaciones viven en crear_reclamo_publico.
 * La foto se sube con service role (el visitante es anónimo) y se borra si el alta falla.
 */
export async function enviarReclamoQR(_: Resultado<unknown> | null, fd: FormData): Promise<Resultado<unknown>> {
  const token = String(fd.get('token') ?? '');
  const descripcion = String(fd.get('descripcion') ?? '').trim();
  if (descripcion.length < 5) return { ok: false, error: 'Contanos qué pasó' };
  const supabase = await createClient();
  const foto = fd.get('foto');
  let fotoPath: string | null = null;
  const admin = createAdminClient();
  if (foto instanceof File && foto.size > 0) {
    const ext = extensionPermitida(foto.type, true);
    if (!ext) return { ok: false, error: 'La foto debe ser JPG, PNG, WEBP o HEIC' };
    if (foto.size > MAX_FOTO) return { ok: false, error: 'La foto supera 5 MB' };
    const { data: sitio } = await admin.from('sitios').select('empresa_id').eq('qr_token', token).eq('activo', true).maybeSingle();
    if (!sitio) return { ok: false, error: 'Código QR inválido' };
    fotoPath = `${sitio.empresa_id}/reclamos/${crypto.randomUUID()}.${ext}`;
    const { error } = await admin.storage.from(BUCKET).upload(fotoPath, foto, { contentType: foto.type });
    if (error) return { ok: false, error: 'No se pudo subir la foto' };
  }
  const { data, error } = await supabase.rpc('crear_reclamo_publico', {
    p_token: token, p_descripcion: descripcion, p_ubicacion: String(fd.get('ubicacion') ?? '') || null,
    p_urgencia: String(fd.get('urgencia') ?? 'media'), p_foto_path: fotoPath,
    p_contacto_nombre: String(fd.get('contacto_nombre') ?? '') || null, p_contacto_telefono: String(fd.get('contacto_telefono') ?? '') || null,
  });
  if (error) {
    if (fotoPath) await admin.storage.from(BUCKET).remove([fotoPath]);
    return { ok: false, error: errorDe(error) };
  }
  return { ok: true, mensaje: `¡Gracias! Registramos tu reclamo #${data}.` };
}
