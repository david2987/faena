'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { id, leer, textoLibre } from '@/lib/validacion';

type R = Resultado<unknown>;

const esquemaCubrefaltas = z.object({ falta_id: id('Falta inválida'), empleado_id: id('Elegí a quién asignar') });

export async function asignarCubrefaltas(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('cobertura.asignar');
  const p = leer(esquemaCubrefaltas, fd);
  if (!p.ok) return p;
  const supabase = await createClient();
  const { error } = await supabase.rpc('asignar_cubrefaltas', { p_falta: p.data.falta_id, p_empleado: p.data.empleado_id });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/ausencias');
  revalidatePath('/panel');
  revalidatePath('/campo/cobertura');
  return { ok: true, mensaje: 'Cubrefaltas asignado' };
}

export async function justificarFalta(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('cobertura.asignar');
  const p = leer(z.object({ falta_id: id('Falta inválida') }), fd);
  if (!p.ok) return p;
  const supabase = await createClient();
  const { error } = await supabase.from('faltas')
    .update({ estado: 'justificada', justificada: true, resuelta_por: perfil.id, resuelta_en: new Date().toISOString() })
    .eq('id', p.data.falta_id);
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/ausencias');
  return { ok: true };
}

const esquemaLicencia = z.object({
  id: id('Licencia inválida'),
  aprobar: z.string().optional().transform((v) => v === '1'),
  motivo: textoLibre(1000),
});

export async function resolverLicencia(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('licencias.aprobar');
  const p = leer(esquemaLicencia, fd);
  if (!p.ok) return p;
  const { aprobar, motivo } = p.data;
  if (!aprobar && !motivo) return { ok: false, error: 'Indicá el motivo del rechazo' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('resolver_licencia', { p_licencia: p.data.id, p_aprobar: aprobar, p_motivo: motivo || null });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/ausencias');
  return { ok: true, mensaje: aprobar ? 'Licencia aprobada: los turnos pasaron a cobertura' : 'Licencia rechazada' };
}
