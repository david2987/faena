'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** Ítem del menú lateral (fondo oscuro) con estado activo. */
export function NavLink({ href, exacto, titulo, children }: { href: string; exacto?: boolean; titulo?: string; children: React.ReactNode }) {
  const path = usePathname();
  const activo = exacto ? path === href : path === href || path.startsWith(href + '/');
  return (
    <Link
      href={href}
      aria-current={activo ? 'page' : undefined}
      title={titulo}
      className={`group relative flex items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] font-medium transition-colors lg:group-data-[menu=colapsado]/panel:justify-center lg:group-data-[menu=colapsado]/panel:px-0 ${activo
        ? 'bg-white/[0.08] text-white'
        : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100'}`}
    >
      {activo && <span className="absolute inset-y-1.5 left-0 w-[3px] rounded-r-full bg-marca-400" />}
      {children}
    </Link>
  );
}
