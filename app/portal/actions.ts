'use server';
import { revalidatePath } from 'next/cache';
import { errorDe, requirePerfil, type Resultado } from '@/lib/auth';
import { subirArchivo } from '@/lib/storage';
import { createClient } from '@/lib/supabase/server';

type R = Resultado<unknown>;

export async function crearReclamoPortal(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePerfil('portal');
  if (!perfil.cliente_id) return { ok: false, error: 'Usuario sin cliente asociado' };
  const descripcion = String(fd.get('descripcion') ?? '').trim();
  if (descripcion.length < 5) return { ok: false, error: 'Describí qué pasó' };
  const archivo = fd.get('foto');
  let foto: string | null = null;
  try {
    foto = archivo instanceof File && archivo.size > 0 ? await subirArchivo(perfil.empresa_id, 'reclamos', archivo, true) : null;
  } catch (e) { return { ok: false, error: errorDe(e) }; }
  const supabase = await createClient();
  const { error } = await supabase.from('reclamos').insert({
    empresa_id: perfil.empresa_id, cliente_id: perfil.cliente_id, sitio_id: String(fd.get('sitio_id')), origen: 'portal',
    descripcion, ubicacion: String(fd.get('ubicacion') ?? '') || null, urgencia: String(fd.get('urgencia') ?? 'media'),
    foto_path: foto, contacto_nombre: perfil.nombre,
  });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/portal');
  return { ok: true, mensaje: 'Reclamo enviado. Le responderemos a la brevedad.' };
}
