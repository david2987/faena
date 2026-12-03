import 'server-only';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
type Galletas = { name: string; value: string; options: CookieOptions }[];
import { cookies } from 'next/headers';

/** Cliente con la sesión del usuario: respeta RLS. Usar en Server Components y Server Actions. */
export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (list: Galletas) => {
        try {
          list.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // llamado desde un Server Component: el middleware refresca la sesión
        }
      },
    },
  });
}
