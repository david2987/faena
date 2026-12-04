import 'server-only';
import { createHmac } from 'node:crypto';
import { headers } from 'next/headers';
import { createAdminClient } from './supabase/admin';

/**
 * Contraseña real de un usuario de campo: HMAC(secreto del servidor, celular:PIN).
 * El PIN de 6 dígitos nunca llega a Supabase Auth, así que no se puede probar a fuerza
 * bruta contra la API pública de Supabase: sólo a través de esta app, que limita intentos.
 */
export function claveCampo(celular: string, pin: string): string {
  const secreto = process.env.CAMPO_PIN_SECRETO || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secreto) throw new Error('Falta la variable CAMPO_PIN_SECRETO en el servidor (Variables and Secrets del worker)');
  return 'jx1.' + createHmac('sha256', secreto).update(`${celular.replace(/\D/g, '')}:${pin}`).digest('base64url');
}

const VENTANA_MIN = 15;

/** IP del visitante según el proxy (Cloudflare o genérico). */
export async function ipCliente(): Promise<string> {
  const h = await headers();
  return h.get('cf-connecting-ip') || h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'desconocida';
}

/** true si alguna clave superó su máximo de fallos en los últimos 15 minutos. */
export async function accesoBloqueado(limites: { clave: string; max: number }[]): Promise<boolean> {
  try {
    const admin = createAdminClient();
    const desde = new Date(Date.now() - VENTANA_MIN * 60000).toISOString();
    for (const l of limites) {
      const { count, error } = await admin.from('intentos_acceso').select('id', { count: 'exact', head: true })
        .eq('clave', l.clave).gte('creado', desde);
      if (error) throw error;
      if ((count ?? 0) >= l.max) return true;
    }
    return false;
  } catch (e) {
    // Sin la migración 0014 no se bloquea, pero queda registrado
    console.error('Límite de intentos no disponible (¿falta la migración 0014?):', (e as Error).message);
    return false;
  }
}

export async function registrarFallo(claves: string[]): Promise<void> {
  try {
    await createAdminClient().from('intentos_acceso').insert(claves.map((clave) => ({ clave })));
  } catch (e) {
    console.error('No se pudo registrar el intento fallido:', (e as Error).message);
  }
}

export async function limpiarFallos(clave: string): Promise<void> {
  try {
    await createAdminClient().from('intentos_acceso').delete().eq('clave', clave);
  } catch { /* sin efecto */ }
}

export const MENSAJE_BLOQUEO = `Demasiados intentos fallidos. Esperá ${VENTANA_MIN} minutos y volvé a probar.`;
