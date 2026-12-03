'use server';
import { revalidatePath } from 'next/cache';
import { errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

type R = Resultado<unknown>;

export async function asignarCubrefaltas(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('cobertura.asignar');
  const supabase = await createClient();
  const { error } = await supabase.rpc('asignar_cubrefaltas', { p_falta: String(fd.get('falta_id')), p_empleado: String(fd.get('empleado_id')) });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/ausencias');
  revalidatePath('/panel');
  revalidatePath('/campo/cobertura');
  return { ok: true, mensaje: 'Cubrefaltas asignado' };
}

export async function justificarFalta(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('cobertura.asignar');
  const supabase = await createClient();
  const { error } = await supabase.from('faltas')
    .update({ estado: 'justificada', justificada: true, resuelta_por: perfil.id, resuelta_en: new Date().toISOString() })
    .eq('id', String(fd.get('falta_id')));
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/ausencias');
  return { ok: true };
}

export async function resolverLicencia(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('licencias.aprobar');
  const aprobar = fd.get('aprobar') === '1';
  const motivo = String(fd.get('motivo') ?? '');
  if (!aprobar && !motivo.trim()) return { ok: false, error: 'Indicá el motivo del rechazo' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('resolver_licencia', { p_licencia: String(fd.get('id')), p_aprobar: aprobar, p_motivo: motivo || null });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/ausencias');
  return { ok: true, mensaje: aprobar ? 'Licencia aprobada: los turnos pasaron a cobertura' : 'Licencia rechazada' };
}
