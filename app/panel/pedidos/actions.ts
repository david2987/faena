'use server';
import { revalidatePath } from 'next/cache';
import { errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { subirDataUrl } from '@/lib/storage';
import { createClient } from '@/lib/supabase/server';

type R = Resultado<unknown>;

function itemsDe(fd: FormData, prefijo: string) {
  const out: { id: string; valor: number }[] = [];
  for (const [k, v] of fd.entries()) if (k.startsWith(prefijo)) out.push({ id: k.slice(prefijo.length), valor: Number(v) });
  return out;
}

export async function aprobarPedido(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('pedidos.aprobar');
  const supabase = await createClient();
  const items = itemsDe(fd, 'aprob_').map((i) => ({ id: i.id, cantidad_aprobada: i.valor }));
  const { error } = await supabase.rpc('resolver_pedido', { p_pedido: String(fd.get('id')), p_aprobar: true, p_items: items });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/pedidos');
  return { ok: true, mensaje: 'Pedido aprobado' };
}

export async function rechazarPedido(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('pedidos.aprobar');
  const supabase = await createClient();
  const { error } = await supabase.rpc('resolver_pedido', { p_pedido: String(fd.get('id')), p_aprobar: false, p_motivo: String(fd.get('motivo') ?? '') });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/pedidos');
  return { ok: true, mensaje: 'Pedido rechazado' };
}

export async function entregarPedido(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('pedidos.entregar');
  const firma = String(fd.get('firma') ?? '');
  if (!firma) return { ok: false, error: 'Falta la firma de quien recibe' };
  try {
    const firmaPath = await subirDataUrl(perfil.empresa_id, 'firmas', firma);
    const supabase = await createClient();
    const items = itemsDe(fd, 'entr_').filter((i) => i.valor > 0).map((i) => ({ id: i.id, cantidad: i.valor }));
    const { data, error } = await supabase.rpc('entregar_pedido', {
      p_pedido: String(fd.get('id')), p_deposito: String(fd.get('deposito_id')), p_items: items,
      p_recibe_nombre: String(fd.get('recibe_nombre') ?? ''), p_firma_path: firmaPath,
    });
    if (error) throw error;
    revalidatePath('/panel/pedidos');
    return { ok: true, mensaje: 'Entrega registrada', data: { remito: data } };
  } catch (e) {
    return { ok: false, error: errorDe(e) };
  }
}
