'use server';
import { revalidatePath } from 'next/cache';
import { errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

type R = Resultado<unknown>;

export async function actualizarReclamo(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('reclamos.gestionar');
  const estado = String(fd.get('estado'));
  if (!['abierto', 'en_proceso', 'resuelto', 'fuera_alcance'].includes(estado)) return { ok: false, error: 'Estado inválido' };
  const supabase = await createClient();
  const { error } = await supabase.from('reclamos').update({
    estado, responsable_id: String(fd.get('responsable_id') || '') || null, respuesta: String(fd.get('respuesta') || '') || null,
  }).eq('id', String(fd.get('id')));
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/reclamos');
  return { ok: true, mensaje: 'Reclamo actualizado' };
}
