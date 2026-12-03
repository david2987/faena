'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

type R = Resultado<unknown>;
const esquema = z.object({
  codigo: z.string().trim().min(1, 'Código obligatorio'),
  nombre: z.string().trim().min(1, 'Nombre obligatorio'),
  categoria: z.string().trim().optional(),
  tipo: z.enum(['material', 'epp', 'herramienta']),
  unidad: z.string().trim().min(1).default('u'),
  costo_unitario: z.coerce.number().min(0).default(0),
  stock_minimo: z.coerce.number().min(0).default(0),
});

export async function guardarMaterial(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('catalogo.gestionar');
  const p = esquema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const supabase = await createClient();
  const id = String(fd.get('id') ?? '');
  const datos = { ...p.data, activo: fd.has('activo') ? fd.getAll('activo').includes('on') : true };
  const { error } = id
    ? await supabase.from('materiales').update(datos).eq('id', id)
    : await supabase.from('materiales').insert({ ...datos, empresa_id: perfil.empresa_id });
  if (error) return { ok: false, error: error.code === '23505' ? 'El código ya existe' : errorDe(error) };
  revalidatePath('/panel/catalogo');
  return { ok: true, mensaje: id ? 'Material actualizado' : 'Material creado' };
}
