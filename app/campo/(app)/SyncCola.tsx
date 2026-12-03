'use client';
import { RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { listarCola, sincronizar } from '@/lib/offline';

/** Registra el service worker, muestra la conexión y envía la cola al volver la señal. */
export function SyncCola({ empresaId }: { empresaId: string }) {
  const [online, setOnline] = useState(true);
  const [pendientes, setPendientes] = useState(0);
  const router = useRouter();

  const sync = useCallback(async () => {
    const r = await sincronizar(empresaId);
    setPendientes(r.pendientes);
    if (r.enviadas) router.refresh();
  }, [empresaId, router]);

  useEffect(() => {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
    setOnline(navigator.onLine);
    listarCola().then((c) => setPendientes(c.length)).catch(() => {});
    sync();
    const on = () => { setOnline(true); sync(); };
    const off = () => setOnline(false);
    const act = () => listarCola().then((c) => setPendientes(c.length));
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    window.addEventListener('jornix:cola', act);
    const t = setInterval(sync, 60000);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); window.removeEventListener('jornix:cola', act); clearInterval(t); };
  }, [sync]);

  return (
    <div className="flex items-center gap-1.5 text-[11px] font-medium">
      {pendientes > 0 && (
        <button onClick={sync} className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2 py-1 text-amber-950">
          <RefreshCw className="size-3" />{pendientes}
        </button>
      )}
      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 ring-1 ring-inset ${online ? 'bg-white/5 text-zinc-200 ring-white/10' : 'bg-red-500/90 text-white ring-red-400'}`}
        title={online ? 'En línea' : 'Sin señal'}>
        {online ? <Wifi className="size-3 text-marca-300" /> : <WifiOff className="size-3" />}{online ? 'En línea' : 'Sin señal'}
      </span>
    </div>
  );
}
