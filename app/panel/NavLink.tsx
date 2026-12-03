'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function NavLink({ href, exacto, children }: { href: string; exacto?: boolean; children: React.ReactNode }) {
  const path = usePathname();
  const activo = exacto ? path === href : path === href || path.startsWith(href + '/');
  return (
    <Link href={href}
      className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm ${activo ? 'bg-marca-50 font-medium text-marca-700 dark:bg-marca-700/20 dark:text-marca-500' : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'}`}>
      {children}
    </Link>
  );
}
