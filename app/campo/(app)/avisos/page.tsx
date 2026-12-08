import { Bell } from 'lucide-react';
import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { Vacio } from '@/components/ui';
import { requirePerfil } from '@/lib/auth';
import { esRutaInterna, fechaHora } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';

export const metadata = { title: 'Avisos' };

async function marcarLeidas() {
  'use server';
  const supabase = await createClient();
  await supabase.from('notificaciones').update({ leida: true }).eq('leida', false);
  revalidatePath('/campo', 'layout');
}

export default async function AvisosCampo() {
  const perfil = await requirePerfil('campo');
  const supabase = await createClient();
  const { data } = await supabase.from('notificaciones').select('*').order('created_at', { ascending: false }).limit(50);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-xl"><Bell className="size-5" />Avisos</h1>
        {(data ?? []).some((n) => !n.leida) && <form action={marcarLeidas}><button className="btn-secundario btn-chico">Marcar como leídos</button></form>}
      </div>
      {(data ?? []).length === 0 ? <Vacio icono={Bell}>No tenés avisos.</Vacio> : (
        <ul className="space-y-2">
          {data!.map((n) => {
            const cuerpo = (
              <>
                <div className="flex items-start justify-between gap-2">
                  <span className="font-medium">{n.titulo}</span>
                  {!n.leida && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-marca-500" />}
                </div>
                {n.cuerpo && <div className="mt-0.5 text-zinc-600 dark:text-zinc-300">{n.cuerpo}</div>}
                <div className="muted mt-1 text-xs">{fechaHora(n.created_at, perfil.empresa.zona_horaria)}</div>
              </>
            );
            return (
              <li key={n.id} className={`card text-sm ${n.leida ? 'opacity-60' : ''}`}>
                {esRutaInterna(n.enlace) ? <Link href={n.enlace} className="block">{cuerpo}</Link> : cuerpo}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
