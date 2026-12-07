'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { id, idOpc, leer, textoOpc } from '@/lib/validacion';

type R = Resultado<unknown>;

const esquema = z.object({
  id: id('Reclamo inválido'),
  estado: z.enum(['abierto', 'en_proceso', 'resuelto', 'fuera_alcance'], { error: 'Estado inválido' }),
  responsable_id: idOpc('Responsable inválido'),
  respuesta: textoOpc(5000),
});

export async function actualizarReclamo(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('reclamos.gestionar');
  const p = leer(esquema, fd);
  if (!p.ok) return p;
  const { id: reclamo, ...cambios } = p.data;
  const supabase = await createClient();
  const { error } = await supabase.from('reclamos').update(cambios).eq('id', reclamo);
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/reclamos');
  return { ok: true, mensaje: 'Reclamo actualizado' };
}
