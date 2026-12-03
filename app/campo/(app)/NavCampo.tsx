'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const ITEMS = [
  { href: '/campo', label: 'Inicio', icono: '⌂' },
  { href: '/campo/tareas', label: 'Tareas', icono: '☑' },
  { href: '/campo/pedidos', label: 'Pedidos', icono: '⇩' },
  { href: '/campo/horas', label: 'Horas', icono: '◷' },
  { href: '/campo/mas', label: 'Más', icono: '☰' },
];

export function NavCampo() {
  const path = usePathname();
  return (
    <nav className="fixed bottom-0 left-1/2 z-10 grid w-full max-w-md -translate-x-1/2 grid-cols-5 border-t border-zinc-200 bg-white pb-[env(safe-area-inset-bottom)] dark:border-zinc-800 dark:bg-zinc-900">
      {ITEMS.map((i) => {
        const activo = i.href === '/campo' ? path === '/campo' : path.startsWith(i.href);
        return (
          <Link key={i.href} href={i.href} className={`flex flex-col items-center py-2 text-xs ${activo ? 'font-semibold text-marca-600' : 'text-zinc-500'}`}>
            <span className="text-xl leading-none">{i.icono}</span>{i.label}
          </Link>
        );
      })}
    </nav>
  );
}
