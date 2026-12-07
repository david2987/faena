'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { subirArchivo, subirDataUrl } from '@/lib/storage';
import { createClient } from '@/lib/supabase/server';
import { id, idOpc, leer, rutaInterna, texto, textoLibre, textoOpc } from '@/lib/validacion';

type R = Resultado<unknown>;

const esquemaCrear = z.object({
  sitio_id: id('Elegí un sitio'),
  plantilla_id: idOpc('Plantilla inválida'),
  // Sólo rutas internas: el destino del redirect viene del formulario
  base: rutaInterna('/panel/recorridos'),
});

export async function crearRecorrido(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('recorridos.gestionar');
  const p = leer(esquemaCrear, fd);
  if (!p.ok) return p;
  const { sitio_id, plantilla_id: plantilla, base } = p.data;
  const supabase = await createClient();
  const { data, error } = await supabase.from('recorridos').insert({ empresa_id: perfil.empresa_id, sitio_id, plantilla_id: plantilla }).select('id').single();
  if (error) return { ok: false, error: errorDe(error) };
  if (plantilla) {
    const { data: tareas } = await supabase.from('checklist_tareas').select('area, descripcion, orden').eq('plantilla_id', plantilla).order('orden');
    if (tareas?.length) {
      await supabase.from('recorrido_puntos').insert(tareas.map((t) => ({ empresa_id: perfil.empresa_id, recorrido_id: data.id, area: t.area, descripcion: t.descripcion, orden: t.orden })));
    }
  }
  redirect(`${base}/${data.id}`);
}

const esquemaPunto = z.object({
  recorrido_id: id('Recorrido inválido'),
  descripcion: texto('Describí el punto', 500),
  area: textoOpc(100),
  ruta: rutaInterna(),
});

export async function agregarPunto(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('recorridos.gestionar');
  const p = leer(esquemaPunto, fd);
  if (!p.ok) return p;
  const { recorrido_id, descripcion, area, ruta } = p.data;
  const supabase = await createClient();
  const { count } = await supabase.from('recorrido_puntos').select('id', { count: 'exact', head: true }).eq('recorrido_id', recorrido_id);
  const { error } = await supabase.from('recorrido_puntos').insert({ empresa_id: perfil.empresa_id, recorrido_id, descripcion, area, orden: (count ?? 0) + 1 });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath(ruta);
  return { ok: true };
}

const esquemaEvaluar = z.object({
  punto_id: id('Punto inválido'),
  cumple: z.enum(['si', 'no', '']).optional().transform((v) => (v === 'si' ? true : v === 'no' ? false : null)),
  observacion: textoOpc(2000),
  ruta: rutaInterna(),
});

export async function evaluarPunto(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('recorridos.gestionar');
  const p = leer(esquemaEvaluar, fd);
  if (!p.ok) return p;
  try {
    const foto = await subirArchivo(perfil.empresa_id, 'recorridos', fd.get('foto') as File | null);
    const cambios: Record<string, unknown> = { cumple: p.data.cumple, observacion: p.data.observacion };
    if (foto) cambios.foto_path = foto;
    const supabase = await createClient();
    const { error } = await supabase.from('recorrido_puntos').update(cambios).eq('id', p.data.punto_id);
    if (error) throw error;
  } catch (e) {
    return { ok: false, error: errorDe(e) };
  }
  revalidatePath(p.data.ruta);
  return { ok: true, mensaje: 'Guardado' };
}

const esquemaCerrar = z.object({
  id: id('Recorrido inválido'),
  firmante: textoLibre(200),
  firma: texto('Falta la firma del cliente', 1_500_000),
  ruta: rutaInterna(),
});

export async function cerrarRecorrido(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('recorridos.gestionar');
  const p = leer(esquemaCerrar, fd);
  if (!p.ok) return p;
  try {
    const path = await subirDataUrl(perfil.empresa_id, 'firmas', p.data.firma);
    const supabase = await createClient();
    const { error } = await supabase.rpc('cerrar_recorrido', { p_id: p.data.id, p_firmante: p.data.firmante, p_firma_path: path });
    if (error) throw error;
  } catch (e) {
    return { ok: false, error: errorDe(e) };
  }
  revalidatePath(p.data.ruta);
  return { ok: true, mensaje: 'Recorrido cerrado' };
}
