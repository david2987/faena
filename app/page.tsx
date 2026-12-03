import Link from 'next/link';
import { redirect } from 'next/navigation';
import { destinoPorSuperficie, getPerfil } from '@/lib/auth';

export default async function Inicio() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    return (
      <main className="mx-auto max-w-xl p-8">
        <h1>Jornix</h1>
        <p className="muted mt-2">Falta configurar Supabase. Copiá <code>.env.example</code> a <code>.env.local</code> y completá las claves (ver README §16).</p>
      </main>
    );
  }
  const perfil = await getPerfil();
  if (perfil) redirect(destinoPorSuperficie(perfil.rol.superficie));
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center gap-8 p-8">
      <div>
        <div className="text-sm font-semibold uppercase tracking-widest text-marca-600">Jornix</div>
        <h1 className="mt-2 text-4xl">Cada entrada verificada en el sitio. Cada material, rendido.</h1>
        <p className="muted mt-3 text-base">Fichaje con geolocalización, turnos, materiales, supervisión, reclamos, cotizador y prenómina en una sola base de datos.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Link href="/login" className="card hover:border-marca-500"><strong>Oficina</strong><p className="muted">Panel de gestión</p></Link>
        <Link href="/campo/login" className="card hover:border-marca-500"><strong>Campo</strong><p className="muted">App con celular y PIN</p></Link>
        <Link href="/login?portal=1" className="card hover:border-marca-500"><strong>Clientes</strong><p className="muted">Portal de reclamos</p></Link>
      </div>
    </main>
  );
}
