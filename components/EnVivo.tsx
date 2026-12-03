'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { getSupabase } from '@/lib/supabase/client';

/** Refresca la página cuando cambian las tablas indicadas (Supabase Realtime). */
export function EnVivo({ tablas }: { tablas: string[] }) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const sb = getSupabase();
    const canal = sb.channel(`envivo-${tablas.join('-')}`);
    for (const t of tablas) {
      canal.on('postgres_changes', { event: '*', schema: 'public', table: t }, () => {
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => router.refresh(), 800);
      });
    }
    canal.subscribe();
    return () => {
      sb.removeChannel(canal);
    };
  }, [router, tablas]);
  return (
    <span className="badge bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-400/10 dark:text-emerald-300 dark:ring-emerald-400/20">
      <span className="relative flex size-2">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" />
        <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
      </span>
      En vivo
    </span>
  );
}
