'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

type R = Resultado<unknown>;

export async function crearProveedor(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('compras.gestionar');
  const nombre = String(fd.get('nombre') ?? '').trim();
  if (!nombre) return { ok: false, error: 'Nombre obligatorio' };
  const supabase = await createClient();
  const { error } = await supabase.from('proveedores').insert({
    empresa_id: perfil.empresa_id, nombre, cuit: String(fd.get('cuit') || ''), contacto: String(fd.get('contacto') || ''),
    email: String(fd.get('email') || ''), telefono: String(fd.get('telefono') || ''),
  });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/compras');
  return { ok: true, mensaje: 'Proveedor creado' };
}

export async function crearOrden(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('compras.gestionar');
  const materiales = fd.getAll('material_id').map(String);
  const cantidades = fd.getAll('cantidad').map(Number);
  const costos = fd.getAll('costo').map(Number);
  const items = materiales.map((m, i) => ({ material_id: m, cantidad: cantidades[i], costo_unitario: costos[i] || 0 })).filter((i) => i.material_id && i.cantidad > 0);
  if (!items.length) return { ok: false, error: 'Agregá al menos un ítem' };
  const supabase = await createClient();
  const { data, error } = await supabase.from('ordenes_compra').insert({
    empresa_id: perfil.empresa_id, proveedor_id: String(fd.get('proveedor_id')), deposito_id: String(fd.get('deposito_id')),
    observaciones: String(fd.get('observaciones') || ''),
  }).select('id').single();
  if (error) return { ok: false, error: errorDe(error) };
  const { error: e2 } = await supabase.from('orden_compra_items').insert(items.map((i) => ({ ...i, empresa_id: perfil.empresa_id, orden_id: data.id })));
  if (e2) return { ok: false, error: errorDe(e2) };
  redirect(`/panel/compras/${data.id}`);
}

export async function cambiarEstadoOrden(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('compras.gestionar');
  const estado = String(fd.get('estado'));
  if (!['emitida', 'anulada'].includes(estado)) return { ok: false, error: 'Estado inválido' };
  const supabase = await createClient();
  const { error } = await supabase.from('ordenes_compra').update({ estado }).eq('id', String(fd.get('id')))
    .in('estado', estado === 'emitida' ? ['borrador'] : ['borrador', 'emitida']);
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath(`/panel/compras/${fd.get('id')}`);
  return { ok: true };
}

export async function recibirOrden(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('compras.gestionar');
  const items: { id: string; cantidad: number; costo_unitario: number }[] = [];
  for (const [k, v] of fd.entries()) {
    if (k.startsWith('rec_')) {
      const id = k.slice(4);
      items.push({ id, cantidad: Number(v), costo_unitario: Number(fd.get(`costo_${id}`)) });
    }
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc('recibir_orden_compra', {
    p_orden: String(fd.get('id')), p_items: items.filter((i) => i.cantidad > 0),
    p_factura: String(fd.get('factura') || '') || null, p_factura_fecha: String(fd.get('factura_fecha') || '') || null,
  });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath(`/panel/compras/${fd.get('id')}`);
  return { ok: true, mensaje: 'Recepción registrada: ingresó al depósito' };
}
