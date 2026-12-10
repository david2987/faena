import { Bell, LifeBuoy, LogOut } from 'lucide-react';
import Link from 'next/link';
import { Isotipo, LogoEmpresa } from '@/components/Logo';
import { AvisoVencimiento } from '@/components/Plan';
import { TemaToggle } from '@/components/TemaToggle';
import { Avatar } from '@/components/ui';
import { requirePerfil } from '@/lib/auth';
import { getMiPlan } from '@/lib/cuenta';
import { hoyLocal } from '@/lib/formato';
import { areasVisibles, titulosPorRuta } from '@/lib/navegacion';
import { createClient } from '@/lib/supabase/server';
import { salir } from '../login/actions';
import { MenuMovil, TituloSeccion } from './Barra';
import { NavLink } from './NavLink';

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const perfil = await requirePerfil('panel');
  const areas = areasVisibles(perfil.permisos);
  const supabase = await createClient();
  const gestionaCuenta = perfil.permisos.has('configuracion.gestionar');
  const [{ count }, plan] = await Promise.all([
    supabase.from('notificaciones').select('id', { count: 'exact', head: true }).eq('leida', false),
    gestionaCuenta ? getMiPlan() : null,
  ]);

  const lateral = (
    <div className="flex h-full flex-col">
      {/* Marca y empresa */}
      <div className="px-4 pb-4 pt-5">
        <Link href="/panel" className="flex items-center gap-3 rounded-xl p-2 transition hover:bg-white/[0.04]">
          <Isotipo className="size-9" />
          <div className="min-w-0">
            <div className="text-[15px] font-semibold tracking-tight text-white">Jornix</div>
            <div className="truncate text-xs text-zinc-400">{perfil.empresa.nombre}</div>
          </div>
        </Link>
        {perfil.empresa.logo_path && (
          <div className="mt-3 rounded-xl bg-white px-3 py-2">
            <LogoEmpresa path={perfil.empresa.logo_path} nombre={perfil.empresa.nombre} className="h-9 max-w-full object-center mx-auto" />
          </div>
        )}
      </div>

      {/* Menú */}
      <nav className="flex-1 space-y-6 overflow-y-auto px-4 pb-6">
        {areas.map((a) => (
          <div key={a.titulo}>
            <div className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-500">{a.titulo}</div>
            <div className="space-y-0.5">
              {a.secciones.map((s) => (
                <NavLink key={s.slug} href={`/panel${s.slug ? '/' + s.slug : ''}`} exacto={s.slug === ''}>
                  <s.icono className="size-[18px] shrink-0 opacity-80" strokeWidth={1.9} />
                  <span className="truncate">{s.titulo}</span>
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>

      {/* Usuario */}
      <div className="border-t border-white/[0.06] p-4">
        <div className="flex items-center gap-3 rounded-xl p-2">
          <Avatar nombre={perfil.nombre} className="size-9 text-xs ring-zinc-950" />
          <Link href="/panel/cuenta" className="min-w-0 flex-1" title="Mi cuenta">
            <div className="truncate text-sm font-medium text-white">{perfil.nombre}</div>
            <div className="truncate text-xs text-zinc-400">{perfil.rol.nombre}</div>
          </Link>
          <form action={salir}>
            <button title="Cerrar sesión" aria-label="Cerrar sesión"
              className="grid size-8 place-items-center rounded-lg text-zinc-400 transition hover:bg-white/10 hover:text-white">
              <LogOut className="size-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen lg:pl-64 print:pl-0">
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 bg-zinc-950 lg:block">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-[radial-gradient(28rem_14rem_at_0%_0%,rgb(24_173_136/0.16),transparent)]" />
        <div className="relative h-full">{lateral}</div>
      </aside>

      {plan && <AvisoVencimiento plan={plan} hoy={hoyLocal(perfil.empresa.zona_horaria)} />}
      <header className="no-print sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-zinc-950/[0.06] bg-white/75 px-4 backdrop-blur-xl lg:px-8 dark:border-white/[0.06] dark:bg-zinc-950/75">
        <MenuMovil>{lateral}</MenuMovil>
        <TituloSeccion titulos={titulosPorRuta()} />
        <div className="ml-auto flex items-center gap-1">
          <Link href="/panel/notificaciones" className="btn-icono relative" title="Avisos" aria-label={`Avisos${count ? `: ${count} sin leer` : ''}`}>
            <Bell className="size-[18px]" />
            {count ? (
              <span className="absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-semibold leading-4 text-white ring-2 ring-white dark:ring-zinc-950">
                {count > 99 ? '99+' : count}
              </span>
            ) : null}
          </Link>
          <Link href="/panel/ayuda" className="btn-icono" title="Ayuda y soporte" aria-label="Ayuda y soporte">
            <LifeBuoy className="size-[18px]" />
          </Link>
          <TemaToggle />
          <div className="mx-2 hidden h-6 w-px bg-zinc-200 sm:block dark:bg-zinc-800" />
          <Link href="/panel/cuenta" title="Mi cuenta" className="hidden items-center gap-2.5 rounded-xl p-1 pr-2 transition hover:bg-zinc-100 sm:flex dark:hover:bg-white/5">
            <Avatar nombre={perfil.nombre} />
            <div className="hidden leading-tight md:block">
              <div className="text-sm font-medium text-zinc-900 dark:text-white">{perfil.nombre}</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">{perfil.rol.nombre}</div>
            </div>
          </Link>
        </div>
      </header>

      <main className="print-area mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
    </div>
  );
}
