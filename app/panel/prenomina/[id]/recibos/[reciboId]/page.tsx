import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { COLUMNAS_RECIBO, ComprobanteRecibo, type ReciboVista } from '@/components/ComprobanteRecibo';
import { Imprimir } from '@/components/Imprimir';
import { Encabezado } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { urlsDeRecibos } from '@/lib/recibos';
import { createClient } from '@/lib/supabase/server';

export const metadata = { title: 'Recibo' };

export default async function ReciboPanel({ params }: { params: Promise<{ id: string; reciboId: string }> }) {
  const perfil = await requirePermiso('recibos.gestionar');
  const { id, reciboId } = await params;
  const supabase = await createClient();
  const { data } = await supabase.from('recibos')
    .select(`${COLUMNAS_RECIBO}, prenomina_id, aprobador:perfiles!recibos_aprobado_por_fkey(nombre), firmante:perfiles!recibos_firmado_por_fkey(nombre)`)
    .eq('id', reciboId).eq('prenomina_id', id).maybeSingle();
  if (!data) notFound();
  const r = data as unknown as ReciboVista;
  const urls = (await urlsDeRecibos([r.id]))[r.id] ?? {};
  return (
    <div className="mx-auto max-w-3xl">
      <Link href={`/panel/prenomina/${id}/recibos`} className="no-print mb-3 inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-white">
        <ChevronLeft className="size-4" /> Recibos y firmas
      </Link>
      <Encabezado eyebrow="Recibo" titulo={`${r.contenido.empleado.apellido}, ${r.contenido.empleado.nombre}`}><Imprimir /></Encabezado>
      <ComprobanteRecibo r={r} tz={perfil.empresa.zona_horaria} urlPdf={urls.pdf} urlFirma={urls.firma} />
    </div>
  );
}
