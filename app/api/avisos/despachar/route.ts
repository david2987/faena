import { NextResponse } from 'next/server';
import { despacharPendientes } from '@/lib/avisos';

/**
 * Lo llama la base (pg_net) al crearse un aviso y el cron de reintentos.
 * Protegido con el secreto compartido AVISOS_SECRETO (= sistema_parametros.avisos_secreto).
 */
export async function POST(req: Request) {
  const secreto = process.env.AVISOS_SECRETO;
  if (!secreto || secreto.length < 24) return NextResponse.json({ error: 'AVISOS_SECRETO sin configurar' }, { status: 503 });
  if (!(await iguales(req.headers.get('authorization') ?? '', `Bearer ${secreto}`))) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  }
  try {
    const total = { procesados: 0, enviados: 0, errores: 0 };
    for (let i = 0; i < 5; i++) {
      const r = await despacharPendientes(50);
      total.procesados += r.procesados; total.enviados += r.enviados; total.errores += r.errores;
      if (r.procesados < 50) break;
    }
    return NextResponse.json(total);
  } catch (e) {
    console.error('Despacho de avisos:', e);
    return NextResponse.json({ error: 'Error al despachar' }, { status: 500 });
  }
}

/** Comparación en tiempo constante (sobre los hash, así el largo tampoco filtra). */
async function iguales(a: string, b: string) {
  const h = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}
