'use server';
import { revalidatePath } from 'next/cache';
import { errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { legajoDeArchivo, type ContenidoRecibo } from '@/lib/domain/recibos';
import { sha256Hex } from '@/lib/recibos';
import { BUCKET, MAX_ARCHIVO } from '@/lib/storage';
import { createClient } from '@/lib/supabase/server';

type R = Resultado<unknown>;
const ruta = (pn: string) => `/panel/prenomina/${pn}/recibos`;

export async function prepararRecibos(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('recibos.gestionar');
  const pn = String(fd.get('prenomina_id'));
  const { data, error } = await (await createClient()).rpc('preparar_recibos', { p_prenomina: pn });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath(ruta(pn));
  return { ok: true, mensaje: data ? `${data} recibos preparados. Adjuntá los PDF y publicalos.` : 'No había recibos nuevos para preparar' };
}

export async function publicarRecibos(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('recibos.gestionar');
  const pn = String(fd.get('prenomina_id'));
  const { data, error } = await (await createClient()).rpc('publicar_recibos', { p_prenomina: pn });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath(ruta(pn));
  return { ok: true, mensaje: `${data} recibos publicados: cada persona recibió el aviso en la app` };
}

/** Sube un PDF (verificado por contenido, no sólo por extensión) y lo asocia al recibo. */
async function adjuntar(empresaId: string, reciboId: string, archivo: File) {
  if (archivo.size === 0) throw new Error(`${archivo.name}: está vacío`);
  if (archivo.size > MAX_ARCHIVO) throw new Error(`${archivo.name}: supera 10 MB`);
  const bytes = await archivo.arrayBuffer();
  if (Buffer.from(bytes.slice(0, 5)).toString('latin1') !== '%PDF-') throw new Error(`${archivo.name}: no es un PDF`);
  const supabase = await createClient();
  const path = `${empresaId}/recibos/${crypto.randomUUID()}.pdf`;
  const up = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: 'application/pdf' });
  if (up.error) throw up.error;
  const { error } = await supabase.rpc('adjuntar_pdf_recibo', { p_id: reciboId, p_path: path, p_hash: sha256Hex(bytes) });
  if (error) throw error;
}

export async function subirPdfRecibo(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('recibos.gestionar');
  const archivo = fd.get('pdf');
  if (!(archivo instanceof File) || archivo.size === 0) return { ok: false, error: 'Elegí el PDF del recibo' };
  try {
    await adjuntar(perfil.empresa_id, String(fd.get('recibo_id')), archivo);
  } catch (e) {
    return { ok: false, error: errorDe(e) };
  }
  revalidatePath(ruta(String(fd.get('prenomina_id'))));
  return { ok: true, mensaje: 'PDF adjuntado' };
}

/** Varios PDF a la vez: cada archivo se asocia por el legajo con que empieza su nombre. */
export async function subirPdfsLote(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('recibos.gestionar');
  const pn = String(fd.get('prenomina_id'));
  const archivos = fd.getAll('pdfs').filter((a): a is File => a instanceof File && a.size > 0);
  if (archivos.length === 0) return { ok: false, error: 'Elegí uno o más PDF' };
  if (archivos.length > 200) return { ok: false, error: 'Subí hasta 200 archivos por vez' };
  const { data, error } = await (await createClient()).from('recibos').select('id, estado, firmado_en, contenido')
    .eq('prenomina_id', pn).in('estado', ['borrador', 'publicado']).is('firmado_en', null);
  if (error) return { ok: false, error: errorDe(error) };
  const porLegajo = new Map((data ?? []).map((r) => [String((r.contenido as ContenidoRecibo).empleado.legajo).toUpperCase(), r.id as string]));

  let asociados = 0;
  const problemas: string[] = [];
  for (const a of archivos) {
    const id = porLegajo.get(legajoDeArchivo(a.name) ?? '');
    if (!id) { problemas.push(`${a.name}: no coincide con ningún legajo pendiente`); continue; }
    try {
      await adjuntar(perfil.empresa_id, id, a);
      asociados++;
    } catch (e) {
      problemas.push(errorDe(e));
    }
  }
  revalidatePath(ruta(pn));
  if (asociados === 0) return { ok: false, error: problemas.slice(0, 6).join(' · ') };
  return { ok: true, mensaje: `${asociados} PDF asociados.${problemas.length ? ` Sin asociar: ${problemas.slice(0, 6).join(' · ')}` : ''}` };
}

export async function aprobarRecibo(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('recibos.gestionar');
  const { error } = await (await createClient()).rpc('aprobar_recibo', { p_id: String(fd.get('recibo_id')), p_respuesta: String(fd.get('respuesta') ?? '') });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath(ruta(String(fd.get('prenomina_id'))));
  return { ok: true, mensaje: 'Recibo aprobado' };
}

export async function reemitirRecibo(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('recibos.gestionar');
  const { error } = await (await createClient()).rpc('reemitir_recibo', { p_id: String(fd.get('recibo_id')), p_motivo: String(fd.get('motivo') ?? '') });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath(ruta(String(fd.get('prenomina_id'))));
  return { ok: true, mensaje: 'Se creó una versión nueva: adjuntá el PDF corregido y publicala' };
}
