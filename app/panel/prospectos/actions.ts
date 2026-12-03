'use server';
import { revalidatePath } from 'next/cache';
import { errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

type R = Resultado<unknown>;
const ETAPAS = ['nuevo', 'contactado', 'visita', 'propuesta', 'negociacion', 'ganado', 'perdido'];

export async function guardarProspecto(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('prospectos.gestionar');
  const datos = {
    nombre: String(fd.get('nombre') ?? '').trim(), contacto: String(fd.get('contacto') || ''), email: String(fd.get('email') || ''),
    telefono: String(fd.get('telefono') || ''), rubro: String(fd.get('rubro') || ''), etapa: String(fd.get('etapa') || 'nuevo'),
    valor_estimado: Number(fd.get('valor_estimado') || 0) || null, proxima_accion: String(fd.get('proxima_accion') || ''),
    proxima_fecha: String(fd.get('proxima_fecha') || '') || null, notas: String(fd.get('notas') || ''),
  };
  if (!datos.nombre) return { ok: false, error: 'Nombre obligatorio' };
  if (!ETAPAS.includes(datos.etapa)) return { ok: false, error: 'Etapa inválida' };
  const supabase = await createClient();
  const id = String(fd.get('id') ?? '');
  const { error } = id ? await supabase.from('prospectos').update(datos).eq('id', id) : await supabase.from('prospectos').insert({ ...datos, empresa_id: perfil.empresa_id });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/prospectos');
  return { ok: true, mensaje: 'Guardado' };
}

export async function moverEtapa(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('prospectos.gestionar');
  const etapa = String(fd.get('etapa'));
  if (!ETAPAS.includes(etapa)) return { ok: false, error: 'Etapa inválida' };
  const supabase = await createClient();
  if (etapa === 'ganado') {
    const { error } = await supabase.rpc('convertir_prospecto', { p_id: String(fd.get('id')) });
    if (error) return { ok: false, error: errorDe(error) };
  } else {
    const { error } = await supabase.from('prospectos').update({ etapa }).eq('id', String(fd.get('id')));
    if (error) return { ok: false, error: errorDe(error) };
  }
  revalidatePath('/panel/prospectos');
  return { ok: true };
}
