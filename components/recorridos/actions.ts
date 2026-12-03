'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { subirArchivo, subirDataUrl } from '@/lib/storage';
import { createClient } from '@/lib/supabase/server';

type R = Resultado<unknown>;

export async function crearRecorrido(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('recorridos.gestionar');
  const sitio = String(fd.get('sitio_id') ?? '');
  const plantilla = String(fd.get('plantilla_id') ?? '') || null;
  const base = String(fd.get('base') ?? '/panel/recorridos');
  if (!sitio) return { ok: false, error: 'Elegí un sitio' };
  const supabase = await createClient();
  const { data, error } = await supabase.from('recorridos').insert({ empresa_id: perfil.empresa_id, sitio_id: sitio, plantilla_id: plantilla }).select('id').single();
  if (error) return { ok: false, error: errorDe(error) };
  if (plantilla) {
    const { data: tareas } = await supabase.from('checklist_tareas').select('area, descripcion, orden').eq('plantilla_id', plantilla).order('orden');
    if (tareas?.length) {
      await supabase.from('recorrido_puntos').insert(tareas.map((t) => ({ empresa_id: perfil.empresa_id, recorrido_id: data.id, area: t.area, descripcion: t.descripcion, orden: t.orden })));
    }
  }
  redirect(`${base}/${data.id}`);
}

export async function agregarPunto(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('recorridos.gestionar');
  const id = String(fd.get('recorrido_id'));
  const descripcion = String(fd.get('descripcion') ?? '').trim();
  if (!descripcion) return { ok: false, error: 'Describí el punto' };
  const supabase = await createClient();
  const { count } = await supabase.from('recorrido_puntos').select('id', { count: 'exact', head: true }).eq('recorrido_id', id);
  const { error } = await supabase.from('recorrido_puntos').insert({ empresa_id: perfil.empresa_id, recorrido_id: id, descripcion, area: String(fd.get('area') || '') || null, orden: (count ?? 0) + 1 });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath(String(fd.get('ruta')));
  return { ok: true };
}

export async function evaluarPunto(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('recorridos.gestionar');
  try {
    const foto = await subirArchivo(perfil.empresa_id, 'recorridos', fd.get('foto') as File | null);
    const cambios: Record<string, unknown> = {
      cumple: fd.get('cumple') === 'si' ? true : fd.get('cumple') === 'no' ? false : null,
      observacion: String(fd.get('observacion') ?? '') || null,
    };
    if (foto) cambios.foto_path = foto;
    const supabase = await createClient();
    const { error } = await supabase.from('recorrido_puntos').update(cambios).eq('id', String(fd.get('punto_id')));
    if (error) throw error;
  } catch (e) {
    return { ok: false, error: errorDe(e) };
  }
  revalidatePath(String(fd.get('ruta')));
  return { ok: true, mensaje: 'Guardado' };
}

export async function cerrarRecorrido(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('recorridos.gestionar');
  const firma = String(fd.get('firma') ?? '');
  if (!firma) return { ok: false, error: 'Falta la firma del cliente' };
  try {
    const path = await subirDataUrl(perfil.empresa_id, 'firmas', firma);
    const supabase = await createClient();
    const { error } = await supabase.rpc('cerrar_recorrido', { p_id: String(fd.get('id')), p_firmante: String(fd.get('firmante') ?? ''), p_firma_path: path });
    if (error) throw error;
  } catch (e) {
    return { ok: false, error: errorDe(e) };
  }
  revalidatePath(String(fd.get('ruta')));
  return { ok: true, mensaje: 'Recorrido cerrado' };
}
