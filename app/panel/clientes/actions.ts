'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { DOMINIO_CAMPO, errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { altaUsuario } from '@/lib/usuarios';

type R = Resultado<unknown>;

export async function guardarCliente(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('clientes.gestionar');
  const datos = {
    nombre: String(fd.get('nombre') ?? '').trim(), cuit: String(fd.get('cuit') || ''), contacto: String(fd.get('contacto') || ''),
    email: String(fd.get('email') || ''), telefono: String(fd.get('telefono') || ''), direccion: String(fd.get('direccion') || ''), notas: String(fd.get('notas') || ''),
  };
  if (!datos.nombre) return { ok: false, error: 'Nombre obligatorio' };
  const supabase = await createClient();
  const id = String(fd.get('id') ?? '');
  if (id) {
    const { error } = await supabase.from('clientes').update(datos).eq('id', id);
    if (error) return { ok: false, error: errorDe(error) };
    revalidatePath(`/panel/clientes/${id}`);
    return { ok: true, mensaje: 'Guardado' };
  }
  const { data, error } = await supabase.from('clientes').insert({ ...datos, empresa_id: perfil.empresa_id }).select('id').single();
  if (error) return { ok: false, error: errorDe(error) };
  redirect(`/panel/clientes/${data.id}`);
}

const sitioEsquema = z.object({
  nombre: z.string().trim().min(1, 'Nombre obligatorio'),
  direccion: z.string().optional(),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radio_m: z.coerce.number().int().min(20).max(5000),
  zona_horaria: z.string().min(3),
  zona_id: z.string().optional().transform((v) => v || null),
  reclamos_limite_hora: z.coerce.number().int().min(1).max(100).default(10),
  codigo: z.string().trim().max(12, 'El código tiene hasta 12 caracteres').regex(/^[A-Za-z0-9 -]*$/, 'Código: sólo letras, números y guiones').optional(),
});

export async function guardarSitio(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('clientes.gestionar');
  const p = sitioEsquema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  let poligono = null;
  const polTxt = String(fd.get('poligono') ?? '').trim();
  if (polTxt) {
    try {
      poligono = JSON.parse(polTxt);
      if (!Array.isArray(poligono) || poligono.length < 3) throw new Error();
    } catch {
      return { ok: false, error: 'Polígono inválido: usá [[lat,lng],[lat,lng],...] con al menos 3 puntos' };
    }
  }
  const supabase = await createClient();
  const id = String(fd.get('id') ?? '');
  const { codigo, ...resto } = p.data;
  // Vacío = lo genera la base (zona + número); en una edición, vacío deja el que tenía
  const datos = { ...resto, poligono, activo: fd.get('activo') !== 'no', ...(codigo ? { codigo } : {}) };
  const errorSitio = (e: { code?: string; message?: string }) => (e.code === '23505' && /codigo/.test(e.message ?? '') ? 'Ya hay otro sitio con ese código' : errorDe(e));
  if (id) {
    const { error } = await supabase.from('sitios').update(datos).eq('id', id);
    if (error) return { ok: false, error: errorSitio(error) };
    revalidatePath(`/panel/clientes/sitio/${id}`);
    return { ok: true, mensaje: 'Sitio guardado' };
  }
  const { data, error } = await supabase.from('sitios').insert({ ...datos, empresa_id: perfil.empresa_id, cliente_id: String(fd.get('cliente_id') || '') || null }).select('id').single();
  if (error) return { ok: false, error: errorSitio(error) };
  redirect(`/panel/clientes/sitio/${data.id}`);
}

export async function guardarContratado(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('clientes.gestionar');
  const sitio = String(fd.get('sitio_id'));
  const material = String(fd.get('material_id'));
  const cantidad = Number(fd.get('cantidad_mensual'));
  const supabase = await createClient();
  const { error } = cantidad > 0
    ? await supabase.from('sitio_contratado').upsert({ empresa_id: perfil.empresa_id, sitio_id: sitio, material_id: material, cantidad_mensual: cantidad }, { onConflict: 'sitio_id,material_id' })
    : await supabase.from('sitio_contratado').delete().eq('sitio_id', sitio).eq('material_id', material);
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath(`/panel/clientes/sitio/${sitio}`);
  return { ok: true };
}

export async function regenerarQr(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('clientes.gestionar');
  const id = String(fd.get('id'));
  const token = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const supabase = await createClient();
  const { error } = await supabase.from('sitios').update({ qr_token: token }).eq('id', id);
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath(`/panel/clientes/sitio/${id}`);
  return { ok: true, mensaje: 'QR regenerado: el anterior deja de funcionar' };
}

/** Usuario del portal para el cliente (email + contraseña). */
export async function crearUsuarioPortal(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('clientes.gestionar');
  const email = String(fd.get('email') ?? '').trim().toLowerCase();
  const password = String(fd.get('password') ?? '');
  const clienteId = String(fd.get('cliente_id') ?? '');
  if (!email.includes('@')) return { ok: false, error: 'Email inválido' };
  if (email.endsWith(`@${DOMINIO_CAMPO}`)) return { ok: false, error: 'Ese dominio está reservado para la app de campo' };
  if (password.length < 8) return { ok: false, error: 'La contraseña debe tener al menos 8 caracteres' };
  const supabase = await createClient();
  // Ambos pasan por RLS: el cliente y el rol tienen que ser de esta empresa
  const [{ data: cliente }, { data: rol }] = await Promise.all([
    supabase.from('clientes').select('id').eq('id', clienteId).maybeSingle(),
    supabase.from('roles').select('id').eq('clave', 'cliente').eq('superficie', 'portal').maybeSingle(),
  ]);
  if (!cliente) return { ok: false, error: 'Cliente inexistente' };
  if (!rol) return { ok: false, error: 'No existe el rol Cliente' };
  const r = await altaUsuario({
    email, password,
    perfil: { empresa_id: perfil.empresa_id, rol_id: rol.id, nombre: String(fd.get('nombre') ?? '').trim() || email, email, cliente_id: cliente.id },
  });
  if (!r.ok) return r;
  revalidatePath(`/panel/clientes/${clienteId}`);
  return { ok: true, mensaje: 'Usuario del portal creado' };
}
