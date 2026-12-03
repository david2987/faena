'use client';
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
    <div className="flex items-center gap-2 text-xs">
      {pendientes > 0 && <button onClick={sync} className="rounded-full bg-amber-400 px-2 py-0.5 font-medium text-amber-950">{pendientes} sin enviar</button>}
      <span className={`flex items-center gap-1 rounded-full px-2 py-0.5 ${online ? 'bg-white/20' : 'bg-red-500'}`}>
        <span className={`h-2 w-2 rounded-full ${online ? 'bg-emerald-300' : 'bg-white'}`} />{online ? 'En línea' : 'Sin señal'}
      </span>
    </div>
  );
}
