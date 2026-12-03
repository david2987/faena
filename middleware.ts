import { createServerClient, type CookieOptions } from '@supabase/ssr';
type Galletas = { name: string; value: string; options: CookieOptions }[];
import { NextResponse, type NextRequest } from 'next/server';

const PUBLICAS = ['/login', '/campo/login', '/r/', '/manifest.webmanifest', '/sw.js', '/offline'];

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return response; // sin configurar: la página /setup lo explica

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list: Galletas) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const path = request.nextUrl.pathname;
  const esPublica = path === '/' || PUBLICAS.some((p) => path.startsWith(p));

  if (!user && !esPublica) {
    const destino = request.nextUrl.clone();
    destino.pathname = path.startsWith('/campo') ? '/campo/login' : '/login';
    destino.searchParams.set('next', path);
    return NextResponse.redirect(destino);
  }
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icons/|.*\.(?:png|jpg|svg|ico)$).*)'],
};
