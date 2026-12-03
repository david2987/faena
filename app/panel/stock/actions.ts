'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

type R = Resultado<unknown>;

export async function registrarMovimiento(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('stock.mover');
  const p = z.object({
    tipo: z.enum(['ingreso', 'egreso', 'transferencia', 'ajuste']),
    material_id: z.string().uuid('Elegí un material'),
    deposito_id: z.string().uuid('Elegí un depósito'),
    deposito_destino_id: z.string().optional(),
    cantidad: z.coerce.number().refine((n) => n !== 0, 'Cantidad inválida'),
    observacion: z.string().optional(),
  }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  if (p.data.tipo !== 'ajuste' && p.data.cantidad <= 0) return { ok: false, error: 'La cantidad debe ser positiva' };
  if (p.data.tipo === 'transferencia' && (!p.data.deposito_destino_id || p.data.deposito_destino_id === p.data.deposito_id)) {
    return { ok: false, error: 'Elegí un depósito de destino distinto' };
  }
  const supabase = await createClient();
  const { data: m } = await supabase.from('materiales').select('costo_unitario').eq('id', p.data.material_id).single();
  const { error } = await supabase.from('stock_movimientos').insert({
    ...p.data, deposito_destino_id: p.data.tipo === 'transferencia' ? p.data.deposito_destino_id : null,
    empresa_id: perfil.empresa_id, costo_unitario: m?.costo_unitario, referencia_tipo: 'manual',
  });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/stock');
  return { ok: true, mensaje: 'Movimiento registrado' };
}

export async function crearDeposito(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('catalogo.gestionar');
  const nombre = String(fd.get('nombre') ?? '').trim();
  if (!nombre) return { ok: false, error: 'Nombre obligatorio' };
  const supabase = await createClient();
  const { error } = await supabase.from('depositos').insert({
    empresa_id: perfil.empresa_id, nombre, tipo: String(fd.get('tipo')), sitio_id: String(fd.get('sitio_id') || '') || null,
  });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/panel/stock');
  return { ok: true, mensaje: 'Depósito creado' };
}
