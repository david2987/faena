import { CalendarClock, CalendarOff, ChevronRight, FileSignature, History, MapPin, PackageOpen, Truck, UserX } from 'lucide-react';
import Link from 'next/link';
import { Estado } from '@/components/ui';
import { requirePerfil } from '@/lib/auth';
import { modoSelfie } from '@/lib/domain/fichaje';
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
  const reparte = perfil.permisos.has('pedidos.entregar');
  const [{ data: turnos }, { data: habilitados }, { data: todos }, { data: ultimos }, { count: recibosPendientes }, { data: porRecibir }, { count: paraEntregar }, { count: urgentes }] = await Promise.all([
    supabase.from('turnos').select('id, inicio, fin, estado, sitio_id, sitios(id, nombre, lat, lng, radio_m, poligono, zona_horaria)')
      .eq('empleado_id', perfil.empleado_id).gte('fin', new Date(ahora.getTime() - 4 * 3600000).toISOString())
      .not('estado', 'in', '(cancelado,licencia)').order('inicio').limit(8),
    supabase.from('empleado_sitios').select('sitios(id, nombre, lat, lng, radio_m, poligono)').eq('empleado_id', perfil.empleado_id),
    supabase.from('sitios').select('id, nombre, lat, lng, radio_m, poligono').eq('activo', true),
    supabase.from('fichajes').select('tipo, hora, estado').eq('empleado_id', perfil.empleado_id).neq('estado', 'rechazado')
      .gte('hora', new Date(ahora.getTime() - 18 * 3600000).toISOString()).order('hora', { ascending: false }).limit(1),
    supabase.from('recibos').select('id', { count: 'exact', head: true }).eq('empleado_id', perfil.empleado_id).eq('estado', 'publicado'),
    supabase.rpc('pedidos_por_recibir'),
    reparte ? supabase.from('pedidos').select('id', { count: 'exact', head: true }).in('estado', ['aprobado', 'parcial']) : Promise.resolve({ count: 0 }),
    reparte ? supabase.from('pedidos').select('id', { count: 'exact', head: true }).in('estado', ['aprobado', 'parcial', 'en_camino']).lte('limite_entrega', ahora.toISOString()) : Promise.resolve({ count: 0 }),
  ]);
  const nRecibir = Array.isArray(porRecibir) ? porRecibir.length : 0;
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

  const horaTz = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: tz }).format(ahora));
  const saludo = horaTz < 12 ? 'Buen día' : horaTz < 20 ? 'Buenas tardes' : 'Buenas noches';
  const fechaLarga = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz }).format(ahora);

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow capitalize">{fechaLarga}</p>
        <h1 className="mt-1 text-2xl">{saludo}, {perfil.nombre.split(' ')[0]}</h1>
      </div>

      {!!recibosPendientes && (
        <Link href="/campo/recibos" className="card card-hover flex items-center gap-3 ring-2 ring-amber-400/60">
          <span className="grid size-10 place-items-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-400/10 dark:text-amber-300"><FileSignature className="size-5" /></span>
          <span className="flex-1 text-sm"><span className="block font-medium">{recibosPendientes === 1 ? 'Tenés un recibo para firmar' : `Tenés ${recibosPendientes} recibos para firmar`}</span><span className="text-zinc-500">Revisalo y firmalo desde el celular</span></span>
          <ChevronRight className="size-4 text-zinc-400" />
        </Link>
      )}

      {nRecibir > 0 && (
        <Link href="/campo/pedidos" className="card card-hover flex items-center gap-3 ring-2 ring-violet-400/60">
          <span className="grid size-10 place-items-center rounded-xl bg-violet-50 text-violet-600 dark:bg-violet-400/10 dark:text-violet-300"><PackageOpen className="size-5" /></span>
          <span className="flex-1 text-sm"><span className="block font-medium">{nRecibir === 1 ? 'Llegó un pedido' : `Llegaron ${nRecibir} pedidos`}</span><span className="text-zinc-500">Controlá lo que te dejaron y firmá la recepción</span></span>
          <ChevronRight className="size-4 text-zinc-400" />
        </Link>
      )}

      {!!(paraEntregar || urgentes) && (
        <Link href="/campo/pedidos" className={`card card-hover flex items-center gap-3 ${urgentes ? 'ring-2 ring-red-500/70' : ''}`}>
          <span className={`grid size-10 place-items-center rounded-xl ${urgentes ? 'bg-red-50 text-red-600 dark:bg-red-400/10 dark:text-red-300' : 'bg-marca-50 text-marca-600 dark:bg-marca-400/10 dark:text-marca-300'}`}><Truck className="size-5" /></span>
          <span className="flex-1 text-sm"><span className="block font-medium">{paraEntregar === 1 ? '1 pedido para entregar' : `${paraEntregar} pedidos para entregar`}</span><span className={urgentes ? 'font-medium text-red-600' : 'text-zinc-500'}>{urgentes ? `${urgentes} urgente${urgentes === 1 ? '' : 's'}: pasó el plazo de reparto` : 'En proceso: elegí cuándo los llevás'}</span></span>
          <ChevronRight className="size-4 text-zinc-400" />
        </Link>
      )}

      {actual ? (
        <div className="card relative overflow-hidden">
          <div className="pointer-events-none absolute -right-10 -top-10 size-40 rounded-full bg-marca-400/10 blur-2xl" />
          <div className="flex items-center justify-between">
            <span className="eyebrow">Turno en curso</span>
            <Estado valor={actual.estado} />
          </div>
          <div className="mt-3 flex items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-marca-50 text-marca-600 dark:bg-marca-400/10 dark:text-marca-300"><MapPin className="size-5" /></span>
            <div>
              <div className="text-lg font-semibold leading-tight">{sitioTurno?.nombre}</div>
              <div className="mt-0.5 font-mono text-sm tabular-nums text-zinc-500 dark:text-zinc-400">{hora(actual.inicio, tzT)} – {hora(actual.fin, tzT)}</div>
            </div>
          </div>
        </div>
      ) : (
        <div className="card flex items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-zinc-100 text-zinc-500 dark:bg-white/5 dark:text-zinc-400"><CalendarOff className="size-5" /></span>
          <p className="text-sm text-zinc-600 dark:text-zinc-400"><span className="block font-medium text-zinc-900 dark:text-white">Sin turno ahora</span>{c.exigir_qr ? 'Para fichar, escaneá el QR del sitio donde estás.' : 'Si fichás, se registra en el sitio habilitado más cercano.'}</p>
        </div>
      )}

      <Fichar ultimo={ultimo} sitioTurno={sitioTurno} sitios={hab.length ? hab : (todos ?? [])} empresaId={perfil.empresa_id}
        precisionMax={c.precision_max_m ?? 100} selfieModo={modoSelfie(c)} exigirQr={!!c.exigir_qr} />

      {ultimos?.[0] && (
        <p className="flex items-center justify-center gap-1.5 text-xs text-zinc-500">
          <History className="size-3.5" />Último fichaje: {ultimos[0].tipo.replace('_', ' ')} a las {hora(ultimos[0].hora, tz)}
        </p>
      )}

      <div className="card p-0">
        <div className="flex items-center gap-2 border-b border-zinc-100 px-5 py-4 dark:border-white/5">
          <CalendarClock className="size-4 text-marca-600 dark:text-marca-400" /><h2 className="text-base">Próximos turnos</h2>
        </div>
        {proximos.length === 0 ? <p className="muted px-5 py-6 text-center text-sm">Sin turnos próximos.</p> : (
          <ul className="divide-y divide-zinc-100 dark:divide-white/5">
            {proximos.map((t) => {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const s = t.sitios as any; const f = fechaLocal(new Date(t.inicio), s?.zona_horaria ?? tz);
              return (
                <li key={t.id} className="flex items-center gap-3 px-5 py-3">
                  <div className="w-11 shrink-0 rounded-lg bg-zinc-100 py-1 text-center dark:bg-white/5">
                    <div className="text-[10px] font-medium uppercase text-zinc-500">{DIAS[new Date(f + 'T12:00:00Z').getUTCDay()].slice(0, 3)}</div>
                    <div className="text-base font-semibold leading-none">{Number(f.slice(8))}</div>
                  </div>
                  <div className="min-w-0 flex-1 truncate text-sm font-medium">{s?.nombre}</div>
                  <span className="font-mono text-xs tabular-nums text-zinc-500">{hora(t.inicio, s?.zona_horaria)}–{hora(t.fin, s?.zona_horaria)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {perfil.permisos.has('cobertura.asignar') && (
        <Link href="/campo/cobertura" className="card card-hover flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-400/10 dark:text-amber-300"><UserX className="size-5" /></span>
          <span className="flex-1 text-sm"><span className="block font-medium">Cobertura de mi zona</span><span className="text-zinc-500">Faltas de hoy y cubrefaltas</span></span>
          <ChevronRight className="size-4 text-zinc-400" />
        </Link>
      )}
    </div>
  );
}
