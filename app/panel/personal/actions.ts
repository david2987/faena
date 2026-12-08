'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { emailDeCelular, errorDe, requirePermiso, type Resultado } from '@/lib/auth';
import { subirArchivo } from '@/lib/storage';
import { claveCampo } from '@/lib/acceso';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { actualizarAcceso, altaUsuario } from '@/lib/usuarios';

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
 * Si ya tiene acceso, cada dato se cambia por separado: el rol solo, el PIN solo, o el
 * celular (que necesita un PIN, porque la contraseña se arma con celular + PIN).
 */
export async function darAccesoCampo(_: R | null, fd: FormData): Promise<R> {
  const perfil = await requirePermiso('personal.gestionar');
  const empleadoId = String(fd.get('empleado_id'));
  const celular = String(fd.get('celular') ?? '').replace(/\D/g, '');
  const pin = String(fd.get('pin') ?? '').trim();
  const rolId = String(fd.get('rol_id') ?? '');
  if (celular.length < 8) return { ok: false, error: 'Celular inválido (sólo números, con código de área)' };
  if (pin && !/^\d{6}$/.test(pin)) return { ok: false, error: 'El PIN debe tener 6 dígitos' };

  const supabase = await createClient();
  const [{ data: emp }, { data: rol }] = await Promise.all([
    supabase.from('empleados').select('id, nombre, apellido, estado').eq('id', empleadoId).maybeSingle(),
    supabase.from('roles').select('id, nombre, superficie').eq('id', rolId).maybeSingle(),
  ]);
  if (!emp) return { ok: false, error: 'Legajo inexistente' };
  if (emp.estado === 'baja') return { ok: false, error: 'El legajo está dado de baja' };
  if (!rol || rol.superficie !== 'campo') return { ok: false, error: 'Elegí un rol de campo' };

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch (e) {
    console.error('Acceso de campo falló:', e);
    return { ok: false, error: errorDe(e) };
  }
  const email = emailDeCelular(celular, perfil.empresa.codigo);
  const nombre = `${emp.nombre} ${emp.apellido}`;
  const enUso = 'Ese celular ya lo usa otra persona';
  const { data: existente, error: eBuscar } = await admin
    .from('perfiles').select('id, telefono, rol_id').eq('empresa_id', perfil.empresa_id).eq('empleado_id', empleadoId).maybeSingle();
  if (eBuscar) return { ok: false, error: errorDe(eBuscar) };
  if (!existente && !pin) return { ok: false, error: 'Escribí un PIN de 6 dígitos para darle acceso' };

  const cambiaCelular = !!existente && (existente.telefono ?? '').replace(/\D/g, '') !== celular;
  if (cambiaCelular && !pin) {
    return { ok: false, error: 'Para cambiar el celular escribí también un PIN (puede ser el mismo de antes)' };
  }

  const cambios: string[] = [];
  if (existente) {
    // Celular y/o PIN: se rearma la contraseña. Sólo el rol: no toca la contraseña.
    if (pin) {
      let clave: string;
      try {
        clave = claveCampo(celular, pin);
      } catch (e) {
        console.error('Acceso de campo falló:', e);
        return { ok: false, error: errorDe(e) };
      }
      const r = await actualizarAcceso({ id: existente.id, email, password: clave, enUso, empresaId: perfil.empresa_id });
      if (!r.ok) return r;
      cambios.push(cambiaCelular ? 'celular y PIN' : 'PIN');
    }
    if (existente.rol_id !== rol.id) cambios.push(`rol (ahora ${rol.nombre})`);
    const { error } = await admin.from('perfiles')
      .update({ rol_id: rol.id, nombre, telefono: celular, activo: true }).eq('id', existente.id);
    if (error) return { ok: false, error: errorDe(error) };
  } else {
    let clave: string;
    try {
      clave = claveCampo(celular, pin);
    } catch (e) {
      console.error('Acceso de campo falló:', e);
      return { ok: false, error: errorDe(e) };
    }
    const r = await altaUsuario({
      email, password: clave, enUso, metadata: { empleado_id: empleadoId },
      perfil: { empresa_id: perfil.empresa_id, rol_id: rol.id, nombre, telefono: celular, empleado_id: empleadoId },
    });
    if (!r.ok) return r;
  }
  await supabase.from('empleados').update({ telefono: celular }).eq('id', empleadoId);
  revalidatePath(`/panel/personal/${empleadoId}`);
  const codigo = perfil.empresa.codigo;
  if (existente && !cambios.length) return { ok: true, mensaje: 'No había cambios para guardar' };
  return {
    ok: true,
    mensaje: existente
      ? `Se cambió: ${cambios.join(', ')}.${pin ? ` Para entrar: código de empresa ${codigo}, celular ${celular} y el PIN nuevo` : ' El celular y el PIN siguen iguales'}`
      : `Acceso listo. Para entrar: código de empresa ${codigo}, celular y PIN`,
  };
}
