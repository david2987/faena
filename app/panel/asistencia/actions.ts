'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { desdeHoraLocal } from '@/lib/domain/tz';
import { createClient } from '@/lib/supabase/server';

const esquema = z.object({
  empleado_id: z.string().uuid(),
  tipo: z.enum(['entrada', 'salida', 'pausa_inicio', 'pausa_fin']),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  hora: z.string().regex(/^\d{2}:\d{2}$/),
  motivo: z.string().trim().min(3, 'El motivo es obligatorio'),
  original_id: z.string().uuid().optional().or(z.literal('')),
  turno_id: z.string().uuid().optional().or(z.literal('')),
});

/** Corrección = registro nuevo con motivo y autor. El original queda en el historial. */
export async function corregirFichaje(_: Resultado<unknown> | null, fd: FormData): Promise<Resultado<unknown>> {
  const perfil = await requirePermiso('asistencia.corregir');
  const p = esquema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const supabase = await createClient();
  const tz = String(fd.get('tz') || perfil.empresa.zona_horaria);
  const { error } = await supabase.rpc('corregir_fichaje', {
    p_empleado: p.data.empleado_id,
    p_tipo: p.data.tipo,
    p_hora: desdeHoraLocal(p.data.fecha, p.data.hora, tz).toISOString(),
    p_motivo: p.data.motivo,
    p_original: p.data.original_id || null,
    p_turno: p.data.turno_id || null,
  });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/asistencia');
  return { ok: true, mensaje: 'Corrección registrada' };
}

/** Validar o rechazar un fichaje observado (sin señal, sin QR, fuera de geocerca…). */
export async function revisarFichaje(_: Resultado<unknown> | null, fd: FormData): Promise<Resultado<unknown>> {
  await requirePermiso('asistencia.corregir');
  const id = String(fd.get('fichaje_id') ?? '');
  const validar = fd.get('decision') === 'validar';
  const nota = String(fd.get('nota') ?? '').trim();
  if (!validar && nota.length < 3) return { ok: false, error: 'Indicá el motivo del rechazo' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('revisar_fichaje', { p_fichaje: id, p_validar: validar, p_nota: nota || null });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/asistencia');
  return { ok: true, mensaje: validar ? 'Validado: suma horas' : 'Rechazado: no suma horas' };
}
