import { requirePerfil } from '@/lib/auth';
import { NavCampo } from './NavCampo';
import { SyncCola } from './SyncCola';

export default async function CampoLayout({ children }: { children: React.ReactNode }) {
  const perfil = await requirePerfil('campo');
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col bg-zinc-50 dark:bg-zinc-950">
      <header className="sticky top-0 z-10 flex items-center justify-between bg-marca-700 px-4 py-3 text-white">
        <div><div className="text-sm font-bold">Jornix</div><div className="text-xs opacity-80">{perfil.nombre} · {perfil.rol.nombre}</div></div>
        <SyncCola empresaId={perfil.empresa_id} />
      </header>
      <main className="flex-1 p-4 pb-24">{children}</main>
      <NavCampo />
    </div>
  );
}
