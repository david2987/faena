import { Bell } from 'lucide-react';
import Link from 'next/link';
import { Avatar } from '@/components/ui';
import { Isotipo } from '@/components/Logo';
import { requirePerfil } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { NavCampo } from './NavCampo';
import { SyncCola } from './SyncCola';

export default async function CampoLayout({ children }: { children: React.ReactNode }) {
  const perfil = await requirePerfil('campo');
  const supabase = await createClient();
  const { count } = await supabase.from('notificaciones').select('id', { count: 'exact', head: true }).eq('leida', false);
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col bg-zinc-50 dark:bg-zinc-950">
      <header className="sticky top-0 z-20 overflow-hidden bg-zinc-950 text-white">
        <div className="fondo-malla pointer-events-none absolute inset-0 opacity-90" />
        <div className="relative flex items-center justify-between gap-3 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <div className="flex min-w-0 items-center gap-3">
            <Isotipo className="size-9 shrink-0" />
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">{perfil.nombre}</div>
              <div className="truncate text-xs text-zinc-400">{perfil.rol.nombre} · {perfil.empresa.nombre}</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <SyncCola empresaId={perfil.empresa_id} />
            <Link href="/campo/avisos" className="relative grid size-8 place-items-center rounded-full text-zinc-300 hover:bg-white/10 hover:text-white" aria-label={`Avisos${count ? `: ${count} sin leer` : ''}`}>
              <Bell className="size-5" />
              {!!count && <span className="absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-semibold leading-4 text-white">{count > 9 ? '9+' : count}</span>}
            </Link>
            <Avatar nombre={perfil.nombre} className="size-8 text-xs ring-2 ring-white/10" />
          </div>
        </div>
      </header>
      <main className="flex-1 px-4 pb-28 pt-4">{children}</main>
      <NavCampo permisos={[...perfil.permisos]} />
    </div>
  );
}
