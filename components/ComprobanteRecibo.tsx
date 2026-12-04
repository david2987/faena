import { FileText, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui';
import { ETIQUETA_RECIBO, horasRecibo, lineasRecibo, type ContenidoRecibo, type EstadoRecibo } from '@/lib/domain/recibos';
import { dinero, fecha, fechaHora } from '@/lib/formato';

export const TONO_RECIBO: Record<EstadoRecibo, 'gris' | 'ambar' | 'azul' | 'rojo' | 'verde'> = {
  borrador: 'gris', publicado: 'ambar', firmado: 'azul', observado: 'rojo', aprobado: 'verde', anulado: 'gris',
};

export interface ReciboVista {
  id: string;
  version: number;
  estado: EstadoRecibo;
  contenido: ContenidoRecibo;
  nota: string | null;
  pdf_hash: string | null;
  publicado_en: string | null;
  visto_en: string | null;
  firmado_en: string | null;
  conformidad: 'conforme' | 'disconforme' | null;
  comentario: string | null;
  firma_ip: string | null;
  firma_dispositivo: string | null;
  hash: string | null;
  respuesta: string | null;
  aprobado_en: string | null;
  aprobador?: { nombre: string } | null;
  firmante?: { nombre: string } | null;
}

export const COLUMNAS_RECIBO = 'id, version, estado, contenido, nota, pdf_hash, publicado_en, visto_en, firmado_en, conformidad, comentario, firma_ip, firma_dispositivo, hash, respuesta, aprobado_en';

/** Recibo con el detalle de la liquidación y, si está firmado, la constancia. Sirve para pantalla e impresión. */
export function ComprobanteRecibo({ r, tz, urlPdf, urlFirma }: { r: ReciboVista; tz: string; urlPdf?: string; urlFirma?: string }) {
  const c = r.contenido;
  const { lineas, haberes, descuentos, total } = lineasRecibo(c);
  const m = c.moneda || 'ARS';
  return (
    <div className="space-y-4">
      <div className="card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="eyebrow">{c.empresa}</div>
            <h2 className="mt-1 text-lg">{c.periodo.nombre}</h2>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">{fecha(c.periodo.desde)} – {fecha(c.periodo.hasta)}{r.version > 1 ? ` · versión ${r.version}` : ''}</p>
          </div>
          <Badge tono={TONO_RECIBO[r.estado]} punto>{ETIQUETA_RECIBO[r.estado]}</Badge>
        </div>
        <div className="mt-4 grid gap-1 text-sm sm:grid-cols-2">
          <div><span className="text-zinc-500">Empleado:</span> {c.empleado.apellido}, {c.empleado.nombre}</div>
          <div><span className="text-zinc-500">Legajo:</span> {c.empleado.legajo}</div>
          {c.empleado.cuil && <div><span className="text-zinc-500">CUIL:</span> {c.empleado.cuil}</div>}
          {c.empleado.puesto && <div><span className="text-zinc-500">Puesto:</span> {c.empleado.puesto}</div>}
        </div>
        {r.nota && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-400/10 dark:text-amber-200">Reemitido: {r.nota}</p>}

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {horasRecibo(c).map((h) => (
            <div key={h.etiqueta} className="rounded-xl bg-zinc-50 px-3 py-2 dark:bg-white/5">
              <div className="text-xs text-zinc-500">{h.etiqueta}</div>
              <div className="font-semibold tabular-nums">{h.valor}</div>
            </div>
          ))}
        </div>

        <table className="mt-4 w-full text-sm">
          <thead><tr className="text-left text-xs text-zinc-500"><th className="py-1.5 font-medium">Concepto</th><th className="font-medium">Cantidad</th><th className="text-right font-medium">Haberes</th><th className="text-right font-medium">Descuentos</th></tr></thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-white/5">
            {lineas.map((l) => (
              <tr key={l.concepto}>
                <td className="py-1.5">{l.concepto}</td>
                <td className="tabular-nums text-zinc-500">{l.cantidad ?? ''}</td>
                <td className="text-right tabular-nums">{l.tipo === 'haber' ? dinero(l.importe, m) : ''}</td>
                <td className="text-right tabular-nums">{l.tipo === 'descuento' ? dinero(l.importe, m) : ''}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-zinc-200 dark:border-white/10"><td className="pt-2 text-zinc-500" colSpan={2}>Subtotales</td><td className="pt-2 text-right tabular-nums">{dinero(haberes, m)}</td><td className="pt-2 text-right tabular-nums">{dinero(descuentos, m)}</td></tr>
            <tr><td className="pt-1 font-semibold" colSpan={3}>Total estimado</td><td className="pt-1 text-right text-base font-semibold tabular-nums">{dinero(total, m)}</td></tr>
          </tfoot>
        </table>
        <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
          Liquidación de horas calculada por Jornix. No incluye retenciones ni aportes: el importe legal es el del recibo de sueldo adjunto.
        </p>
      </div>

      <div className="card flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-red-50 text-red-600 dark:bg-red-400/10 dark:text-red-300"><FileText className="size-5" /></span>
          <div>
            <div className="font-medium">Recibo de sueldo</div>
            <div className="text-xs text-zinc-500">{r.pdf_hash ? 'PDF emitido por el liquidador de sueldos' : 'Todavía no se adjuntó el PDF'}</div>
          </div>
        </div>
        {urlPdf && <a href={urlPdf} target="_blank" rel="noopener noreferrer" className="btn-secundario no-print">Abrir PDF</a>}
      </div>

      {r.firmado_en && (
        <div className="card">
          <div className="mb-3 flex items-center gap-2 font-semibold"><ShieldCheck className="size-5 text-marca-600 dark:text-marca-400" /> Constancia de firma</div>
          <div className="grid gap-4 sm:grid-cols-[1fr_220px]">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-zinc-500">Firmó</dt><dd>{r.firmante?.nombre ?? `${c.empleado.apellido}, ${c.empleado.nombre}`}</dd>
              <dt className="text-zinc-500">Fecha</dt><dd>{fechaHora(r.firmado_en, tz)}</dd>
              <dt className="text-zinc-500">Conformidad</dt>
              <dd className={r.conformidad === 'disconforme' ? 'font-medium text-red-600 dark:text-red-400' : ''}>{r.conformidad === 'disconforme' ? 'En disconformidad' : 'Conforme'}</dd>
              {r.comentario && <><dt className="text-zinc-500">Motivo</dt><dd>{r.comentario}</dd></>}
              {r.firma_dispositivo && <><dt className="text-zinc-500">Dispositivo</dt><dd className="break-all text-xs">{r.firma_dispositivo}</dd></>}
              {r.firma_ip && <><dt className="text-zinc-500">IP</dt><dd>{r.firma_ip}</dd></>}
              <dt className="text-zinc-500">Huella</dt><dd className="break-all font-mono text-[11px]">{r.hash}</dd>
            </dl>
            {urlFirma && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={urlFirma} alt="Firma" className="h-28 w-full rounded-lg border border-zinc-200 bg-white object-contain dark:border-white/10" />
            )}
          </div>
          {r.respuesta && <p className="mt-3 rounded-lg bg-zinc-50 px-3 py-2 text-sm dark:bg-white/5"><span className="font-medium">Respuesta de RRHH:</span> {r.respuesta}</p>}
          {r.aprobado_en && <p className="mt-2 text-sm text-emerald-700 dark:text-emerald-400">Aprobado por {r.aprobador?.nombre ?? 'RRHH'} el {fechaHora(r.aprobado_en, tz)}.</p>}
          <p className="mt-3 text-xs text-zinc-500">La huella (SHA-256) identifica el detalle y el PDF firmados: si cambiara un solo dato, la huella sería otra.</p>
        </div>
      )}
    </div>
  );
}
