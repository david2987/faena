import 'server-only';
import { createClient } from '@supabase/supabase-js';

/**
 * Cliente con service role: SALTEA RLS. Usar sólo para alta de usuarios y el formulario
 * público de reclamos por QR. Nunca importarlo desde un componente cliente.
 */
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) {
    throw new Error('Falta la variable SUPABASE_SERVICE_ROLE_KEY en el servidor (en Cloudflare: Workers → faena → Settings → Variables and Secrets, tipo Secret)');
  }
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
