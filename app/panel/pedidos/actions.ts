'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { subirDataUrl } from '@/lib/storage';
import { createClient } from '@/lib/supabase/server';
import { id, itemsConPrefijo, leer, texto, textoLibre } from '@/lib/validacion';

type R = Resultado<unknown>;

export async function aprobarPedido(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('pedidos.aprobar');
  const p = leer(z.object({ id: id('Pedido inválido') }), fd);
  if (!p.ok) return p;
  const leidos = itemsConPrefijo(fd, 'aprob_');
  if (!leidos.ok) return leidos;
  const items = leidos.data.map((i) => ({ id: i.id, cantidad_aprobada: i.valor }));
  const supabase = await createClient();
  const { error } = await supabase.rpc('resolver_pedido', { p_pedido: p.data.id, p_aprobar: true, p_items: items });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/pedidos');
  return { ok: true, mensaje: 'Pedido aprobado' };
}

export async function rechazarPedido(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('pedidos.aprobar');
  const p = leer(z.object({ id: id('Pedido inválido'), motivo: textoLibre(1000) }), fd);
  if (!p.ok) return p;
  const supabase = await createClient();
  const { error } = await supabase.rpc('resolver_pedido', { p_pedido: p.data.id, p_aprobar: false, p_motivo: p.data.motivo });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/pedidos');
  return { ok: true, mensaje: 'Pedido rechazado' };
}

const esquemaEntrega = z.object({
  id: id('Pedido inválido'),
  deposito_id: id('Elegí el depósito'),
  recibe_nombre: textoLibre(200),
  firma: texto('Falta la firma de quien recibe', 1_500_000),
});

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
    revalidatePath('/panel/pedidos');
    return { ok: true, mensaje: 'Entrega registrada', data: { remito: data } };
  } catch (e) {
    return { ok: false, error: errorDe(e) };
  }
}
