'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { parsearCargaRapida } from '@/lib/domain/checklist';
import { createClient } from '@/lib/supabase/server';
import { id, idOpc, leer, texto, textoLibre } from '@/lib/validacion';

type R = Resultado<unknown>;

const esquemaPlantilla = z.object({
  nombre: texto('Nombre obligatorio', 200),
  tareas: textoLibre(20000),
  sitio_id: idOpc('Sitio inválido'),
  tipo: z.enum(['checklist', 'recorrido']).catch('checklist'),
  reemplaza: idOpc(),
});

/** Crea una plantilla desde la carga rápida. Editar = nueva plantilla y desactivar la anterior (no se pierde historial). */
export async function guardarPlantilla(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('checklists.gestionar');
  const p = leer(esquemaPlantilla, fd);
  if (!p.ok) return p;
  const { nombre, sitio_id, tipo, reemplaza } = p.data;
  const tareas = parsearCargaRapida(p.data.tareas);
  if (!tareas.length) return { ok: false, error: 'Cargá al menos una tarea' };
  const supabase = await createClient();
  const { data, error } = await supabase.from('checklist_plantillas').insert({
    empresa_id: perfil.empresa_id, nombre, sitio_id, tipo,
  }).select('id').single();
  if (error) return { ok: false, error: errorDe(error) };
  const { error: e2 } = await supabase.from('checklist_tareas').insert(tareas.map((t) => ({ ...t, empresa_id: perfil.empresa_id, plantilla_id: data.id })));
  if (e2) return { ok: false, error: errorDe(e2) };
  if (reemplaza) await supabase.from('checklist_plantillas').update({ activo: false }).eq('id', reemplaza);
  revalidatePath('/panel/checklists');
  return { ok: true, mensaje: `Plantilla guardada con ${tareas.length} tareas` };
}

const esquemaAlternar = z.object({ id: id('Plantilla inválida'), activo: z.string().optional().transform((v) => v === '1') });

export async function alternarPlantilla(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('checklists.gestionar');
  const p = leer(esquemaAlternar, fd);
  if (!p.ok) return p;
  const supabase = await createClient();
  const { error } = await supabase.from('checklist_plantillas').update({ activo: p.data.activo }).eq('id', p.data.id);
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/checklists');
  return { ok: true };
}
