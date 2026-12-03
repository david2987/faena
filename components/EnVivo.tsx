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
    <span className="badge bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
      <span className="mr-1 inline-block h-2 w-2 animate-pulse rounded-full bg-emerald-500" /> En vivo
    </span>
  );
}
