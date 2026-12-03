'use server';
import { revalidatePath } from 'next/cache';
import { errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { parsearCargaRapida } from '@/lib/domain/checklist';
import { createClient } from '@/lib/supabase/server';

type R = Resultado<unknown>;

/** Crea una plantilla desde la carga rápida. Editar = nueva plantilla y desactivar la anterior (no se pierde historial). */
export async function guardarPlantilla(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('checklists.gestionar');
  const nombre = String(fd.get('nombre') ?? '').trim();
  const tareas = parsearCargaRapida(String(fd.get('tareas') ?? ''));
  if (!nombre) return { ok: false, error: 'Nombre obligatorio' };
  if (!tareas.length) return { ok: false, error: 'Cargá al menos una tarea' };
  const supabase = await createClient();
  const { data, error } = await supabase.from('checklist_plantillas').insert({
    empresa_id: perfil.empresa_id, nombre, sitio_id: String(fd.get('sitio_id') || '') || null, tipo: String(fd.get('tipo') || 'checklist'),
  }).select('id').single();
  if (error) return { ok: false, error: errorDe(error) };
  const { error: e2 } = await supabase.from('checklist_tareas').insert(tareas.map((t) => ({ ...t, empresa_id: perfil.empresa_id, plantilla_id: data.id })));
  if (e2) return { ok: false, error: errorDe(e2) };
  const anterior = String(fd.get('reemplaza') ?? '');
  if (anterior) await supabase.from('checklist_plantillas').update({ activo: false }).eq('id', anterior);
  revalidatePath('/panel/checklists');
  return { ok: true, mensaje: `Plantilla guardada con ${tareas.length} tareas` };
}

export async function alternarPlantilla(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('checklists.gestionar');
  const supabase = await createClient();
  const { error } = await supabase.from('checklist_plantillas').update({ activo: fd.get('activo') === '1' }).eq('id', String(fd.get('id')));
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/checklists');
  return { ok: true };
}
