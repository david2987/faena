import 'server-only';
import { agruparJornadas, calcularJornada, resumir, type FichajeHoras, type ResultadoJornada, type ResumenHoras } from './domain/horas';
import type { Perfil } from './auth';
import { configHoras, rangoDias } from './consultas';
import { createClient } from './supabase/server';

export interface JornadaEmpleado extends ResultadoJornada {
  empleadoId: string;
  sitio: string | null;
}

/**
 * Calcula jornadas de un período para todos (o un) empleado(s), en la zona horaria
 * de cada sitio. Base de "Horas", "Mis horas", ficha del empleado y prenómina.
 */
export async function calcularHorasPeriodo(perfil: Perfil, desde: string, hasta: string, empleadoId?: string) {
  const supabase = await createClient();
  const tzEmpresa = perfil.empresa.zona_horaria;
  // margen de un día para cubrir zonas horarias distintas y turnos nocturnos
  const r = rangoDias(desde, hasta, tzEmpresa);
  const margenDesde = new Date(Date.parse(r.desde) - 86400000).toISOString();
  const margenHasta = new Date(Date.parse(r.hasta) + 86400000).toISOString();

  let qf = supabase
    .from('fichajes')
    .select('id, empleado_id, turno_id, sitio_id, tipo, hora, estado, corrige_id, sitios(nombre, zona_horaria)')
    .gte('hora', margenDesde)
    .lt('hora', margenHasta)
    .order('hora');
  let qt = supabase.from('turnos').select('id, empleado_id, inicio, fin, pausa_min, sitio_id').gte('inicio', margenDesde).lt('inicio', margenHasta);
  if (empleadoId) {
    qf = qf.eq('empleado_id', empleadoId);
    qt = qt.eq('empleado_id', empleadoId);
  }
  const [{ data: fichajes }, { data: turnos }, cfgBase] = await Promise.all([qf, qt, configHoras(perfil, desde, hasta)]);

  const turnosPorId = new Map((turnos ?? []).map((t) => [t.id as string, t]));
  type F = FichajeHoras & { empleado_id: string; sitio: string | null; tz: string };
  const porEmpleado = new Map<string, F[]>();
  for (const f of fichajes ?? []) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const s = f.sitios as any;
    const arr = porEmpleado.get(f.empleado_id) ?? [];
    arr.push({
      id: f.id, tipo: f.tipo, hora: new Date(f.hora), estado: f.estado, turno_id: f.turno_id, corrige_id: f.corrige_id,
      empleado_id: f.empleado_id, sitio: s?.nombre ?? null, tz: s?.zona_horaria ?? tzEmpresa,
    });
    porEmpleado.set(f.empleado_id, arr);
  }

  const jornadas: JornadaEmpleado[] = [];
  for (const [emp, fs] of porEmpleado) {
    for (const g of agruparJornadas(fs)) {
      const t = g.turnoId ? turnosPorId.get(g.turnoId) : undefined;
      const tz = (g.fichajes[0] as F).tz;
      const res = calcularJornada(
        g.fichajes,
        t ? { id: t.id, inicio: new Date(t.inicio), fin: new Date(t.fin), pausa_min: t.pausa_min } : null,
        { ...cfgBase, zonaHoraria: tz },
      );
      if (res.fecha < desde || res.fecha > hasta) continue;
      jornadas.push({ ...res, empleadoId: emp, sitio: (g.fichajes[0] as F).sitio });
    }
  }
  jornadas.sort((a, b) => a.fecha.localeCompare(b.fecha));

  const resumen = new Map<string, ResumenHoras>();
  const agrupadas = new Map<string, JornadaEmpleado[]>();
  for (const j of jornadas) agrupadas.set(j.empleadoId, [...(agrupadas.get(j.empleadoId) ?? []), j]);
  for (const [emp, js] of agrupadas) resumen.set(emp, resumir(js));
  return { jornadas, resumen };
}
