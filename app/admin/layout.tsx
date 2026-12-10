import { LogOut, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { Isotipo } from '@/components/Logo';
import { TemaToggle } from '@/components/TemaToggle';
import { requireAdminPlataforma } from '@/lib/plataforma';
import { salir } from '../login/actions';

export const metadata = { title: 'Administración · Jornix' };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdminPlataforma();
  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950">
      <header className="border-b border-zinc-200 bg-white dark:border-white/5 dark:bg-zinc-900">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-6 py-3">
          <Link href="/admin" className="flex items-center gap-3">
            <Isotipo className="size-8" />
            <div>
              <div className="text-sm font-semibold tracking-tight">Jornix</div>
              <div className="flex items-center gap-1 text-xs text-zinc-500"><ShieldCheck className="size-3.5" />Administración de la plataforma</div>
            </div>
          </Link>
          <nav className="ml-6 hidden items-center gap-1 text-sm sm:flex">
            <Link href="/admin" className="btn-fantasma btn-chico">Empresas</Link>
            <Link href="/admin/planes" className="btn-fantasma btn-chico">Planes</Link>
            <Link href="/admin/canales" className="btn-fantasma btn-chico">Canales</Link>
            <Link href="/admin/cuenta" className="btn-fantasma btn-chico">Mi cuenta</Link>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden text-xs text-zinc-500 sm:inline">{admin.email}</span>
            <TemaToggle />
            <form action={salir}>
              <button title="Cerrar sesión" aria-label="Cerrar sesión" className="btn-icono"><LogOut className="size-4" /></button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
    </div>
  );
}
