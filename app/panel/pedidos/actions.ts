'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errorDe, requirePerfil, requirePermiso, type Resultado } from '@/lib/auth';
import { subirDataUrl } from '@/lib/storage';
import { createClient } from '@/lib/supabase/server';
import { fechaOpc, id, itemsConPrefijo, leer, texto, textoLibre, textoOpc } from '@/lib/validacion';

type R = Resultado<unknown>;

function refrescar() {
  revalidatePath('/panel/pedidos');
  revalidatePath('/campo/pedidos');
}

const esquemaAprobar = z.object({
  id: id('Pedido inválido'),
  // «48» (horas) o «fecha» (usa entrega_fecha) o vacío (sin fecha)
  plazo: z.string().max(10).optional().transform((v) => v ?? ''),
  entrega_fecha: fechaOpc(),
  nota: textoOpc(1000),
});

/**
 * Aprobar con cambios: `aprob_<item>` = cantidad aprobada (0 = no se entrega),
 * `nuevo_mat_<n>` + `nuevo_cant_<n>` = materiales que agrega la oficina,
 * y la fecha estimada de entrega por plazo (24/48/72… hs) o por fecha.
 */
export async function aprobarPedido(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('pedidos.aprobar');
  const p = leer(esquemaAprobar, fd);
  if (!p.ok) return p;
  const leidos = itemsConPrefijo(fd, 'aprob_');
  if (!leidos.ok) return leidos;
  const items: Record<string, unknown>[] = leidos.data.map((i) => ({ id: i.id, cantidad_aprobada: i.valor }));
  for (const [k, v] of fd.entries()) {
    const m = /^nuevo_mat_(\d+)$/.exec(k);
    if (!m || !v) continue;
    const mat = z.guid().safeParse(String(v));
    const cant = Number(fd.get(`nuevo_cant_${m[1]}`));
    if (!mat.success) return { ok: false, error: 'Material inválido' };
    if (!Number.isFinite(cant) || cant <= 0) return { ok: false, error: 'Indicá la cantidad del material agregado' };
    items.push({ material_id: mat.data, cantidad_aprobada: cant });
  }
  const horas = /^\d+$/.test(p.data.plazo) ? Number(p.data.plazo) : null;
  if (p.data.plazo === 'fecha' && !p.data.entrega_fecha) return { ok: false, error: 'Elegí la fecha de entrega' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('aprobar_pedido', {
    p_pedido: p.data.id, p_items: items, p_plazo_horas: horas,
    p_entrega: p.data.plazo === 'fecha' ? p.data.entrega_fecha : null, p_nota: p.data.nota,
  });
  if (error) return { ok: false, error: errorDe(error) };
  refrescar();
  return { ok: true, mensaje: 'Pedido aprobado: se avisó al repartidor y a quien lo pidió' };
}

export async function rechazarPedido(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('pedidos.aprobar');
  const p = leer(z.object({ id: id('Pedido inválido'), motivo: texto('Indicá el motivo del rechazo', 1000) }), fd);
  if (!p.ok) return p;
  const supabase = await createClient();
  const { error } = await supabase.rpc('resolver_pedido', { p_pedido: p.data.id, p_aprobar: false, p_motivo: p.data.motivo });
  if (error) return { ok: false, error: errorDe(error) };
  refrescar();
  return { ok: true, mensaje: 'Pedido rechazado' };
}

export async function revisarObservado(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('pedidos.aprobar');
  const p = leer(z.object({ id: id('Pedido inválido'), nota: texto('Escribí el motivo', 1000) }), fd);
  if (!p.ok) return p;
  const supabase = await createClient();
  const { error } = await supabase.rpc('revisar_observado', { p_pedido: p.data.id, p_nota: p.data.nota });
  if (error) return { ok: false, error: errorDe(error) };
  refrescar();
  return { ok: true, mensaje: 'Motivo registrado' };
}

/** El repartidor (o el depósito) sale con el pedido: baja el stock y queda «en camino». */
export async function despacharPedido(_: R | null, fd: FormData): Promise<R> {
  await requirePerfil();
  const p = leer(z.object({ id: id('Pedido inválido'), deposito_id: id('Elegí el depósito') }), fd);
  if (!p.ok) return p;
  const leidos = itemsConPrefijo(fd, 'entr_');
  if (!leidos.ok) return leidos;
  const items = leidos.data.filter((i) => i.valor > 0).map((i) => ({ id: i.id, cantidad: i.valor }));
  if (!items.length) return { ok: false, error: 'Indicá qué cantidades salen' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('despachar_pedido', { p_pedido: p.data.id, p_deposito: p.data.deposito_id, p_items: items });
  if (error) return { ok: false, error: errorDe(error) };
  refrescar();
  return { ok: true, mensaje: 'Pedido en camino: se avisó a quien lo pidió' };
}

const esquemaEntrega = z.object({
  id: id('Pedido inválido'),
  deposito_id: id('Elegí el depósito'),
  recibe_nombre: textoLibre(200),
  firma: texto('Falta la firma de quien recibe', 1_500_000),
});

/** Entrega en mano en el depósito: firma en el momento y queda recibida. */
export async function entregarPedido(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('pedidos.entregar');
  const p = leer(esquemaEntrega, fd);
  if (!p.ok) return p;
  const leidos = itemsConPrefijo(fd, 'entr_');
  if (!leidos.ok) return leidos;
  try {
    const firmaPath = await subirDataUrl(perfil.empresa_id, 'firmas', p.data.firma);
    const supabase = await createClient();
    const items = leidos.data.filter((i) => i.valor > 0).map((i) => ({ id: i.id, cantidad: i.valor }));
    const { data, error } = await supabase.rpc('entregar_pedido', {
      p_pedido: p.data.id, p_deposito: p.data.deposito_id, p_items: items,
      p_recibe_nombre: p.data.recibe_nombre, p_firma_path: firmaPath,
    });
    if (error) throw error;
    refrescar();
    return { ok: true, mensaje: 'Entrega registrada', data: { remito: data } };
  } catch (e) {
    return { ok: false, error: errorDe(e) };
  }
}

const esquemaRecepcion = z.object({
  entrega_id: id('Remito inválido'),
  observaciones: textoLibre(1000),
  firma: z.string({ error: 'Firmá en el recuadro' })
    .startsWith('data:image/png;base64,', { error: 'Firmá en el recuadro' })
    .max(1_500_000, { error: 'La firma es demasiado grande: borrala y volvé a firmar' }),
});

/** El personal del sitio controla lo que le dejaron, firma y queda la fecha. */
export async function confirmarRecepcion(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePerfil();
  const p = leer(esquemaRecepcion, fd);
  if (!p.ok) return p;
  const leidos = itemsConPrefijo(fd, 'rec_');
  if (!leidos.ok) return leidos;
  try {
    const firmaPath = await subirDataUrl(perfil.empresa_id, 'firmas', p.data.firma);
    const supabase = await createClient();
    const { error } = await supabase.rpc('confirmar_recepcion', {
      p_entrega: p.data.entrega_id, p_items: leidos.data.map((i) => ({ id: i.id, cantidad: i.valor })),
      p_firma_path: firmaPath, p_observaciones: p.data.observaciones || null,
    });
    if (error) throw error;
    refrescar();
    return { ok: true, mensaje: 'Recepción firmada. ¡Gracias!' };
  } catch (e) {
    return { ok: false, error: errorDe(e) };
  }
}

/** El repartidor elige cuándo lleva el pedido (24/48/72 hs… o una fecha), dentro del plazo máximo. */
export async function fijarPlazoReparto(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('pedidos.entregar');
  const p = leer(z.object({ id: id('Pedido inválido'), plazo: z.string().max(10).optional().transform((v) => v ?? ''), fecha: fechaOpc() }), fd);
  if (!p.ok) return p;
  const horas = /^\d+$/.test(p.data.plazo) ? Number(p.data.plazo) : null;
  if (!horas && !p.data.fecha) return { ok: false, error: 'Elegí cuándo lo llevás' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('fijar_plazo_reparto', { p_pedido: p.data.id, p_plazo_horas: horas, p_fecha: horas ? null : p.data.fecha });
  if (error) return { ok: false, error: errorDe(error) };
  refrescar();
  return { ok: true, mensaje: 'Fecha de entrega guardada: se avisó a quien lo pidió' };
}
