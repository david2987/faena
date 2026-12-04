'use server';
import { revalidatePath } from 'next/cache';
import { errorDe, requirePerfil, type Resultado } from '@/lib/auth';
import { subirArchivo } from '@/lib/storage';
import { createClient } from '@/lib/supabase/server';

type R = Resultado<unknown>;

export async function solicitarLicencia(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePerfil('campo');
  if (!perfil.empleado_id || !perfil.permisos.has('licencias.solicitar')) return { ok: false, error: 'Tu rol no puede solicitar licencias' };
  const desde = String(fd.get('desde') ?? '');
  const hasta = String(fd.get('hasta') ?? '') || desde;
  if (!desde) return { ok: false, error: 'Indicá la fecha' };
  if (hasta < desde) return { ok: false, error: 'La fecha final es anterior a la inicial' };
  const archivo = fd.get('certificado');
  let certificado: string | null = null;
  try {
    certificado = archivo instanceof File && archivo.size > 0 ? await subirArchivo(perfil.empresa_id, 'licencias', archivo) : null;
  } catch (e) { return { ok: false, error: errorDe(e) }; }
  const supabase = await createClient();
  const { error } = await supabase.from('licencias').insert({
    empresa_id: perfil.empresa_id, empleado_id: perfil.empleado_id, tipo: String(fd.get('tipo') ?? 'otra'),
    desde, hasta, certificado_path: certificado, observaciones: String(fd.get('observaciones') ?? '') || null,
  });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/campo/mas');
  return { ok: true, mensaje: 'Licencia enviada. Te avisamos cuando la resuelvan.' };
}

export async function cargarNovedad(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePerfil('campo');
  if (!perfil.empleado_id) return { ok: false, error: 'Tu usuario no está vinculado a un empleado' };
  const texto = String(fd.get('texto') ?? '').trim();
  const sitio = String(fd.get('sitio_id') ?? '');
  if (!texto || !sitio) return { ok: false, error: 'Completá el sitio y la novedad' };
  const archivo = fd.get('foto');
  let foto: string | null = null;
  try {
    foto = archivo instanceof File && archivo.size > 0 ? await subirArchivo(perfil.empresa_id, 'novedades', archivo, true) : null;
  } catch (e) { return { ok: false, error: errorDe(e) }; }
  const supabase = await createClient();
  const { error } = await supabase.from('novedades').insert({ empresa_id: perfil.empresa_id, sitio_id: sitio, empleado_id: perfil.empleado_id, autor_id: perfil.id, texto, foto_path: foto });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/campo/mas');
  return { ok: true, mensaje: 'Novedad registrada' };
}
