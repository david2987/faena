'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { emailDeCelular, errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { subirArchivo } from '@/lib/storage';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

type R = Resultado<unknown>;
const num = z.coerce.number().min(0).default(0);
const numNull = z.preprocess((v) => (v === '' || v == null ? null : Number(v)), z.number().min(0).nullable());

const esquema = z.object({
  legajo: z.string().trim().min(1, 'Legajo obligatorio'),
  nombre: z.string().trim().min(1, 'Nombre obligatorio'),
  apellido: z.string().trim().min(1, 'Apellido obligatorio'),
  dni: z.string().trim().optional(),
  cuil: z.string().trim().optional(),
  puesto: z.string().trim().optional(),
  fecha_ingreso: z.string().optional().transform((v) => v || null),
  zona_id: z.string().optional().transform((v) => v || null),
  telefono: z.string().trim().optional(),
  email: z.string().trim().optional(),
  estado: z.enum(['activo', 'licencia', 'baja']).default('activo'),
  modalidad: z.enum(['hora', 'jornal', 'mensual']),
  valor_hora: num, valor_jornal: num, sueldo_mensual: num,
  recargo_extra_pct: numNull, recargo_nocturno_pct: numNull, recargo_feriado_pct: numNull,
});

function leer(fd: FormData) {
  const p = esquema.safeParse(Object.fromEntries(fd));
  return p.success ? { ok: true as const, data: { ...p.data, es_cubrefaltas: fd.get('es_cubrefaltas') === 'on' } } : { ok: false as const, error: p.error.issues[0].message };
}

export async function crearEmpleado(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('personal.gestionar');
  const p = leer(fd);
  if (!p.ok) return p;
  const supabase = await createClient();
  const { data, error } = await supabase.from('empleados').insert({ ...p.data, empresa_id: perfil.empresa_id }).select('id').single();
  if (error) return { ok: false, error: error.code === '23505' ? 'Ya existe ese legajo' : errorDe(error) };
  redirect(`/panel/personal/${data.id}`);
}

export async function editarEmpleado(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('personal.gestionar');
  const id = String(fd.get('id'));
  const p = leer(fd);
  if (!p.ok) return p;
  const supabase = await createClient();
  const { error } = await supabase.from('empleados').update(p.data).eq('id', id);
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath(`/panel/personal/${id}`);
  return { ok: true, mensaje: 'Guardado' };
}

export async function guardarSitios(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('personal.gestionar');
  const id = String(fd.get('id'));
  const sitios = fd.getAll('sitios').map(String);
  const supabase = await createClient();
  await supabase.from('empleado_sitios').delete().eq('empleado_id', id);
  if (sitios.length) {
    const { error } = await supabase.from('empleado_sitios').insert(sitios.map((s) => ({ empleado_id: id, sitio_id: s, empresa_id: perfil.empresa_id })));
    if (error) return { ok: false, error: errorDe(error) };
  }
  revalidatePath(`/panel/personal/${id}`);
  return { ok: true, mensaje: sitios.length ? `${sitios.length} sitios habilitados` : 'Sin restricción: ficha en el sitio más cercano' };
}

export async function agregarDocumento(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('personal.gestionar');
  const id = String(fd.get('empleado_id'));
  try {
    const path = await subirArchivo(perfil.empresa_id, 'documentos', fd.get('archivo') as File | null);
    const supabase = await createClient();
    const { error } = await supabase.from('empleado_documentos').insert({
      empresa_id: perfil.empresa_id, empleado_id: id, tipo: String(fd.get('tipo')), descripcion: String(fd.get('descripcion') || ''),
      vence_el: String(fd.get('vence_el') || '') || null, archivo_path: path,
    });
    if (error) throw error;
  } catch (e) {
    return { ok: false, error: errorDe(e) };
  }
  revalidatePath(`/panel/personal/${id}`);
  return { ok: true, mensaje: 'Documento agregado' };
}

export async function eliminarDocumento(_: R | null, fd: FormData): Promise<R> {
  await requirePermiso('personal.gestionar');
  const supabase = await createClient();
  const { error } = await supabase.from('empleado_documentos').delete().eq('id', String(fd.get('id')));
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath(`/panel/personal/${fd.get('empleado_id')}`);
  return { ok: true };
}

/**
 * Acceso a la app de campo con celular + PIN de 6 dígitos.
 * Crea (o actualiza) el usuario de Supabase Auth con email sintético y PIN como contraseña.
 */
export async function darAccesoCampo(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('personal.gestionar');
  const empleadoId = String(fd.get('empleado_id'));
  const celular = String(fd.get('celular') ?? '').replace(/\D/g, '');
  const pin = String(fd.get('pin') ?? '');
  const rolId = String(fd.get('rol_id') ?? '');
  if (celular.length < 8) return { ok: false, error: 'Celular inválido (sólo números, con código de área)' };
  if (!/^\d{6}$/.test(pin)) return { ok: false, error: 'El PIN debe tener 6 dígitos' };

  const supabase = await createClient();
  const [{ data: emp }, { data: rol }] = await Promise.all([
    supabase.from('empleados').select('id, nombre, apellido').eq('id', empleadoId).single(),
    supabase.from('roles').select('id, superficie').eq('id', rolId).single(),
  ]);
  if (!emp || !rol) return { ok: false, error: 'Datos inválidos' };
  if (rol.superficie !== 'campo') return { ok: false, error: 'El rol debe ser de campo' };

  const admin = createAdminClient();
  const email = emailDeCelular(celular);
  const { data: existente } = await admin.from('perfiles').select('id, empresa_id').eq('empleado_id', empleadoId).maybeSingle();
  let userId = existente?.id as string | undefined;
  if (userId) {
    const { error } = await admin.auth.admin.updateUserById(userId, { email, password: pin, email_confirm: true });
    if (error) return { ok: false, error: errorDe(error) };
  } else {
    const { data, error } = await admin.auth.admin.createUser({ email, password: pin, email_confirm: true, user_metadata: { empleado_id: empleadoId } });
    if (error) return { ok: false, error: error.message.includes('already') ? 'Ese celular ya tiene un usuario' : errorDe(error) };
    userId = data.user.id;
  }
  const { error } = await admin.from('perfiles').upsert({
    id: userId, empresa_id: perfil.empresa_id, rol_id: rolId, nombre: `${emp.nombre} ${emp.apellido}`,
    telefono: celular, empleado_id: empleadoId, activo: true,
  });
  if (error) return { ok: false, error: errorDe(error) };
  await supabase.from('empleados').update({ telefono: celular }).eq('id', empleadoId);
  revalidatePath(`/panel/personal/${empleadoId}`);
  return { ok: true, mensaje: 'Acceso a la app de campo listo' };
}
