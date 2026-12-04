import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CheckCircle2, ChevronLeft, FileCheck2, FileUp, Hourglass, Send, ThumbsDown } from 'lucide-react';
import { TONO_RECIBO } from '@/components/ComprobanteRecibo';
import { FormAccion } from '@/components/FormAccion';
import { Aviso, Badge, Encabezado, Stat, Vacio } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { avanceFirmas, ETIQUETA_RECIBO, puedeAprobar, puedeCambiarPdf, puedeReemitir, type ContenidoRecibo, type EstadoRecibo } from '@/lib/domain/recibos';
import { dinero, fecha, fechaHora } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';
import { aprobarRecibo, prepararRecibos, publicarRecibos, reemitirRecibo, subirPdfRecibo, subirPdfsLote } from './actions';

export const metadata = { title: 'Recibos y firmas' };

export default async function RecibosPrenomina({ params }: { params: Promise<{ id: string }> }) {
  const perfil = await requirePermiso('recibos.gestionar');
  const { id } = await params;
  const tz = perfil.empresa.zona_horaria;
  const supabase = await createClient();
  const [{ data: pn }, { data: recibos, error }] = await Promise.all([
    supabase.from('prenominas').select('id, nombre, desde, hasta, estado').eq('id', id).maybeSingle(),
    supabase.from('recibos').select('id, version, estado, contenido, pdf_path, publicado_en, visto_en, firmado_en, conformidad, comentario, respuesta, aprobado_en')
      .eq('prenomina_id', id).order('created_at'),
  ]);
  if (!pn) notFound();

  const filas = (recibos ?? []).map((r) => ({ ...r, c: r.contenido as ContenidoRecibo, estado: r.estado as EstadoRecibo }))
    .sort((a, b) => Number(a.estado === 'anulado') - Number(b.estado === 'anulado')
      || `${a.c.empleado.apellido} ${a.c.empleado.nombre}`.localeCompare(`${b.c.empleado.apellido} ${b.c.empleado.nombre}`)
      || b.version - a.version);
  const av = avanceFirmas(filas.map((r) => r.estado));
  const sinPdf = filas.filter((r) => r.estado === 'borrador' && !r.pdf_path).length;
  const hidden = <input type="hidden" name="prenomina_id" value={id} />;

  return (
    <div>
      <Link href={`/panel/prenomina/${id}`} className="mb-3 inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-white">
        <ChevronLeft className="size-4" /> {pn.nombre}
      </Link>
      <Encabezado eyebrow="Prenómina" titulo="Recibos y firmas" descripcion={`${fecha(pn.desde)} – ${fecha(pn.hasta)}. Cada persona ve su recibo en la app, lo firma conforme o en disconformidad, y vos das el OK.`}>
        {pn.estado === 'validada' && (
          <FormAccion accion={prepararRecibos} boton={filas.length ? 'Preparar faltantes' : 'Preparar recibos'} botonClase={filas.length ? 'btn-secundario' : 'btn-primario'} className="">{hidden}</FormAccion>
        )}
        {av.borradores > 0 && (
          <FormAccion accion={publicarRecibos} boton={`Publicar ${av.borradores}`} className=""
            confirmar={sinPdf ? `${sinPdf} recibos no tienen PDF: se publicarán sólo con el detalle de horas. ¿Continuar?` : `Se publican ${av.borradores} recibos y cada persona recibe el aviso. ¿Continuar?`}>{hidden}</FormAccion>
        )}
      </Encabezado>

      {error && <div className="mb-4"><Aviso tono="error">{error.message}</Aviso></div>}
      {pn.estado !== 'validada' && <div className="mb-4"><Aviso tono="info">Validá la prenómina para generar los recibos: se firman sobre una liquidación congelada.</Aviso></div>}

      {filas.length > 0 && (
        <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat etiqueta="Firmados" valor={`${av.pct}%`} detalle={`${av.firmados} de ${av.total - av.borradores} publicados`} icono={FileCheck2} tono={av.pct === 100 ? 'ok' : undefined} />
          <Stat etiqueta="Sin firmar" valor={av.pendientes} icono={Hourglass} tono={av.pendientes ? 'alerta' : 'ok'} />
          <Stat etiqueta="En disconformidad" valor={av.disconformes} icono={ThumbsDown} tono={av.disconformes ? 'peligro' : 'ok'} detalle="Esperan tu respuesta" />
          <Stat etiqueta="Aprobados" valor={av.aprobados} icono={CheckCircle2} tono="ok" />
        </div>
      )}

      {filas.some((r) => puedeCambiarPdf(r.estado, !!r.firmado_en)) && (
        <details className="card mb-5" open={av.borradores > 0 && sinPdf > 0}>
          <summary className="flex cursor-pointer items-center gap-2 font-semibold"><FileUp className="size-5 text-marca-600 dark:text-marca-400" /> Adjuntar los PDF de los recibos de sueldo</summary>
          <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
            Elegí todos los PDF que te pasó el liquidador. Cada archivo se asocia por el <b>legajo con que empieza su nombre</b> (por ejemplo <code>D001.pdf</code> o <code>D001 - Pérez.pdf</code>).
            Hasta 8 MB por envío; si son muchos, subilos en tandas.
          </p>
          <FormAccion accion={subirPdfsLote} boton="Subir y asociar" resetear className="mt-3 flex flex-wrap items-center gap-3">
            {hidden}
            <input type="file" name="pdfs" accept="application/pdf" multiple required className="input max-w-md" />
          </FormAccion>
        </details>
      )}

      {filas.length === 0 ? (
        <Vacio titulo="Sin recibos">{pn.estado === 'validada' ? 'Prepará los recibos para empezar.' : 'Todavía no se pueden generar.'}</Vacio>
      ) : (
        <div className="tabla-wrap">
          <table className="min-w-[1000px]">
            <thead><tr><th>Persona</th><th>Estado</th><th className="text-right">Total</th><th>PDF</th><th>Publicado / visto</th><th>Firma</th><th>Acciones</th></tr></thead>
            <tbody>
              {filas.map((r) => (
                <tr key={r.id} className={r.estado === 'anulado' ? 'opacity-50' : ''}>
                  <td>
                    <Link href={`/panel/prenomina/${id}/recibos/${r.id}`} className="font-medium hover:underline">{r.c.empleado.apellido}, {r.c.empleado.nombre}</Link>
                    <div className="text-xs text-zinc-500">Leg. {r.c.empleado.legajo}{r.version > 1 ? ` · v${r.version}` : ''}</div>
                  </td>
                  <td><Badge tono={TONO_RECIBO[r.estado]} punto>{ETIQUETA_RECIBO[r.estado]}</Badge></td>
                  <td className="text-right tabular-nums">{dinero(Number(r.c.liquidacion.total ?? 0), r.c.moneda)}</td>
                  <td>
                    {r.pdf_path ? <span className="text-xs text-emerald-700 dark:text-emerald-400">Adjunto</span> : <span className="text-xs text-zinc-400">Sin PDF</span>}
                    {puedeCambiarPdf(r.estado, !!r.firmado_en) && (
                      <FormAccion accion={subirPdfRecibo} boton={r.pdf_path ? 'Cambiar' : 'Subir'} botonClase="btn-fantasma btn-chico" className="mt-1 flex items-center gap-1">
                        {hidden}<input type="hidden" name="recibo_id" value={r.id} />
                        <input type="file" name="pdf" accept="application/pdf" required className="w-44 text-xs file:mr-2 file:rounded-md file:border-0 file:bg-zinc-100 file:px-2 file:py-1 dark:file:bg-white/10" />
                      </FormAccion>
                    )}
                  </td>
                  <td className="text-xs">
                    {r.publicado_en ? fechaHora(r.publicado_en, tz) : '—'}
                    <div className="text-zinc-500">{r.visto_en ? `Visto ${fechaHora(r.visto_en, tz)}` : r.publicado_en ? 'No lo abrió' : ''}</div>
                  </td>
                  <td className="max-w-64 text-xs">
                    {r.firmado_en ? (
                      <>
                        <div>{fechaHora(r.firmado_en, tz)}</div>
                        {r.conformidad === 'disconforme' && <div className="mt-0.5 text-red-600 dark:text-red-400">“{r.comentario}”</div>}
                        {r.respuesta && <div className="mt-0.5 text-zinc-500">RRHH: {r.respuesta}</div>}
                      </>
                    ) : '—'}
                  </td>
                  <td className="text-xs">
                    <div className="flex flex-col items-start gap-1.5">
                      {puedeAprobar(r.estado) && (
                        <FormAccion accion={aprobarRecibo} boton="Dar OK" botonClase="btn-primario btn-chico" className="flex items-center gap-1">
                          {hidden}<input type="hidden" name="recibo_id" value={r.id} />
                          <input name="respuesta" className="input h-8 w-44 text-xs" placeholder={r.estado === 'observado' ? 'Respuesta (obligatoria)' : 'Comentario (opcional)'} required={r.estado === 'observado'} minLength={r.estado === 'observado' ? 5 : undefined} />
                        </FormAccion>
                      )}
                      {puedeReemitir(r.estado) && (
                        <details>
                          <summary className="cursor-pointer text-zinc-500 hover:text-zinc-900 dark:hover:text-white">Reemitir…</summary>
                          <FormAccion accion={reemitirRecibo} boton="Anular y crear v2" botonClase="btn-secundario btn-chico" className="mt-1 flex items-center gap-1"
                            confirmar="El recibo actual queda anulado (se conserva con su firma) y se crea una versión nueva para volver a firmar. ¿Continuar?">
                            {hidden}<input type="hidden" name="recibo_id" value={r.id} />
                            <input name="motivo" className="input h-8 w-44 text-xs" placeholder="Motivo" required minLength={5} />
                          </FormAccion>
                        </details>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 flex items-center gap-1.5 text-xs text-zinc-500"><Send className="size-3.5" /> A quien no firma en 3 días le llega un recordatorio automático.</p>
    </div>
  );
}
