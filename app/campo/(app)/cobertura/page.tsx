import { Search, ShieldCheck, UserX } from 'lucide-react';
import Link from 'next/link';
import { FormAccion } from '@/components/FormAccion';
import { Badge, Estado, Vacio } from '@/components/ui';
import { asignarCubrefaltas } from '@/app/panel/ausencias/actions';
import { requirePermiso } from '@/lib/auth';
import { hoy, nombreEmpleado, rangoDias } from '@/lib/consultas';
import { estadoCobertura, TEXTO_NO_CUBRIBLE } from '@/lib/domain/cobertura';
import { hora } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';

export const metadata = { title: 'Cobertura' };

/** Supervisor en la calle: turnos de hoy de su zona y asignación de cubrefaltas. */
export default async function Cobertura({ searchParams }: { searchParams: Promise<{ falta?: string }> }) {
  const perfil = await requirePermiso('cobertura.asignar');
  const { falta: faltaSel } = await searchParams;
  const supabase = await createClient();
  const tz = perfil.empresa.zona_horaria;
  const d = hoy(tz);
  const r = rangoDias(d, d, tz);
  const [{ data: faltas }, { data: turnos }] = await Promise.all([
    supabase.from('faltas').select('id, estado, motivo, vence_en, sitios(nombre), empleados!faltas_empleado_id_fkey(nombre, apellido), turnos!faltas_turno_id_fkey(inicio, fin)').in('estado', ['abierta', 'sin_cubrir']).order('detectada_en'),
    supabase.from('turnos').select('id, inicio, fin, estado, sitios(nombre), empleados(nombre, apellido)').gte('inicio', r.desde).lt('inicio', r.hasta).order('inicio'),
  ]);
  const sugeridos = faltaSel ? (await supabase.rpc('sugerir_cubrefaltas', { p_falta: faltaSel })).data ?? [] : [];
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-marca-50 text-marca-600 dark:bg-marca-400/10 dark:text-marca-300"><UserX className="size-5" /></span>
        <div><h1 className="text-xl">Cobertura de hoy</h1><p className="text-sm text-zinc-500">Faltas y turnos de tu zona</p></div>
      </div>
      <h2 className="flex items-center gap-2 text-base">Faltas abiertas <Badge tono={(faltas?.length ?? 0) > 0 ? 'rojo' : 'verde'}>{faltas?.length ?? 0}</Badge></h2>
      {(faltas ?? []).length === 0 && <Vacio icono={ShieldCheck} titulo="Todo cubierto">No hay faltas sin cubrir.</Vacio>}
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
      {(faltas as any[] ?? []).map((f) => { const cob = estadoCobertura(f.turnos?.inicio, f.turnos?.fin); return (
        <div key={f.id} className="card space-y-2 ring-1 ring-red-200 dark:ring-red-500/30">
          <div className="flex justify-between"><strong>{f.sitios?.nombre}</strong><Estado valor={f.estado} /></div>
          <div className="text-sm">{nombreEmpleado(f.empleados) || 'Vacante'} · {hora(f.turnos?.inicio, tz)}–{hora(f.turnos?.fin, tz)}</div>
          {cob !== 'cubrible' ? (
            <p className="muted text-sm">{TEXTO_NO_CUBRIBLE[cob]}: ya no se puede cubrir. Se justifica desde el panel.</p>
          ) : faltaSel === f.id ? (
            <ul className="space-y-1">
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              {(sugeridos as any[]).length === 0 && <li className="muted text-sm">No hay personal libre en ese horario.</li>}
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              {(sugeridos as any[]).map((s) => (
                <li key={s.empleado_id}>
                  <FormAccion accion={asignarCubrefaltas} boton="Asignar" botonClase="btn-primario btn-chico" className="flex items-center justify-between gap-2">
                    <input type="hidden" name="falta_id" value={f.id} /><input type="hidden" name="empleado_id" value={s.empleado_id} />
                    <span className="text-sm">{s.nombre}{s.conoce_sitio && ' · conoce el sitio'}{Number(s.turnos_en_sitio) > 0 && ` (${s.turnos_en_sitio} turnos)`}</span>
                  </FormAccion>
                </li>
              ))}
            </ul>
          ) : <Link href={`/campo/cobertura?falta=${f.id}`} className="btn-primario w-full"><Search className="size-4" />Buscar cubrefaltas</Link>}
        </div>
      ); })}
      <h2 className="pt-2 text-base">Turnos de hoy</h2>
      <ul className="space-y-1">
        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
        {(turnos as any[] ?? []).map((t) => (
          <li key={t.id} className="card flex items-center justify-between py-2 text-sm">
            <span><span className="font-mono tabular-nums">{hora(t.inicio, tz)}–{hora(t.fin, tz)}</span> · {t.sitios?.nombre}<br /><span className="muted">{nombreEmpleado(t.empleados) || 'Vacante'}</span></span>
            <Estado valor={t.estado} />
          </li>
        ))}
      </ul>
    </div>
  );
}
