'use client';
import { Clock, Home, ListChecks, Menu, PackageCheck, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const ITEMS: { href: string; label: string; icono: LucideIcon }[] = [
  { href: '/campo', label: 'Inicio', icono: Home },
  { href: '/campo/tareas', label: 'Tareas', icono: ListChecks },
  { href: '/campo/pedidos', label: 'Pedidos', icono: PackageCheck },
  { href: '/campo/horas', label: 'Horas', icono: Clock },
  { href: '/campo/mas', label: 'Más', icono: Menu },
];

export function NavCampo() {
  const path = usePathname();
  return (
    <nav className="fixed bottom-0 left-1/2 z-20 w-full max-w-md -translate-x-1/2 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="grid grid-cols-5 rounded-2xl bg-white/90 p-1.5 shadow-flotante ring-1 ring-zinc-200/80 backdrop-blur-xl dark:bg-zinc-900/90 dark:ring-white/10">
        {ITEMS.map((i) => {
          const activo = i.href === '/campo' ? path === '/campo' : path.startsWith(i.href);
          const Icono = i.icono;
          return (
            <Link key={i.href} href={i.href} aria-current={activo ? 'page' : undefined}
              className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-medium transition ${activo ? 'bg-marca-50 text-marca-700 dark:bg-marca-400/10 dark:text-marca-300' : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'}`}>
              <Icono className="size-5" strokeWidth={activo ? 2.25 : 1.75} />{i.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
