'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { fechaOpc, id, leer, numero, texto, textoLibre, textoOpc } from '@/lib/validacion';

type R = Resultado<unknown>;

const esquemaProveedor = z.object({
  nombre: texto('Nombre obligatorio', 200),
  cuit: textoLibre(20),
  contacto: textoLibre(200),
  email: textoLibre(320),
  telefono: textoLibre(50),
});

export async function crearProveedor(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('compras.gestionar');
  const p = leer(esquemaProveedor, fd);
  if (!p.ok) return p;
  const supabase = await createClient();
  const { error } = await supabase.from('proveedores').insert({ empresa_id: perfil.empresa_id, ...p.data });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/compras');
  return { ok: true, mensaje: 'Proveedor creado' };
}

const esquemaOrden = z.object({
  proveedor_id: id('Elegí el proveedor'),
  deposito_id: id('Elegí el depósito'),
  observaciones: textoLibre(),
});

const esquemaItemOrden = z.object({ material_id: z.union([z.literal(''), z.guid()]), cantidad: numero(), costo_unitario: numero() });

export async function crearOrden(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('compras.gestionar');
  const p = leer(esquemaOrden, fd);
  if (!p.ok) return p;
  const materiales = fd.getAll('material_id').map(String);
  const cantidades = fd.getAll('cantidad');
  const costos = fd.getAll('costo');
  const leidos = z.array(esquemaItemOrden).safeParse(
    materiales.map((m, i) => ({ material_id: m, cantidad: cantidades[i], costo_unitario: costos[i] })),
  );
  if (!leidos.success) return { ok: false, error: 'Revisá los ítems: hay una cantidad o un costo inválido' };
  const items = leidos.data.filter((i) => i.material_id && i.cantidad > 0);
  if (!items.length) return { ok: false, error: 'Agregá al menos un ítem' };
  const supabase = await createClient();
  const { data, error } = await supabase.from('ordenes_compra').insert({ empresa_id: perfil.empresa_id, ...p.data }).select('id').single();
  if (error) return { ok: false, error: errorDe(error) };
  const { error: e2 } = await supabase.from('orden_compra_items').insert(items.map((i) => ({ ...i, empresa_id: perfil.empresa_id, orden_id: data.id })));
  if (e2) return { ok: false, error: errorDe(e2) };
  redirect(`/panel/compras/${data.id}`);
}

const esquemaEstado = z.object({
  id: id('Orden inválida'),
  estado: z.enum(['emitida', 'anulada'], { error: 'Estado inválido' }),
});

export async function cambiarEstadoOrden(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('compras.gestionar');
  const p = leer(esquemaEstado, fd);
  if (!p.ok) return p;
  const { id: orden, estado } = p.data;
  const supabase = await createClient();
  const { error } = await supabase.from('ordenes_compra').update({ estado }).eq('id', orden)
    .in('estado', estado === 'emitida' ? ['borrador'] : ['borrador', 'emitida']);
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath(`/panel/compras/${orden}`);
  return { ok: true };
}

const esquemaRecepcion = z.object({
  id: id('Orden inválida'),
  factura: textoOpc(100),
  factura_fecha: fechaOpc('Fecha de factura inválida'),
});

export async function recibirOrden(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('compras.gestionar');
  const p = leer(esquemaRecepcion, fd);
  if (!p.ok) return p;
  const items: { id: string; cantidad: number; costo_unitario: number }[] = [];
  for (const [k, v] of fd.entries()) {
    if (!k.startsWith('rec_')) continue;
    const item = z.object({ id: z.guid(), cantidad: numero(), costo_unitario: numero() })
      .safeParse({ id: k.slice(4), cantidad: v, costo_unitario: fd.get(`costo_${k.slice(4)}`) });
    if (!item.success) return { ok: false, error: 'Revisá los ítems: hay una cantidad o un costo inválido' };
    items.push(item.data);
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc('recibir_orden_compra', {
    p_orden: p.data.id, p_items: items.filter((i) => i.cantidad > 0),
    p_factura: p.data.factura, p_factura_fecha: p.data.factura_fecha,
  });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath(`/panel/compras/${p.data.id}`);
  return { ok: true, mensaje: 'Recepción registrada: ingresó al depósito' };
}
