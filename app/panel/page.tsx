import Link from 'next/link';
import { EnVivo } from '@/components/EnVivo';
import { Aviso, Encabezado, Estado, Stat, Vacio } from '@/components/ui';
import { requirePerfil } from '@/lib/auth';
import { hoy, nombreEmpleado, rangoDias } from '@/lib/consultas';
import { sumarDias, fechaLocal } from '@/lib/domain/tz';
import { hora } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';

export const metadata = { title: 'Dirección' };

export default async function Direccion({ searchParams }: { searchParams: Promise<{ denegado?: string }> }) {
  const perfil = await requirePerfil('panel');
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
    supabase.from('turnos').select('id, estado, inicio, empleado_id, sitios(nombre)').gte('inicio', dia.desde).lt('inicio', dia.hasta).neq('estado', 'cancelado'),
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

  return (
    <div className="space-y-6">
      <Encabezado titulo="Panel de dirección" descripcion={`Hoy en ${perfil.empresa.nombre}`}>
        <EnVivo tablas={['fichajes', 'faltas', 'pedidos', 'reclamos', 'turnos']} />
      </Encabezado>
      {sp.denegado && <Aviso tono="error">No tenés permiso para la sección solicitada.</Aviso>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat etiqueta="Servicios" valor={tHoy.length} detalle="turnos planificados hoy" />
        <Stat etiqueta="Presentes" valor={presentes} tono="ok" />
        <Stat etiqueta="Retardos" valor={retardos.length} tono={retardos.length ? 'alerta' : undefined} detalle={`${minRetardo} min en total`} />
        <Stat etiqueta="Ausentes" valor={ausentes} tono={ausentes ? 'peligro' : undefined} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card lg:col-span-2">
          <div className="mb-3 flex items-center justify-between"><h2>Faltas sin cubrir</h2><Link href="/panel/ausencias" className="text-sm text-marca-600">Ver todas →</Link></div>
          {(faltas.data ?? []).length === 0 ? <Vacio>No hay faltas abiertas.</Vacio> : (
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {(faltas.data ?? []).slice(0, 8).map((f) => {
                const restan = f.vence_en ? Math.round((Date.parse(f.vence_en) - Date.now()) / 60000) : null;
                return (
                  <li key={f.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                    <div>
                      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                      <strong>{(f.sitios as any)?.nombre}</strong> · {hora((f.turnos as any)?.inicio, tz)}
                      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                      <div className="muted">{f.motivo === 'vacante' ? 'Vacante' : nombreEmpleado(f.empleados as any)}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      {restan !== null && <span className={`text-xs ${restan < 0 ? 'text-red-600' : 'text-amber-600'}`}>{restan < 0 ? `vencida hace ${-restan} min` : `quedan ${restan} min`}</span>}
                      <Link href={`/panel/ausencias?falta=${f.id}`} className="btn-primario btn-chico">Asignar</Link>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div className="space-y-3">
          <Link href="/panel/pedidos" className="block"><Stat etiqueta="Pedidos por aprobar" valor={pedidos.count ?? 0} tono={pedidos.count ? 'alerta' : undefined} /></Link>
          <Link href="/panel/stock" className="block"><Stat etiqueta="Stock bajo mínimo" valor={bajoMinimo} tono={bajoMinimo ? 'peligro' : undefined} /></Link>
          <Link href="/panel/reclamos" className="block"><Stat etiqueta="Reclamos abiertos" valor={reclamos.count ?? 0} tono={reclamos.count ? 'alerta' : undefined} /></Link>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card lg:col-span-2">
          <h2 className="mb-3">Asistencia de 14 días</h2>
          <div className="flex h-40 items-end gap-1">
            {porDia.map((d) => (
              <div key={d.d} className="flex flex-1 flex-col items-center gap-1" title={`${d.d}: ${d.pres}/${d.total}`}>
                <div className="relative w-full flex-1 rounded bg-zinc-100 dark:bg-zinc-800">
                  <div className="absolute bottom-0 w-full rounded bg-marca-500" style={{ height: `${d.total ? (100 * d.pres) / d.total : 0}%` }} />
                </div>
                <span className="text-[10px] text-zinc-500">{d.d.slice(8)}</span>
              </div>
            ))}
          </div>
          <p className="muted mt-2 text-xs">Porcentaje de turnos con entrada por día.</p>
        </div>
        <div className="card">
          <h2 className="mb-3">Más puntuales del mes</h2>
          {ranking.length === 0 ? <p className="muted">Sin datos todavía.</p> : (
            <ol className="space-y-2 text-sm">
              {ranking.map((r, i) => (
                <li key={r.nombre + i} className="flex justify-between"><span>{i + 1}. {r.nombre}</span><span className="tabular-nums text-marca-600">{Math.round((100 * r.aTiempo) / r.total)}%</span></li>
              ))}
            </ol>
          )}
        </div>
      </div>

      <div className="card">
        <h2 className="mb-3">Turnos de hoy</h2>
        {tHoy.length === 0 ? <Vacio>No hay turnos para hoy.</Vacio> : (
          <div className="flex flex-wrap gap-2">
            {tHoy.sort((a, b) => a.inicio.localeCompare(b.inicio)).map((t) => (
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              <span key={t.id} className="flex items-center gap-2 rounded-lg border border-zinc-200 px-2 py-1 text-xs dark:border-zinc-800">{hora(t.inicio, tz)} · {(t.sitios as any)?.nombre} <Estado valor={t.empleado_id ? t.estado : 'abierta'} /></span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
