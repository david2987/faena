import { Stat } from '@/components/ui';
import { requirePerfil } from '@/lib/auth';
import { hoy } from '@/lib/consultas';
import { formatearMinutos } from '@/lib/domain/horas';
import { rangoPeriodo } from '@/lib/domain/prenomina';
import { fecha, hora } from '@/lib/formato';
import { calcularHorasPeriodo } from '@/lib/horasServidor';

export const metadata = { title: 'Mis horas' };

export default async function MisHoras() {
  const perfil = await requirePerfil('campo');
  if (!perfil.empleado_id) return <p className="muted">Tu usuario no está vinculado a un empleado.</p>;
  const tz = perfil.empresa.zona_horaria;
  const { desde, hasta } = rangoPeriodo(perfil.empresa.config.periodo_liquidacion ?? 'quincenal', hoy(tz));
  const { jornadas, resumen } = await calcularHorasPeriodo(perfil, desde, hasta, perfil.empleado_id);
  const r = resumen.get(perfil.empleado_id);
  return (
    <div className="space-y-4">
      <h1 className="text-xl">Mis horas</h1>
      <p className="muted text-sm">Período {fecha(desde + 'T12:00:00Z', tz)} al {fecha(hasta + 'T12:00:00Z', tz)}</p>
      <div className="grid grid-cols-2 gap-2">
        <Stat etiqueta="Trabajadas" valor={formatearMinutos(r?.trabajadosMin ?? 0)} detalle={`${r?.jornadas ?? 0} jornadas`} />
        <Stat etiqueta="Extra" valor={formatearMinutos(r?.extraMin ?? 0)} />
        <Stat etiqueta="Nocturnas" valor={formatearMinutos(r?.nocturnosMin ?? 0)} />
        <Stat etiqueta="Retardos" valor={formatearMinutos(r?.retardoMin ?? 0)} tono={(r?.retardoMin ?? 0) > 0 ? 'alerta' : undefined} />
      </div>
      <ul className="space-y-2">
        {jornadas.length === 0 && <li className="muted">Sin jornadas en el período.</li>}
        {jornadas.slice().reverse().map((j, i) => (
          <li key={i} className="card flex items-center justify-between text-sm">
            <span><strong>{fecha(j.fecha + 'T12:00:00Z', tz)}</strong><br /><span className="muted">{j.sitio} · {hora(j.entrada, tz)}–{j.salida ? hora(j.salida, tz) : '…'}</span></span>
            <span className="text-right">{formatearMinutos(j.trabajadosMin)}{j.extraMin > 0 && <><br /><span className="text-xs text-marca-700">+{formatearMinutos(j.extraMin)} extra</span></>}{j.incompleta && <><br /><span className="text-xs text-amber-600">incompleta</span></>}</span>
          </li>
        ))}
      </ul>
      <p className="muted text-xs">Las horas se calculan desde tus fichajes. Si ves un error, avisale a tu encargado para que lo corrija.</p>
    </div>
  );
}
