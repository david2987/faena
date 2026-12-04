import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft, PenLine } from 'lucide-react';
import { COLUMNAS_RECIBO, ComprobanteRecibo, type ReciboVista } from '@/components/ComprobanteRecibo';
import { Firma } from '@/components/Firma';
import { FormAccion } from '@/components/FormAccion';
import { Imprimir } from '@/components/Imprimir';
import { requirePerfil } from '@/lib/auth';
import { puedeFirmar } from '@/lib/domain/recibos';
import { urlsDeRecibos } from '@/lib/recibos';
import { createClient } from '@/lib/supabase/server';
import { firmarRecibo } from '../actions';

export const metadata = { title: 'Recibo' };

export default async function ReciboCampo({ params }: { params: Promise<{ id: string }> }) {
  const perfil = await requirePerfil('campo');
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase.from('recibos').select(COLUMNAS_RECIBO).eq('id', id).eq('empleado_id', perfil.empleado_id ?? '').maybeSingle();
  if (!data) notFound();
  const r = data as unknown as ReciboVista;
  if (r.estado === 'publicado' && !r.visto_en) await supabase.rpc('marcar_recibo_visto', { p_id: r.id });
  const urls = (await urlsDeRecibos([r.id]))[r.id] ?? {};

  return (
    <div className="space-y-4">
      <div className="no-print flex items-center justify-between">
        <Link href="/campo/recibos" className="inline-flex items-center gap-1 text-sm text-zinc-500"><ChevronLeft className="size-4" /> Mis recibos</Link>
        {!puedeFirmar(r.estado) && <Imprimir etiqueta="Guardar PDF" />}
      </div>
      <ComprobanteRecibo r={r} tz={perfil.empresa.zona_horaria} urlPdf={urls.pdf} urlFirma={urls.firma} />

      {puedeFirmar(r.estado) && perfil.permisos.has('recibos.firmar') && (
        <div className="card no-print">
          <div className="mb-1 flex items-center gap-2 font-semibold"><PenLine className="size-5 text-marca-600 dark:text-marca-400" /> Firmar recibo</div>
          <p className="mb-3 text-sm text-zinc-500 dark:text-zinc-400">
            Revisá las horas{urls.pdf ? ' y el PDF' : ''}. Si algo no coincide, podés firmar <b>en disconformidad</b> y contar qué pasó: RRHH lo revisa.
          </p>
          <FormAccion accion={firmarRecibo} boton="Firmar" botonClase="btn-primario w-full py-3" className="space-y-4">
            <input type="hidden" name="recibo_id" value={r.id} />
            <fieldset className="grid grid-cols-2 gap-2">
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-medium ring-1 ring-zinc-900/10 has-[:checked]:bg-marca-600 has-[:checked]:text-white has-[:checked]:ring-marca-600 dark:ring-white/10">
                <input type="radio" name="conformidad" value="conforme" defaultChecked className="sr-only" /> Estoy conforme
              </label>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-medium ring-1 ring-zinc-900/10 has-[:checked]:bg-red-600 has-[:checked]:text-white has-[:checked]:ring-red-600 dark:ring-white/10">
                <input type="radio" name="conformidad" value="disconforme" className="sr-only" /> No estoy conforme
              </label>
            </fieldset>
            <div>
              <label>Comentario <span className="font-normal text-zinc-500">(obligatorio si no estás conforme)</span></label>
              <textarea name="comentario" rows={2} maxLength={1000} className="input" placeholder="Ej.: me faltan 2 horas del martes 10" />
            </div>
            <div><label>Tu firma</label><Firma name="firma" alto={150} /></div>
            <div>
              <label>Tu PIN</label>
              <input name="pin" type="password" inputMode="numeric" pattern="\d{6}" maxLength={6} required autoComplete="current-password" className="input text-center text-lg tracking-[0.5em]" placeholder="••••••" />
              <p className="mt-1 text-xs text-zinc-500">Lo pedimos para confirmar que sos vos quien firma.</p>
            </div>
          </FormAccion>
        </div>
      )}
    </div>
  );
}
