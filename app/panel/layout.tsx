import Link from 'next/link';
import { TemaToggle } from '@/components/TemaToggle';
import { requirePerfil } from '@/lib/auth';
import { areasVisibles } from '@/lib/navegacion';
import { createClient } from '@/lib/supabase/server';
import { salir } from '../login/actions';
import { NavLink } from './NavLink';

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const perfil = await requirePerfil('panel');
  const areas = areasVisibles(perfil.permisos);
  const supabase = await createClient();
  const { count } = await supabase.from('notificaciones').select('id', { count: 'exact', head: true }).eq('leida', false);

  const menu = (
    <nav className="space-y-5">
      {areas.map((a) => (
        <div key={a.titulo}>
          <div className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">{a.titulo}</div>
          {a.secciones.map((s) => (
            <NavLink key={s.slug} href={`/panel${s.slug ? '/' + s.slug : ''}`} exacto={s.slug === ''}>
              <span className="w-4 text-center opacity-70">{s.icono}</span> {s.titulo}
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  );

  return (
    <div className="flex min-h-screen">
      <aside className="no-print sticky top-0 hidden h-screen w-60 shrink-0 overflow-y-auto border-r border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900 lg:block">
        <Link href="/panel" className="mb-6 block px-3">
          <div className="text-lg font-bold tracking-tight text-marca-700 dark:text-marca-500">Jornix</div>
          <div className="truncate text-xs text-zinc-500">{perfil.empresa.nombre}</div>
        </Link>
        {menu}
      </aside>
      <div className="min-w-0 flex-1">
        <header className="no-print sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-zinc-200 bg-white/80 px-4 py-2 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/80">
          <details className="relative lg:hidden">
            <summary className="btn-secundario btn-chico list-none">☰ Menú</summary>
            <div className="absolute left-0 top-9 z-20 max-h-[80vh] w-64 overflow-y-auto rounded-xl border border-zinc-200 bg-white p-3 shadow-lg dark:border-zinc-800 dark:bg-zinc-900">{menu}</div>
          </details>
          <div className="hidden text-sm text-zinc-500 lg:block">{perfil.rol.nombre}</div>
          <div className="flex items-center gap-2">
            <Link href="/panel/notificaciones" className="btn-secundario btn-chico" title="Avisos">
              🔔 {count ? <span className="badge bg-red-600 text-white">{count}</span> : null}
            </Link>
            <TemaToggle />
            <span className="hidden text-sm sm:inline">{perfil.nombre}</span>
            <form action={salir}><button className="btn-secundario btn-chico">Salir</button></form>
          </div>
        </header>
        <main className="print-area mx-auto max-w-7xl p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
