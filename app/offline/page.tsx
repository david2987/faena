import { WifiOff } from 'lucide-react';
import { Isotipo } from '@/components/Logo';

export default function Offline() {
  return (
    <main className="relative isolate flex min-h-screen items-center justify-center bg-zinc-950 p-6 text-center">
      <div className="fondo-malla absolute inset-0 -z-10" />
      <div className="max-w-xs">
        <Isotipo className="mx-auto size-12" />
        <span className="mx-auto mt-8 grid size-14 place-items-center rounded-full bg-amber-400/10 text-amber-300 ring-1 ring-inset ring-amber-400/20"><WifiOff className="size-6" /></span>
        <h1 className="mt-5 text-2xl text-white">Sin conexión</h1>
        <p className="mt-2 text-sm text-zinc-400">Lo que marques queda guardado en el teléfono y se envía solo al volver la señal.</p>
      </div>
    </main>
  );
}
