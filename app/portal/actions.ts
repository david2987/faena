'use server';
import { revalidatePath } from 'next/cache';
import { errorDe, requirePerfil, type Resultado } from '@/lib/auth';
import { subirArchivo } from '@/lib/storage';
import { createClient } from '@/lib/supabase/server';
import { id, leer, textoOpc } from '@/lib/validacion';
import { z } from 'zod';

type R = Resultado<unknown>;

const esquema = z.object({
  sitio_id: id('Elegí el sitio'),
  descripcion: z.string({ error: 'Describí qué pasó' }).trim().min(5, { error: 'Describí qué pasó' }).max(2000, { error: 'Máximo 2000 caracteres' }),
  ubicacion: textoOpc(300),
  urgencia: z.enum(['baja', 'media', 'alta']).catch('media'),
});

export async function crearReclamoPortal(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePerfil('portal');
  if (!perfil.cliente_id) return { ok: false, error: 'Usuario sin cliente asociado' };
  const p = leer(esquema, fd);
  if (!p.ok) return p;
  const archivo = fd.get('foto');
  let foto: string | null = null;
  try {
    foto = archivo instanceof File && archivo.size > 0 ? await subirArchivo(perfil.empresa_id, 'reclamos', archivo, true) : null;
  } catch (e) { return { ok: false, error: errorDe(e) }; }
  const supabase = await createClient();
  const { error } = await supabase.from('reclamos').insert({
    empresa_id: perfil.empresa_id, cliente_id: perfil.cliente_id, origen: 'portal', ...p.data,
    foto_path: foto, contacto_nombre: perfil.nombre,
  });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/portal');
  return { ok: true, mensaje: 'Reclamo enviado. Le responderemos a la brevedad.' };
}
