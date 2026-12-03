import Link from 'next/link';
import { Estado } from '@/components/ui';
import { requirePerfil } from '@/lib/auth';
import { fechaLocal } from '@/lib/domain/tz';
import { hora } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';
import { Fichar } from './Fichar';

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

export default async function InicioCampo() {
  const perfil = await requirePerfil('campo');
  if (!perfil.empleado_id) return <p className="muted">Tu usuario no tiene legajo asociado. Pedile a la oficina que lo vincule.</p>;
  const supabase = await createClient();
  const tz = perfil.empresa.zona_horaria;
  const ahora = new Date();
  const [{ data: turnos }, { data: habilitados }, { data: todos }, { data: ultimos }] = await Promise.all([
    supabase.from('turnos').select('id, inicio, fin, estado, sitio_id, sitios(id, nombre, lat, lng, radio_m, poligono, zona_horaria)')
      .eq('empleado_id', perfil.empleado_id).gte('fin', new Date(ahora.getTime() - 4 * 3600000).toISOString())
      .not('estado', 'in', '(cancelado,licencia)').order('inicio').limit(8),
    supabase.from('empleado_sitios').select('sitios(id, nombre, lat, lng, radio_m, poligono)').eq('empleado_id', perfil.empleado_id),
    supabase.from('sitios').select('id, nombre, lat, lng, radio_m, poligono').eq('activo', true),
    supabase.from('fichajes').select('tipo, hora, estado').eq('empleado_id', perfil.empleado_id).neq('estado', 'rechazado')
      .gte('hora', new Date(ahora.getTime() - 18 * 3600000).toISOString()).order('hora', { ascending: false }).limit(1),
  ]);
  // Turno del momento: desde 2 h antes del inicio hasta 4 h después del fin (igual que el servidor)
  const actual = (turnos ?? []).find((t) => ahora.getTime() >= Date.parse(t.inicio) - 2 * 3600000 && ahora.getTime() <= Date.parse(t.fin) + 4 * 3600000);
  const proximos = (turnos ?? []).filter((t) => t !== actual && Date.parse(t.inicio) > ahora.getTime()).slice(0, 5);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sitioTurno = actual ? (actual.sitios as any) : null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const hab = (habilitados ?? []).map((h) => h.sitios as any).filter(Boolean);
  const ultimo = ultimos?.[0]?.tipo ?? null;
  const c = perfil.empresa.config;
  const tzT = sitioTurno?.zona_horaria ?? tz;

  return (
    <div className="space-y-4">
      {actual ? (
        <div className="card">
          <div className="muted text-xs uppercase tracking-wider">Turno en curso</div>
          <div className="text-xl font-semibold">{sitioTurno?.nombre}</div>
          <div className="text-lg tabular-nums">{hora(actual.inicio, tzT)} – {hora(actual.fin, tzT)}</div>
          <div className="mt-1"><Estado valor={actual.estado} /></div>
        </div>
      ) : (
        <div className="card"><div className="muted">No tenés un turno ahora. Si fichás, se registra en el sitio habilitado más cercano.</div></div>
      )}

      <Fichar ultimo={ultimo} sitioTurno={sitioTurno} sitios={hab.length ? hab : (todos ?? [])} empresaId={perfil.empresa_id}
        precisionMax={c.precision_max_m ?? 100} exigirSelfie={c.exigir_selfie !== false} />

      {ultimos?.[0] && <p className="muted text-center text-xs">Último fichaje: {ultimos[0].tipo.replace('_', ' ')} a las {hora(ultimos[0].hora, tz)}</p>}

      <div className="card">
        <h2 className="mb-2">Próximos turnos</h2>
        {proximos.length === 0 ? <p className="muted">Sin turnos próximos.</p> : (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {proximos.map((t) => {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const s = t.sitios as any; const f = fechaLocal(new Date(t.inicio), s?.zona_horaria ?? tz);
              return <li key={t.id} className="flex justify-between py-2 text-sm"><span>{DIAS[new Date(f + 'T12:00:00Z').getUTCDay()]} {Number(f.slice(8))} · {s?.nombre}</span><span className="tabular-nums">{hora(t.inicio, s?.zona_horaria)}–{hora(t.fin, s?.zona_horaria)}</span></li>;
            })}
          </ul>
        )}
      </div>

      {perfil.permisos.has('cobertura.asignar') && <Link href="/campo/cobertura" className="btn-secundario w-full py-3">Cobertura de mi zona hoy →</Link>}
    </div>
  );
}
