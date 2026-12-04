import Link from 'next/link';
import { ChevronRight, FileSignature } from 'lucide-react';
import { TONO_RECIBO } from '@/components/ComprobanteRecibo';
import { Badge, Vacio } from '@/components/ui';
import { requirePerfil } from '@/lib/auth';
import { ETIQUETA_RECIBO, type ContenidoRecibo, type EstadoRecibo } from '@/lib/domain/recibos';
import { dinero, fecha } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';

export const metadata = { title: 'Mis recibos' };

export default async function MisRecibos() {
  const perfil = await requirePerfil('campo');
  const { data } = await (await createClient()).from('recibos').select('id, estado, version, contenido, publicado_en')
    .eq('empleado_id', perfil.empleado_id ?? '').neq('estado', 'anulado').order('publicado_en', { ascending: false }).limit(36);
  const recibos = (data ?? []).map((r) => ({ ...r, c: r.contenido as ContenidoRecibo, estado: r.estado as EstadoRecibo }));
  return (
    <div className="space-y-3">
      <h1 className="text-xl">Mis recibos</h1>
      {recibos.length === 0 ? <Vacio icono={FileSignature} titulo="Sin recibos">Cuando RRHH publique tu recibo te va a aparecer acá para firmarlo.</Vacio> : recibos.map((r) => (
        <Link key={r.id} href={`/campo/recibos/${r.id}`} className={`card card-hover flex items-center gap-3 ${r.estado === 'publicado' ? 'ring-2 ring-amber-400/60' : ''}`}>
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-marca-50 text-marca-600 dark:bg-marca-400/10 dark:text-marca-300"><FileSignature className="size-5" /></span>
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{r.c.periodo.nombre}</span>
            <span className="block text-xs text-zinc-500">{fecha(r.c.periodo.desde)} – {fecha(r.c.periodo.hasta)} · {dinero(Number(r.c.liquidacion.total ?? 0), r.c.moneda)}</span>
            <span className="mt-1 block"><Badge tono={TONO_RECIBO[r.estado]} punto>{r.estado === 'publicado' ? 'Falta tu firma' : ETIQUETA_RECIBO[r.estado]}</Badge></span>
          </span>
          <ChevronRight className="size-4 text-zinc-400" />
        </Link>
      ))}
    </div>
  );
}
