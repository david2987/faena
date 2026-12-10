import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { Encabezado, Vacio } from '@/components/ui';
import { exigirDobleFactor, requirePerfil } from '@/lib/auth';
import { esRutaInterna, fechaHora } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';

async function marcarLeidas() {
  'use server';
  const supabase = await createClient();
  await supabase.from('notificaciones').update({ leida: true }).eq('leida', false);
  revalidatePath('/panel', 'layout');
}

export default async function Notificaciones() {
  const perfil = await requirePerfil('panel');
  exigirDobleFactor(perfil);
  const supabase = await createClient();
  const { data } = await supabase.from('notificaciones').select('*').order('created_at', { ascending: false }).limit(100);
  return (
    <div>
      <Encabezado titulo="Avisos">
        <form action={marcarLeidas}><button className="btn-secundario">Marcar todo como leído</button></form>
      </Encabezado>
      {(data ?? []).length === 0 ? <Vacio>No hay avisos.</Vacio> : (
        <ul className="card divide-y divide-zinc-100 p-0 dark:divide-zinc-800">
          {data!.map((n) => (
            <li key={n.id} className={`flex items-start justify-between gap-3 p-3 ${n.leida ? 'opacity-60' : ''}`}>
              <div>
                <div className="font-medium">{n.titulo}</div>
                {n.cuerpo && <div className="muted">{n.cuerpo}</div>}
              </div>
              <div className="text-right text-xs text-zinc-500">
                {fechaHora(n.created_at, perfil.empresa.zona_horaria)}
                {esRutaInterna(n.enlace) && <div><Link href={n.enlace} className="enlace text-sm">Abrir</Link></div>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
