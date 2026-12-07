'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { DOMINIO_CAMPO, errorDe, type Resultado } from '@/lib/auth';
import { requireAdminPlataforma } from '@/lib/plataforma';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { mensajeAuth } from '@/lib/usuarios';
import { id, leer, texto, textoLibre } from '@/lib/validacion';

type R = Resultado<unknown>;

const esquemaEmpresa = z.object({
  empresa: texto('Indicá el nombre de la empresa', 200),
  codigo: z
    .string()
    .trim()
    .toUpperCase()
    .optional()
    .transform((v) => v || null)
    .pipe(z.string().regex(/^[A-Z0-9]{3,10}$/, { error: 'El código tiene entre 3 y 10 letras o números' }).nullable()),
  nombre: texto('Indicá el nombre de quien administra la empresa', 200),
  email: z.string({ error: 'Email inválido' }).trim().toLowerCase().pipe(z.email({ error: 'Email inválido' })),
  password: z.string({ error: 'La contraseña debe tener al menos 8 caracteres' })
    .min(8, { error: 'La contraseña debe tener al menos 8 caracteres' }).max(200),
});

/**
 * Alta de una empresa cliente con su usuario de Dirección (equivale a `npm run bootstrap`).
 * Usa service role porque crea el usuario de Auth; la función SQL crea roles, zona,
 * depósito y parámetros del cotizador en una transacción.
 */
export async function crearEmpresa(_: R | null, fd: FormData): Promise<R> {
  await requireAdminPlataforma();
  const p = leer(esquemaEmpresa, fd);
  if (!p.ok) return p;
  const { empresa, codigo, nombre, email, password } = p.data;
  if (email.endsWith(`@${DOMINIO_CAMPO}`)) return { ok: false, error: 'Ese dominio está reservado para la app de campo' };

  try {
    const admin = createAdminClient();
    const { data: u, error: eu } = await admin.auth.admin.createUser({
      email, password, email_confirm: true, user_metadata: { nombre },
    });
    if (eu || !u.user) return { ok: false, error: mensajeAuth(eu, 'Ese email ya tiene un usuario: usá otro para la Dirección de la empresa nueva') };
    const { data: empresaId, error: ee } = await admin.rpc('crear_empresa', {
      p_nombre: empresa, p_user_id: u.user.id, p_nombre_usuario: nombre, p_email: email, p_codigo: codigo,
    });
    if (ee) {
      await admin.auth.admin.deleteUser(u.user.id);
      return { ok: false, error: errorDe(ee) };
    }
    const { data: emp } = await admin.from('empresas').select('codigo').eq('id', empresaId as string).single();
    revalidatePath('/admin');
    return { ok: true, mensaje: `Empresa creada con el código ${emp?.codigo}. Ya puede ingresar ${email} en /login.` };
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
  revalidatePath('/admin');
  return { ok: true, mensaje: activa ? 'Empresa reactivada' : 'Empresa suspendida: sus usuarios ya no pueden entrar' };
}
