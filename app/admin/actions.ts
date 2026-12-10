'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { DOMINIO_CAMPO, errorDe, type Resultado } from '@/lib/auth';
import { numeroWhatsapp } from '@/lib/domain/avisos';
import { requireAdminPlataforma } from '@/lib/plataforma';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { mensajeAuth } from '@/lib/usuarios';
import { configWhatsapp, enviarPlantilla } from '@/lib/whatsapp';
import { enteroOpc, fecha, fechaOpc, id, leer, numero, texto, textoLibre, textoOpc } from '@/lib/validacion';

type R = Resultado<unknown>;

const clavePlan = z.string({ error: 'Plan inválido' }).trim().toLowerCase().regex(/^[a-z0-9_]{2,30}$/, { error: 'Plan inválido' });
const moneda = z.string({ error: 'Moneda inválida' }).trim().toUpperCase().regex(/^[A-Z]{3}$/, { error: 'Moneda inválida (código de 3 letras, ej. USD)' });

const esquemaEmpresa = z.object({
  empresa: texto('Indicá el nombre de la empresa', 200),
  codigo: z
    .string()
    .trim()
    .toUpperCase()
    .optional()
    .transform((v) => v || null)
    .pipe(z.string().regex(/^[A-Z0-9]{3,10}$/, { error: 'El código tiene entre 3 y 10 letras o números' }).nullable()),
  plan: clavePlan,
  nombre: texto('Indicá el nombre de quien administra la empresa', 200),
  email: z.string({ error: 'Email inválido' }).trim().toLowerCase().pipe(z.email({ error: 'Email inválido' })),
  password: z.string({ error: 'La contraseña debe tener al menos 8 caracteres' })
    .min(8, { error: 'La contraseña debe tener al menos 8 caracteres' }).max(200),
});

/**
 * Alta de una empresa cliente con su usuario de Dirección (equivale a `npm run bootstrap`).
 * Usa service role porque crea el usuario de Auth; la función SQL crea roles, zona,
 * depósito y parámetros del cotizador en una transacción, con el plan elegido.
 */
export async function crearEmpresa(_: R | null, fd: FormData): Promise<R> {
  await requireAdminPlataforma();
  const p = leer(esquemaEmpresa, fd);
  if (!p.ok) return p;
  const { empresa, codigo, plan, nombre, email, password } = p.data;
  if (email.endsWith(`@${DOMINIO_CAMPO}`)) return { ok: false, error: 'Ese dominio está reservado para la app de campo' };

  try {
    const admin = createAdminClient();
    const { data: u, error: eu } = await admin.auth.admin.createUser({
      email, password, email_confirm: true, user_metadata: { nombre },
    });
    if (eu || !u.user) return { ok: false, error: mensajeAuth(eu, 'Ese email ya tiene un usuario: usá otro para la Dirección de la empresa nueva') };
    const { data: empresaId, error: ee } = await admin.rpc('crear_empresa', {
      p_nombre: empresa, p_user_id: u.user.id, p_nombre_usuario: nombre, p_email: email, p_codigo: codigo, p_plan: plan,
    });
    if (ee) {
      await admin.auth.admin.deleteUser(u.user.id);
      return { ok: false, error: errorDe(ee) };
    }
    const { data: emp } = await admin.from('empresas').select('codigo, vence_el').eq('id', empresaId as string).single();
    revalidatePath('/admin');
    const vence = emp?.vence_el ? ` La prueba vence el ${emp.vence_el.split('-').reverse().join('/')}.` : '';
    return { ok: true, mensaje: `Empresa creada con el código ${emp?.codigo}. Ya puede ingresar ${email} en /login.${vence}` };
  } catch (e) {
    console.error('Alta de empresa falló:', e);
    return { ok: false, error: errorDe(e) };
  }
}

const esquemaEstado = z.object({
  empresa_id: id('Empresa inválida'),
  activa: z.enum(['0', '1']).transform((v) => v === '1'),
  motivo: textoLibre(300),
});

export async function cambiarEstadoEmpresa(_: R | null, fd: FormData): Promise<R> {
  await requireAdminPlataforma();
  const p = leer(esquemaEstado, fd);
  if (!p.ok) return p;
  const { empresa_id, activa, motivo } = p.data;
  if (!activa && !motivo) return { ok: false, error: 'Indicá el motivo de la suspensión' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('plataforma_cambiar_estado', { p_empresa: empresa_id, p_activa: activa, p_motivo: motivo || null });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/admin', 'layout');
  return { ok: true, mensaje: activa ? 'Empresa reactivada' : 'Empresa suspendida: sus usuarios ya no pueden entrar' };
}

const esquemaPlanEmpresa = z.object({
  empresa_id: id('Empresa inválida'),
  plan: clavePlan,
  vence_el: fechaOpc('Fecha de vencimiento inválida'),
});

/** Cambia el plan y el vencimiento (vacío = sin vencimiento). Bajar de plan no borra datos. */
export async function cambiarPlanEmpresa(_: R | null, fd: FormData): Promise<R> {
  await requireAdminPlataforma();
  const p = leer(esquemaPlanEmpresa, fd);
  if (!p.ok) return p;
  const supabase = await createClient();
  const { error } = await supabase.rpc('plataforma_cambiar_plan', { p_empresa: p.data.empresa_id, p_plan: p.data.plan, p_vence_el: p.data.vence_el });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/admin', 'layout');
  return { ok: true, mensaje: 'Plan actualizado' };
}

const esquemaPago = z.object({
  empresa_id: id('Empresa inválida'),
  fecha: fecha('Fecha del pago inválida'),
  monto: numero('Monto inválido'),
  moneda,
  cubre_hasta: fecha('Indicá hasta qué fecha cubre el pago'),
  medio: textoOpc(100),
  nota: textoOpc(500),
});

/** Registra un pago: extiende el vencimiento y reactiva si estaba suspendida por vencimiento. */
export async function registrarPago(_: R | null, fd: FormData): Promise<R> {
  await requireAdminPlataforma();
  const p = leer(esquemaPago, fd);
  if (!p.ok) return p;
  const d = p.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc('plataforma_registrar_pago', {
    p_empresa: d.empresa_id, p_monto: d.monto, p_moneda: d.moneda, p_cubre_hasta: d.cubre_hasta,
    p_medio: d.medio, p_nota: d.nota, p_fecha: d.fecha,
  });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/admin', 'layout');
  return { ok: true, mensaje: 'Pago registrado: el vencimiento quedó actualizado' };
}

const esquemaPlan = z.object({
  clave: clavePlan,
  nombre: texto('Indicá el nombre del plan', 60),
  descripcion: textoOpc(200),
  precio_mensual: z.preprocess((v) => (v === '' || v == null ? null : v), z.coerce.number({ error: 'Precio inválido' }).min(0).nullable()),
  moneda,
  max_empleados: enteroOpc('Límite de empleados inválido'),
  max_sitios: enteroOpc('Límite de sitios inválido'),
  max_usuarios: enteroOpc('Límite de usuarios inválido').refine((v) => v == null || v >= 1, { error: 'Al menos 1 usuario de oficina' }),
  dias_prueba: enteroOpc('Días de prueba inválidos').refine((v) => v == null || v > 0, { error: 'Días de prueba: vacío o más de 0' }),
  dias_gracia: enteroOpc('Días de gracia inválidos').transform((v) => v ?? 7),
  orden: enteroOpc('Orden inválido').transform((v) => v ?? 0),
  activo: z.string().optional().transform((v) => v === 'on'),
});

export async function guardarPlan(_: R | null, fd: FormData): Promise<R> {
  await requireAdminPlataforma();
  const p = leer(esquemaPlan, fd);
  if (!p.ok) return p;
  const d = p.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc('plataforma_guardar_plan', {
    p_clave: d.clave, p_nombre: d.nombre, p_descripcion: d.descripcion, p_precio: d.precio_mensual, p_moneda: d.moneda,
    p_max_empleados: d.max_empleados, p_max_sitios: d.max_sitios, p_max_usuarios: d.max_usuarios,
    p_dias_prueba: d.dias_prueba, p_dias_gracia: d.dias_gracia, p_orden: d.orden, p_activo: d.activo,
  });
  if (error) return { ok: false, error: errorDe(error) };
  revalidatePath('/admin', 'layout');
  return { ok: true, mensaje: `Plan ${d.nombre} guardado` };
}

/** Mensaje de prueba por WhatsApp a un número (backoffice: verificar la integración). */
export async function probarWhatsapp(_: R | null, fd: FormData): Promise<R> {
  await requireAdminPlataforma();
  const c = configWhatsapp();
  if (!c) return { ok: false, error: 'Faltan WHATSAPP_TOKEN y/o WHATSAPP_PHONE_ID en el servidor' };
  const numero = numeroWhatsapp(String(fd.get('numero') ?? '').slice(0, 40));
  if (!numero) return { ok: false, error: 'Número inválido' };
  const plantilla = fd.get('plantilla') === 'hello_world' ? 'hello_world' : c.plantilla;
  const params = plantilla === 'hello_world' ? [] : ['Jornix', 'Mensaje de prueba', 'Si te llegó, los avisos por WhatsApp funcionan.'];
  const r = await enviarPlantilla(c, numero, params, plantilla);
  if (!r.ok) return { ok: false, error: `Meta rechazó el envío: ${r.error}` };
  return { ok: true, mensaje: `Meta aceptó el mensaje (${r.id ?? 'sin id'}). Si no llega: el número tiene que tener WhatsApp y, con un número de prueba de Meta, estar en la lista de destinatarios permitidos.` };
}
