import { createServerClient, type CookieOptions } from '@supabase/ssr';
type Galletas = { name: string; value: string; options: CookieOptions }[];
import { NextResponse, type NextRequest } from 'next/server';
import { codigoDeHost, ENCABEZADO_EMPRESA, resolverDominioBase } from './lib/domain/plan';
import {
  aplicaCorteInactividad, COOKIE_ULTIMO_USO, debeRefrescarUltimoUso, leerUltimoUso, MAX_AGE_ULTIMO_USO_S, sesionInactivaVencida,
} from './lib/domain/sesion';

// /api/avisos y /api/whatsapp se autentican solos (secreto compartido / firma de Meta)
const PUBLICAS = ['/login', '/campo/login', '/r/', '/manifest.webmanifest', '/sw.js', '/offline', '/api/avisos/', '/api/whatsapp/'];

export async function middleware(request: NextRequest) {
  // Subdominio por empresa (limsur.jornix.app): se pasa el código a las páginas en un
  // encabezado interno. El que mande el navegador se descarta siempre.
  const codigo = codigoDeHost(request.headers.get('host'),
    resolverDominioBase(process.env.NEXT_PUBLIC_DOMINIO_BASE, process.env.NEXT_PUBLIC_APP_URL));
  const seguir = () => {
    const h = new Headers(request.headers);
    h.delete(ENCABEZADO_EMPRESA);
    if (codigo) h.set(ENCABEZADO_EMPRESA, codigo);
    return NextResponse.next({ request: { headers: h } });
  };

  let response = seguir();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return response; // sin configurar: la página /setup lo explica

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list: Galletas) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = seguir();
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const path = request.nextUrl.pathname;
  const esPublica = path === '/' || PUBLICAS.some((p) => path.startsWith(p));

  const ultimoUso = leerUltimoUso(request.cookies.get(COOKIE_ULTIMO_USO)?.value);
  const ahora = Date.now();

  if (user && aplicaCorteInactividad(path) && sesionInactivaVencida(ultimoUso, ahora)) {
    // 12 horas sin uso en la app de campo: se cierra la sesión sólo en este dispositivo.
    await supabase.auth.signOut({ scope: 'local' });
    const destino = request.nextUrl.clone();
    destino.pathname = '/campo/login';
    destino.search = '';
    destino.searchParams.set('next', path);
    destino.searchParams.set('motivo', 'inactividad');
    const redir = NextResponse.redirect(destino);
    response.cookies.getAll().forEach((c) => redir.cookies.set(c));
    redir.cookies.delete(COOKIE_ULTIMO_USO);
    return redir;
  }

  if (!user && !esPublica) {
    const destino = request.nextUrl.clone();
    destino.pathname = path.startsWith('/campo') ? '/campo/login' : '/login';
    destino.searchParams.set('next', path);
    const redir = NextResponse.redirect(destino);
    if (ultimoUso !== null) redir.cookies.delete(COOKIE_ULTIMO_USO);
    return redir;
  }

  if (user && !esPublica) {
    // Doble factor: con un factor verificado, la sesión tiene que haber ingresado el código.
    // (La base tampoco muestra datos en aal1: esto sólo lleva a la pantalla correcta.)
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
      if (path.startsWith('/api/')) return NextResponse.json({ error: 'Falta el código de doble factor' }, { status: 401 });
      const destino = request.nextUrl.clone();
      destino.pathname = '/login/verificar';
      destino.search = '';
      destino.searchParams.set('next', path);
      const redir = NextResponse.redirect(destino);
      response.cookies.getAll().forEach((c) => redir.cookies.set(c));
      return redir;
    }
  }

  if (!user) {
    // Sin sesión no hay uso que contar; así un login nuevo arranca de cero.
    if (ultimoUso !== null) response.cookies.delete(COOKIE_ULTIMO_USO);
  } else if (debeRefrescarUltimoUso(ultimoUso, ahora)) {
    // Cualquier uso con sesión cuenta (también /panel), pero el corte sólo se aplica en /campo.
    response.cookies.set(COOKIE_ULTIMO_USO, String(ahora), {
      path: '/', maxAge: MAX_AGE_ULTIMO_USO_S, httpOnly: true, sameSite: 'lax', secure: request.nextUrl.protocol === 'https:',
    });
  }
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icons/|.*\.(?:png|jpg|svg|ico)$).*)'],
};
