import { EnVivo } from '@/components/EnVivo';
import { Mapa, type PuntoMapa } from '@/components/Mapa';
import { Encabezado } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { hoy, nombreEmpleado, rangoDias } from '@/lib/consultas';
import { hora } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';

export const metadata = { title: 'Mapa en vivo' };

const COLORES = { en_curso: '#16a34a', retardo: '#f59e0b', fuera: '#dc2626', cubrefaltas: '#7c3aed' };

export default async function MapaEnVivo() {
  const perfil = await requirePermiso('mapa.ver');
  const supabase = await createClient();
  const tz = perfil.empresa.zona_horaria;
  const d = hoy(tz);
  const r = rangoDias(d, d, tz);
  const [{ data: sitios }, { data: fichajes }] = await Promise.all([
    supabase.from('sitios').select('id, nombre, lat, lng, radio_m, poligono').eq('activo', true),
    supabase.from('fichajes').select('id, empleado_id, tipo, hora, lat, lng, estado, motivos, turnos(inicio, es_cobertura), empleados(nombre, apellido)').gte('hora', r.desde).lt('hora', r.hasta).neq('estado', 'rechazado').order('hora'),
  ]);

  // Último fichaje de cada persona; si es salida, no está en el sitio
  const ultimo = new Map<string, NonNullable<typeof fichajes>[number]>();
  for (const f of fichajes ?? []) ultimo.set(f.empleado_id, f);
  const tol = perfil.empresa.config.tolerancia_min ?? 5;
  const primeraEntrada = new Map<string, string>();
  for (const f of fichajes ?? []) if (f.tipo === 'entrada' && !primeraEntrada.has(f.empleado_id)) primeraEntrada.set(f.empleado_id, f.hora);

  const puntos: PuntoMapa[] = [];
  for (const [emp, f] of ultimo) {
    if (f.tipo === 'salida' || f.lat == null || f.lng == null) continue;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const t = f.turnos as any;
    const ent = primeraEntrada.get(emp);
    const conRetardo = t?.inicio && ent && (Date.parse(ent) - Date.parse(t.inicio)) / 60000 > tol;
    const fuera = (f.motivos ?? []).includes('fuera_geocerca');
    const color = fuera ? COLORES.fuera : t?.es_cobertura ? COLORES.cubrefaltas : conRetardo ? COLORES.retardo : COLORES.en_curso;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    puntos.push({ id: emp, lat: f.lat, lng: f.lng, color, titulo: nombreEmpleado(f.empleados as any), detalle: `${f.tipo.replace('_', ' ')} ${hora(f.hora, tz)}` });
  }

  return (
    <div className="space-y-4">
      <Encabezado titulo="Mapa en vivo" descripcion={`${puntos.length} personas en sitio · ${sitios?.length ?? 0} sitios`}>
        <EnVivo tablas={['fichajes']} />
      </Encabezado>
      <div className="flex flex-wrap gap-4 text-sm">
        {[['En curso', COLORES.en_curso], ['Con retardo', COLORES.retardo], ['Fuera de geocerca', COLORES.fuera], ['Cubrefaltas', COLORES.cubrefaltas]].map(([l, c]) => (
          <span key={l} className="flex items-center gap-1"><span className="inline-block h-3 w-3 rounded-full" style={{ background: c }} />{l}</span>
        ))}
      </div>
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
      <Mapa sitios={(sitios ?? []) as any} puntos={puntos} alto={600} />
    </div>
  );
}
