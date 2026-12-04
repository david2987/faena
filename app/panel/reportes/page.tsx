import Link from 'next/link';
import {
  AlarmClock, AlertTriangle, BarChart3, Boxes, Building2, CalendarCheck2, ChevronLeft, ChevronRight, ClipboardCheck, FileSignature, FileText,
  Filter, Fingerprint, ListChecks, MessageSquareWarning, PackageCheck, PackageSearch, PlaneTakeoff, ShoppingCart, Timer,
  TrendingUp, UserX, Wallet, type LucideIcon,
} from 'lucide-react';
import { ExportarExcel } from '@/components/ExportarExcel';
import { Imprimir } from '@/components/Imprimir';
import { Aviso, Encabezado, Stat, Vacio } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { hoy, q } from '@/lib/consultas';
import { AREAS_REPORTE, buscarReporte, normalizarPeriodo, PERMISOS_REPORTES, periodosRapidos, puedeVerReporte, reportesVisibles } from '@/lib/domain/reportes';
import { fecha } from '@/lib/formato';
import { ejecutarReporte, type ResultadoReporte } from '@/lib/reportes';
import { createClient } from '@/lib/supabase/server';
import { filasExcel, TablaReporte } from './TablaReporte';

export const metadata = { title: 'Reportes' };

const ICONOS: Record<string, LucideIcon> = {
  'resumen-sitios': Building2, 'asistencia-diaria': CalendarCheck2, 'fichajes-observados': Fingerprint, 'cobertura-faltas': UserX,
  'horas-persona': Timer, puntualidad: AlarmClock, ausentismo: UserX, licencias: PlaneTakeoff, 'recibos-firmas': FileSignature,
  'mas-pedidos': PackageSearch, 'pedidos-sitio': PackageCheck, 'consumo-materiales': Boxes, 'consumo-sitio': Wallet,
  'stock-critico': AlertTriangle, 'compras-proveedor': ShoppingCart, 'reclamos-sitio': MessageSquareWarning,
  recorridos: ClipboardCheck, checklists: ListChecks, embudo: TrendingUp, cotizaciones: FileText,
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Reportes({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const perfil = await requirePermiso(...PERMISOS_REPORTES);
  const sp = await searchParams;
  const visibles = reportesVisibles(perfil.permisos);
  const def = buscarReporte(q(sp, 'r'));

  // ---------- catálogo ----------
  if (!def || !puedeVerReporte(perfil.permisos, def)) {
    return (
      <div>
        <Encabezado eyebrow="Empresa" titulo="Reportes" descripcion="Las consultas más pedidas, listas para filtrar por período y sitio y bajar a Excel. Ves los reportes de tu área." />
        {def && <div className="mb-4"><Aviso tono="error">Tu rol no tiene acceso a ese reporte.</Aviso></div>}
        <div className="space-y-8">
          {AREAS_REPORTE.map((a) => {
            const rs = visibles.filter((r) => r.area === a.clave);
            if (!rs.length) return null;
            return (
              <section key={a.clave}>
                <div className="eyebrow mb-3">{a.titulo}</div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {rs.map((r) => {
                    const I = ICONOS[r.clave] ?? BarChart3;
                    return (
                      <Link key={r.clave} href={`/panel/reportes?r=${r.clave}`} className="card card-hover group flex items-start gap-3.5">
                        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-marca-50 text-marca-600 ring-1 ring-inset ring-marca-600/15 dark:bg-marca-400/10 dark:text-marca-400">
                          <I className="size-5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2 font-medium text-zinc-900 dark:text-white">
                            {r.titulo}
                            <ChevronRight className="size-4 shrink-0 text-zinc-400 transition group-hover:translate-x-0.5 group-hover:text-marca-600" />
                          </span>
                          <span className="mt-1 block text-sm text-zinc-500 dark:text-zinc-400">{r.descripcion}</span>
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    );
  }

  // ---------- reporte ----------
  const tz = perfil.empresa.zona_horaria;
  const hoyLocal = hoy(tz);
  const { desde, hasta } = normalizarPeriodo(q(sp, 'desde'), q(sp, 'hasta'), hoyLocal);
  const sitioPedido = q(sp, 'sitio');
  const sitioId = def.porSitio && sitioPedido && UUID.test(sitioPedido) ? sitioPedido : undefined;

  const supabase = await createClient();
  const sitios = def.porSitio ? (await supabase.from('sitios').select('id, nombre').order('nombre')).data ?? [] : [];

  let res: ResultadoReporte | null = null;
  let error: string | null = null;
  try {
    res = await ejecutarReporte(def, perfil, { desde, hasta, sitioId });
  } catch (e) {
    console.error(`Reporte ${def.clave} falló:`, e);
    error = (e as Error).message;
  }

  const area = AREAS_REPORTE.find((a) => a.clave === def.area)?.titulo;
  const url = (p: Record<string, string | undefined>) => {
    const u = new URLSearchParams({ r: def.clave, desde, hasta, ...(sitioId ? { sitio: sitioId } : {}) });
    for (const [k, v] of Object.entries(p)) if (v) u.set(k, v); else u.delete(k);
    return `/panel/reportes?${u}`;
  };
  const sitioNombre = sitios.find((s) => s.id === sitioId)?.nombre;
  const excel = res ? filasExcel(res.columnas, res.filas) : null;
  const archivo = `${def.clave}_${def.sinPeriodo ? hoyLocal : `${desde}_${hasta}`}`;

  return (
    <div>
      <Link href="/panel/reportes" className="no-print mb-3 inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-white">
        <ChevronLeft className="size-4" /> Todos los reportes
      </Link>
      <Encabezado eyebrow={area} titulo={def.titulo} descripcion={def.descripcion}>
        {excel && <ExportarExcel nombre={archivo} filas={excel.datos} columnas={excel.cols} />}
        <Imprimir />
      </Encabezado>

      <p className="mb-4 hidden text-sm print:block">
        {def.sinPeriodo ? `Al ${fecha(hoyLocal)}` : `Del ${fecha(desde)} al ${fecha(hasta)}`}{sitioNombre ? ` · ${sitioNombre}` : ''} · {perfil.empresa.nombre}
      </p>

      <div className="no-print card mb-5">
        {!def.sinPeriodo && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {periodosRapidos(hoyLocal).map((p) => {
              const activo = p.desde === desde && p.hasta === hasta;
              return (
                <Link key={p.clave} href={url({ desde: p.desde, hasta: p.hasta })}
                  className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset transition ${activo
                    ? 'bg-marca-600 text-white ring-marca-600'
                    : 'text-zinc-600 ring-zinc-900/10 hover:bg-zinc-50 dark:text-zinc-300 dark:ring-white/10 dark:hover:bg-white/5'}`}>
                  {p.label}
                </Link>
              );
            })}
          </div>
        )}
        <form className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="r" value={def.clave} />
          {def.sinPeriodo ? (
            <><input type="hidden" name="desde" value={desde} /><input type="hidden" name="hasta" value={hasta} /></>
          ) : (
            <>
              <div><label>Desde</label><input type="date" name="desde" defaultValue={desde} max={hoyLocal} className="input" /></div>
              <div><label>Hasta</label><input type="date" name="hasta" defaultValue={hasta} max={hoyLocal} className="input" /></div>
            </>
          )}
          {def.porSitio && (
            <div className="min-w-56">
              <label>Sitio</label>
              <select name="sitio" defaultValue={sitioId ?? ''} className="input">
                <option value="">Todos los sitios</option>
                {sitios.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
              </select>
            </div>
          )}
          <button className="btn-primario"><Filter className="size-4" /> Aplicar</button>
        </form>
      </div>

      {error && <Aviso tono="error">{error}</Aviso>}
      {res && (
        <>
          {res.kpis.length > 0 && (
            <div className={`mb-5 grid gap-3 sm:grid-cols-2 ${res.kpis.length >= 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
              {res.kpis.map((k) => <Stat key={k.etiqueta} etiqueta={k.etiqueta} valor={<span className="block truncate">{k.valor}</span>} detalle={k.detalle} tono={k.tono} />)}
            </div>
          )}
          {res.filas.length === 0
            ? <Vacio titulo="Sin datos">No hay registros para estos filtros. Probá con otro período{def.porSitio ? ' o sitio' : ''}.</Vacio>
            : <TablaReporte columnas={res.columnas} filas={res.filas} moneda={perfil.empresa.moneda} />}
          {res.nota && <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">{res.nota}</p>}
        </>
      )}
    </div>
  );
}
