import Link from 'next/link';
import { EnVivo } from '@/components/EnVivo';
import {
  AlarmClock, ArrowRight, BarChart3, Boxes, CalendarClock, MessageSquareWarning, PackageCheck, ShieldAlert, ShieldCheck,
  Trophy, UserCheck, UserX,
} from 'lucide-react';
import { Avatar, Aviso, Badge, Encabezado, Estado, Stat, TituloTarjeta, Vacio } from '@/components/ui';
import { exigirDobleFactor, requirePerfil } from '@/lib/auth';
import { hoy, nombreEmpleado, rangoDias } from '@/lib/consultas';
import { sumarDias, fechaLocal } from '@/lib/domain/tz';
import { hora } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';
import { PrimerosPasos } from './PrimerosPasos';

export const metadata = { title: 'Dirección' };

export default async function Direccion({ searchParams }: { searchParams: Promise<{ denegado?: string }> }) {
  const perfil = await requirePerfil('panel');
  exigirDobleFactor(perfil);
  const sp = await searchParams;
  if (!perfil.permisos.has('panel.ver')) {
    return <Aviso>Tu rol no tiene acceso al panel de dirección. Usá el menú para ir a tus secciones.</Aviso>;
  }
  const supabase = await createClient();
  const tz = perfil.empresa.zona_horaria;
  const hoyYmd = hoy(tz);
  const dia = rangoDias(hoyYmd, hoyYmd, tz);
  const desde14 = sumarDias(hoyYmd, -13);
  const r14 = rangoDias(desde14, hoyYmd, tz);
  const mesYmd = hoyYmd.slice(0, 8) + '01';
  const rMes = rangoDias(mesYmd, hoyYmd, tz);
  const tol = perfil.empresa.config.tolerancia_min ?? 5;

  const [turnosHoy, faltas, entradas14, turnos14, pedidos, existencias, reclamos] = await Promise.all([
    supabase.from('turnos').select('id, estado, inicio, empleado_id, sitio_id, sitios(nombre)').gte('inicio', dia.desde).lt('inicio', dia.hasta).neq('estado', 'cancelado'),
    supabase.from('faltas').select('id, vence_en, motivo, turnos!faltas_turno_id_fkey(inicio), sitios(nombre), empleados!faltas_empleado_id_fkey(nombre, apellido)').in('estado', ['abierta', 'sin_cubrir']).order('vence_en'),
    supabase.from('fichajes').select('empleado_id, hora, turno_id, turnos(inicio), empleados(nombre, apellido)').eq('tipo', 'entrada').neq('estado', 'rechazado').gte('hora', r14.desde < rMes.desde ? r14.desde : rMes.desde).lt('hora', dia.hasta),
    supabase.from('turnos').select('id, inicio, estado').gte('inicio', r14.desde).lt('inicio', dia.hasta).neq('estado', 'cancelado'),
    supabase.from('pedidos').select('id', { count: 'exact', head: true }).eq('estado', 'pendiente'),
    supabase.from('stock_existencias').select('cantidad, materiales(stock_minimo)'),
    supabase.from('reclamos').select('id', { count: 'exact', head: true }).in('estado', ['abierto', 'en_proceso']),
  ]);

  const tHoy = turnosHoy.data ?? [];
  const entradas = entradas14.data ?? [];
  const entradasHoy = entradas.filter((e) => e.hora >= dia.desde);
  const retardos = entradasHoy.filter((e) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ini = (e.turnos as any)?.inicio;
    return ini && (Date.parse(e.hora) - Date.parse(ini)) / 60000 > tol;
  });
  const minRetardo = retardos.reduce((a, e) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return a + Math.round((Date.parse(e.hora) - Date.parse((e.turnos as any).inicio)) / 60000);
  }, 0);
  const presentes = tHoy.filter((t) => t.estado === 'en_curso' || t.estado === 'completado').length;
  const ausentes = tHoy.filter((t) => t.estado === 'ausente').length;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const bajoMinimo = (existencias.data ?? []).filter((x: any) => Number(x.cantidad) < Number(x.materiales?.stock_minimo ?? 0)).length;

  // Asistencia de 14 días
  const dias = Array.from({ length: 14 }, (_, i) => sumarDias(desde14, i));
  const porDia = dias.map((d) => {
    const ts = (turnos14.data ?? []).filter((t) => fechaLocal(new Date(t.inicio), tz) === d);
    const pres = ts.filter((t) => t.estado === 'en_curso' || t.estado === 'completado').length;
    return { d, total: ts.length, pres };
  });

  // Más puntuales del mes
  const punt = new Map<string, { nombre: string; total: number; aTiempo: number }>();
  for (const e of entradas.filter((x) => x.hora >= rMes.desde)) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ini = (e.turnos as any)?.inicio;
    if (!ini) continue;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const p = punt.get(e.empleado_id) ?? { nombre: nombreEmpleado(e.empleados as any), total: 0, aTiempo: 0 };
    p.total++;
    if ((Date.parse(e.hora) - Date.parse(ini)) / 60000 <= tol) p.aTiempo++;
    punt.set(e.empleado_id, p);
  }
  const ranking = [...punt.values()].filter((p) => p.total >= 1).sort((a, b) => b.aTiempo / b.total - a.aTiempo / a.total || b.total - a.total).slice(0, 5);

  const totalHoy = tHoy.length;
  const pctPresentes = totalHoy ? Math.round((100 * presentes) / totalHoy) : 0;
  const promedio14 = (() => {
    const con = porDia.filter((d) => d.total > 0);
    return con.length ? Math.round(con.reduce((a, d) => a + (100 * d.pres) / d.total, 0) / con.length) : null;
  })();
  const horaLocal = Number(new Intl.DateTimeFormat('es-AR', { hour: 'numeric', hour12: false, timeZone: tz }).format(new Date()));
  const saludo = horaLocal < 12 ? 'Buenos días' : horaLocal < 20 ? 'Buenas tardes' : 'Buenas noches';
  const fechaLarga = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz }).format(new Date());
  const DIA_CORTO = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];

  return (
    <div className="space-y-6">
      <Encabezado eyebrow={fechaLarga} titulo={`${saludo}, ${perfil.nombre.split(' ')[0]}`}
        descripcion={`Así está la operación de ${perfil.empresa.nombre} en este momento.`}>
        <EnVivo tablas={['fichajes', 'faltas', 'pedidos', 'reclamos', 'turnos']} />
      </Encabezado>
      {sp.denegado && <Aviso tono="error">No tenés permiso para la sección solicitada.</Aviso>}
      <PrimerosPasos perfil={perfil} />

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Stat etiqueta="Servicios de hoy" valor={totalHoy} detalle="turnos planificados" icono={CalendarClock} href="/panel/turnos" />
        <Stat etiqueta="Presentes" valor={presentes} tono="ok" icono={UserCheck} detalle={totalHoy ? `${pctPresentes}% de los turnos` : 'sin turnos hoy'} href="/panel/asistencia" />
        <Stat etiqueta="Retardos" valor={retardos.length} tono={retardos.length ? 'alerta' : undefined} icono={AlarmClock} detalle={`${minRetardo} min en total`} href="/panel/asistencia" />
        <Stat etiqueta="Ausentes" valor={ausentes} tono={ausentes ? 'peligro' : undefined} icono={UserX} detalle={ausentes ? 'requieren cobertura' : 'todo cubierto'} href="/panel/ausencias" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card lg:col-span-2">
          <TituloTarjeta titulo="Faltas sin cubrir" icono={ShieldAlert}
            descripcion="Turnos sin entrada: el reloj corre hasta que asignes un cubrefaltas."
            accion={<Link href="/panel/ausencias" className="btn-fantasma btn-chico">Ver todas <ArrowRight className="size-3.5" /></Link>} />
          {(faltas.data ?? []).length === 0 ? <Vacio icono={ShieldCheck} titulo="Todo cubierto">No hay faltas abiertas en este momento.</Vacio> : (
            <ul className="-mx-2 divide-y divide-zinc-100 dark:divide-zinc-800/70">
              {(faltas.data ?? []).slice(0, 7).map((f) => {
                const restan = f.vence_en ? Math.round((Date.parse(f.vence_en) - Date.now()) / 60000) : null;
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const persona = f.motivo === 'vacante' ? 'Vacante' : nombreEmpleado(f.empleados as any);
                return (
                  <li key={f.id} className="flex items-center justify-between gap-3 rounded-xl px-2 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar nombre={persona} className="size-9 text-xs" />
                      <div className="min-w-0">
                        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                        <div className="truncate text-sm font-medium text-zinc-900 dark:text-white">{(f.sitios as any)?.nombre}</div>
                        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                        <div className="truncate text-xs text-zinc-500">{persona} · turno de las {hora((f.turnos as any)?.inicio, tz)}</div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {restan !== null && <Badge tono={restan < 0 ? 'rojo' : 'ambar'} punto>{restan < 0 ? `vencida hace ${-restan} min` : `quedan ${restan} min`}</Badge>}
                      <Link href={`/panel/ausencias?falta=${f.id}`} className="btn-primario btn-chico">Asignar</Link>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div className="grid gap-4">
          <Stat etiqueta="Pedidos por aprobar" valor={pedidos.count ?? 0} tono={pedidos.count ? 'alerta' : undefined} icono={PackageCheck} href="/panel/pedidos" detalle="materiales solicitados desde el campo" />
          <Stat etiqueta="Stock bajo mínimo" valor={bajoMinimo} tono={bajoMinimo ? 'peligro' : undefined} icono={Boxes} href="/panel/stock" detalle="materiales a reponer" />
          <Stat etiqueta="Reclamos abiertos" valor={reclamos.count ?? 0} tono={reclamos.count ? 'alerta' : undefined} icono={MessageSquareWarning} href="/panel/reclamos" detalle="por QR, portal o panel" />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card lg:col-span-2">
          <TituloTarjeta titulo="Asistencia de los últimos 14 días" icono={BarChart3} descripcion="Porcentaje de turnos con entrada registrada, por día."
            accion={promedio14 !== null ? <div className="text-right"><div className="text-2xl font-semibold tabular-nums text-zinc-950 dark:text-white">{promedio14}%</div><div className="text-xs text-zinc-500">promedio</div></div> : undefined} />
          <div className="flex h-48 items-end gap-1.5 sm:gap-2">
            {porDia.map((d) => {
              const pct = d.total ? Math.round((100 * d.pres) / d.total) : 0;
              const esHoy = d.d === hoyYmd;
              return (
                <div key={d.d} className="group flex h-full flex-1 flex-col items-center gap-2" title={`${d.d}: ${d.pres} de ${d.total} turnos (${pct}%)`}>
                  <div className="relative w-full flex-1 overflow-hidden rounded-lg bg-zinc-100 dark:bg-white/5">
                    <div className={`absolute inset-x-0 bottom-0 rounded-lg bg-gradient-to-t transition-all duration-500 group-hover:brightness-110 ${esHoy ? 'from-sky-500 to-sky-300' : 'from-marca-600 to-marca-400'}`}
                      style={{ height: `${d.total ? Math.max(pct, 3) : 0}%` }} />
                    <span className="absolute inset-x-0 top-1 text-center text-[10px] font-medium text-zinc-500 opacity-0 transition group-hover:opacity-100">{d.total ? `${pct}%` : '—'}</span>
                  </div>
                  <span className={`text-[10px] tabular-nums ${esHoy ? 'font-semibold text-sky-600' : 'text-zinc-400'}`}>
                    {DIA_CORTO[new Date(d.d + 'T12:00:00Z').getUTCDay()]}{Number(d.d.slice(8))}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
        <div className="card">
          <TituloTarjeta titulo="Más puntuales del mes" icono={Trophy} descripcion={`Entradas dentro de la tolerancia de ${tol} min`} />
          {ranking.length === 0 ? <Vacio icono={Trophy}>Sin fichajes este mes todavía.</Vacio> : (
            <ol className="space-y-3.5">
              {ranking.map((r, i) => {
                const pct = Math.round((100 * r.aTiempo) / r.total);
                return (
                  <li key={r.nombre + i} className="flex items-center gap-3">
                    <span className={`grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold ${i === 0 ? 'bg-amber-100 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300' : 'bg-zinc-100 text-zinc-500 dark:bg-white/5 dark:text-zinc-400'}`}>{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-sm font-medium text-zinc-800 dark:text-zinc-100">{r.nombre}</span>
                        <span className="text-xs font-semibold tabular-nums text-marca-700 dark:text-marca-400">{pct}%</span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-white/5">
                        <div className="h-full rounded-full bg-gradient-to-r from-marca-500 to-teal-400" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </div>

      <div className="card">
        <TituloTarjeta titulo="Turnos de hoy" icono={CalendarClock} descripcion={`${totalHoy} servicios en ${new Set(tHoy.map((t) => t.sitio_id)).size} sitios`}
          accion={<Link href="/panel/turnos" className="btn-fantasma btn-chico">Planificación <ArrowRight className="size-3.5" /></Link>} />
        {tHoy.length === 0 ? <Vacio icono={CalendarClock}>No hay turnos para hoy.</Vacio> : (
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {tHoy.sort((a, b) => a.inicio.localeCompare(b.inicio)).map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-3 rounded-xl bg-zinc-50 px-3 py-2.5 ring-1 ring-inset ring-zinc-950/[0.04] dark:bg-white/[0.03] dark:ring-white/5">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="font-mono text-sm font-medium tabular-nums text-zinc-900 dark:text-white">{hora(t.inicio, tz)}</span>
                  {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                  <span className="truncate text-sm text-zinc-600 dark:text-zinc-300">{(t.sitios as any)?.nombre}</span>
                </div>
                <Estado valor={t.empleado_id ? t.estado : 'abierta'} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
