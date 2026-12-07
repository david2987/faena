'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errorDe, requirePerfil, type Resultado } from '@/lib/auth';
import { subirArchivo } from '@/lib/storage';
import { createClient } from '@/lib/supabase/server';
import { fecha, fechaOpc, id, leer, texto, textoOpc } from '@/lib/validacion';

type R = Resultado<unknown>;

const esquemaLicencia = z.object({
  desde: fecha('Indicá la fecha'),
  hasta: fechaOpc(),
  tipo: z.enum(['enfermedad', 'vacaciones', 'estudio', 'familiar', 'otra']).catch('otra'),
  observaciones: textoOpc(),
});

export async function solicitarLicencia(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePerfil('campo');
  if (!perfil.empleado_id || !perfil.permisos.has('licencias.solicitar')) return { ok: false, error: 'Tu rol no puede solicitar licencias' };
  const p = leer(esquemaLicencia, fd);
  if (!p.ok) return p;
  const { desde, tipo, observaciones } = p.data;
  const hasta = p.data.hasta ?? desde;
  if (hasta < desde) return { ok: false, error: 'La fecha final es anterior a la inicial' };
  const archivo = fd.get('certificado');
  let certificado: string | null = null;
  try {
    certificado = archivo instanceof File && archivo.size > 0 ? await subirArchivo(perfil.empresa_id, 'licencias', archivo) : null;
  } catch (e) { return { ok: false, error: errorDe(e) }; }
  const supabase = await createClient();
  const { error } = await supabase.from('licencias').insert({
    empresa_id: perfil.empresa_id, empleado_id: perfil.empleado_id, tipo,
    desde, hasta, certificado_path: certificado, observaciones,
  });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/campo/mas');
  return { ok: true, mensaje: 'Licencia enviada. Te avisamos cuando la resuelvan.' };
}

const esquemaNovedad = z.object({
  sitio_id: id('Completá el sitio y la novedad'),
  texto: texto('Completá el sitio y la novedad'),
});

export async function cargarNovedad(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePerfil('campo');
  if (!perfil.empleado_id) return { ok: false, error: 'Tu usuario no está vinculado a un empleado' };
  const p = leer(esquemaNovedad, fd);
  if (!p.ok) return p;
  const archivo = fd.get('foto');
  let foto: string | null = null;
  try {
    foto = archivo instanceof File && archivo.size > 0 ? await subirArchivo(perfil.empresa_id, 'novedades', archivo, true) : null;
  } catch (e) { return { ok: false, error: errorDe(e) }; }
  const supabase = await createClient();
  const { error } = await supabase.from('novedades').insert({
    empresa_id: perfil.empresa_id, sitio_id: p.data.sitio_id, empleado_id: perfil.empleado_id, autor_id: perfil.id, texto: p.data.texto, foto_path: foto,
  });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/campo/mas');
  return { ok: true, mensaje: 'Novedad registrada' };
}
