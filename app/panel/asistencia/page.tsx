import { PencilLine } from 'lucide-react';
import Link from 'next/link';
import { ExportarExcel } from '@/components/ExportarExcel';
import { FormAccion } from '@/components/FormAccion';
import { EnVivo } from '@/components/EnVivo';
import { Badge, Encabezado, Estado, Pestanas, Vacio } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { hoy, nombreEmpleado, q, rangoDias } from '@/lib/consultas';
import { fechaLocal, horaLocal } from '@/lib/domain/tz';
import { fecha, hora, MOTIVOS_FICHAJE } from '@/lib/formato';
import { urlsFirmadas } from '@/lib/storage';
import { createClient } from '@/lib/supabase/server';
import { corregirFichaje } from './actions';

export const metadata = { title: 'Asistencia' };

export default async function Asistencia({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const perfil = await requirePermiso('asistencia.ver');
  const sp = await searchParams;
  const tz = perfil.empresa.zona_horaria;
  const desde = q(sp, 'desde') ?? hoy(tz);
  const hasta = q(sp, 'hasta') ?? desde;
  const emp = q(sp, 'empleado');
  const vista = q(sp, 'vista') ?? 'registro';
  const r = rangoDias(desde, hasta, tz);
  const supabase = await createClient();

  let consulta = supabase
    .from('fichajes')
    .select('*, empleados(id, legajo, nombre, apellido), sitios(nombre, zona_horaria), autor:perfiles!fichajes_autor_id_fkey(nombre)')
    .gte('hora', r.desde).lt('hora', r.hasta).order('hora', { ascending: false }).limit(500);
  if (emp) consulta = consulta.eq('empleado_id', emp);
  const [{ data: fichajes }, { data: empleados }] = await Promise.all([
    consulta,
    supabase.from('empleados').select('id, nombre, apellido, legajo').neq('estado', 'baja').order('apellido'),
  ]);
  const fs = fichajes ?? [];
  const fotos = await urlsFirmadas(fs.map((f) => f.selfie_path));
  const corregidos = new Set(fs.filter((f) => f.corrige_id).map((f) => f.corrige_id));
  const puedeCorregir = perfil.permisos.has('asistencia.corregir');

  const resumen = new Map<string, { nombre: string; legajo: string; entradas: number; validos: number; observados: number; rechazados: number; sinSenal: number }>();
  for (const f of fs) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const e = f.empleados as any;
    const x = resumen.get(f.empleado_id) ?? { nombre: nombreEmpleado(e), legajo: e?.legajo, entradas: 0, validos: 0, observados: 0, rechazados: 0, sinSenal: 0 };
    if (f.tipo === 'entrada' && f.estado !== 'rechazado') x.entradas++;
    if (f.estado === 'valido') x.validos++;
    if (f.estado === 'observado') x.observados++;
    if (f.estado === 'rechazado') x.rechazados++;
    if (f.sin_senal) x.sinSenal++;
    resumen.set(f.empleado_id, x);
  }

  const base = `/panel/asistencia?desde=${desde}&hasta=${hasta}${emp ? `&empleado=${emp}` : ''}`;
  const filasExcel = fs.map((f) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const e = f.empleados as any; const s = f.sitios as any;
    return {
      legajo: e?.legajo, persona: nombreEmpleado(e), sitio: s?.nombre, tipo: f.tipo,
      fecha: fechaLocal(new Date(f.hora), s?.zona_horaria ?? tz), hora: horaLocal(new Date(f.hora), s?.zona_horaria ?? tz),
      estado: f.estado, motivos: (f.motivos ?? []).map((m: string) => MOTIVOS_FICHAJE[m] ?? m).join(', '),
      distancia: f.distancia_m, precision: f.precision_m, sin_senal: f.sin_senal ? 'Sí' : '', correccion: f.motivo_correccion ?? '',
    };
  });

  return (
    <div>
      <Encabezado titulo="Asistencia" descripcion="Registro de cada fichaje con selfie, mapa y validación.">
        <EnVivo tablas={['fichajes']} />
        <ExportarExcel nombre={`asistencia_${desde}_${hasta}`} filas={filasExcel} columnas={[
          { clave: 'legajo', titulo: 'Legajo' }, { clave: 'persona', titulo: 'Persona', ancho: 28 }, { clave: 'sitio', titulo: 'Sitio', ancho: 24 },
          { clave: 'tipo', titulo: 'Tipo' }, { clave: 'fecha', titulo: 'Fecha' }, { clave: 'hora', titulo: 'Hora' }, { clave: 'estado', titulo: 'Estado' },
          { clave: 'motivos', titulo: 'Motivos', ancho: 30 }, { clave: 'distancia', titulo: 'Distancia (m)' }, { clave: 'precision', titulo: 'Precisión GPS (m)' },
          { clave: 'sin_senal', titulo: 'Sin señal' }, { clave: 'correccion', titulo: 'Motivo corrección', ancho: 30 },
        ]} />
      </Encabezado>

      <form className="card mb-4 flex flex-wrap items-end gap-3">
        <div><label>Desde</label><input type="date" name="desde" defaultValue={desde} className="input" /></div>
        <div><label>Hasta</label><input type="date" name="hasta" defaultValue={hasta} className="input" /></div>
        <div className="min-w-56"><label>Persona</label>
          <select name="empleado" defaultValue={emp ?? ''} className="input">
            <option value="">Todas</option>
            {(empleados ?? []).map((e) => <option key={e.id} value={e.id}>{nombreEmpleado(e)} ({e.legajo})</option>)}
          </select>
        </div>
        <input type="hidden" name="vista" value={vista} />
        <button className="btn-secundario">Filtrar</button>
      </form>

      <Pestanas activa={vista} items={[{ clave: 'registro', label: 'Registro de fichajes', href: `${base}&vista=registro` }, { clave: 'resumen', label: 'Resumen por persona', href: `${base}&vista=resumen` }]} />

      {puedeCorregir && (
        <details className="card mb-4">
          <summary className="cursor-pointer font-medium">+ Agregar fichaje faltante (corrección)</summary>
          <FormAccion accion={corregirFichaje} className="mt-3 grid gap-3 md:grid-cols-6" boton="Registrar corrección" resetear>
            <div className="md:col-span-2"><label>Persona</label>
              <select name="empleado_id" required className="input">{(empleados ?? []).map((e) => <option key={e.id} value={e.id}>{nombreEmpleado(e)}</option>)}</select>
            </div>
            <div><label>Tipo</label><select name="tipo" className="input"><option value="entrada">Entrada</option><option value="salida">Salida</option><option value="pausa_inicio">Inicio pausa</option><option value="pausa_fin">Fin pausa</option></select></div>
            <div><label>Fecha</label><input type="date" name="fecha" defaultValue={desde} required className="input" /></div>
            <div><label>Hora (sitio)</label><input type="time" name="hora" required className="input" /></div>
            <div className="md:col-span-6"><label>Motivo (obligatorio)</label><input name="motivo" required minLength={3} className="input" placeholder="Ej.: olvidó fichar la salida, confirmado por el supervisor" /></div>
          </FormAccion>
        </details>
      )}

      {vista === 'resumen' ? (
        resumen.size === 0 ? <Vacio>Sin fichajes en el período.</Vacio> : (
          <div className="tabla-wrap"><table>
            <thead><tr><th>Legajo</th><th>Persona</th><th>Entradas</th><th>Válidos</th><th>Observados</th><th>Rechazados</th><th>Sin señal</th></tr></thead>
            <tbody>{[...resumen.entries()].map(([id, x]) => (
              <tr key={id}><td>{x.legajo}</td><td><Link className="text-marca-600" href={`/panel/personal/${id}`}>{x.nombre}</Link></td><td>{x.entradas}</td><td>{x.validos}</td>
                <td>{x.observados ? <Badge tono="ambar">{x.observados}</Badge> : 0}</td><td>{x.rechazados ? <Badge tono="rojo">{x.rechazados}</Badge> : 0}</td><td>{x.sinSenal}</td></tr>
            ))}</tbody>
          </table></div>
        )
      ) : fs.length === 0 ? <Vacio>Sin fichajes en el período.</Vacio> : (
        <div className="tabla-wrap"><table>
          <thead><tr><th>Selfie</th><th>Persona</th><th>Sitio</th><th>Tipo</th><th>Hora</th><th>Validación</th><th>Ubicación</th><th></th></tr></thead>
          <tbody>{fs.map((f) => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const e = f.empleados as any; const s = f.sitios as any; const tzs = s?.zona_horaria ?? tz;
            return (
              <tr key={f.id} className={corregidos.has(f.id) ? 'opacity-50 line-through' : ''}>
                <td>{f.selfie_path && fotos[f.selfie_path] ? <a href={fotos[f.selfie_path]} target="_blank"><img src={fotos[f.selfie_path]} alt="" className="h-12 w-12 rounded object-cover" /></a> : <span className="muted">—</span>}</td>
                <td>{nombreEmpleado(e)}<div className="muted text-xs">Leg. {e?.legajo}</div></td>
                <td>{s?.nombre ?? '—'}</td>
                <td className="capitalize">{f.tipo.replace('_', ' ')}</td>
                <td className="tabular-nums">{fecha(f.hora, tzs)} {hora(f.hora, tzs)}{f.sin_senal && <div><Badge tono="violeta">sin señal</Badge></div>}</td>
                <td><Estado valor={f.estado} />
                  <div className="mt-1 flex flex-wrap gap-1">{(f.motivos ?? []).filter((m: string) => m !== 'sin_senal').map((m: string) => <span key={m} className="text-xs text-zinc-500">{MOTIVOS_FICHAJE[m] ?? m}</span>)}</div>
                  {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                  {f.motivo_correccion && <div className="mt-1 text-xs text-zinc-500"><PencilLine className="mr-1 inline size-3" />{f.motivo_correccion} · {(f.autor as any)?.nombre}</div>}
                </td>
                <td className="text-xs">{f.lat != null ? <a className="text-marca-600" target="_blank" href={`https://www.openstreetmap.org/?mlat=${f.lat}&mlon=${f.lng}#map=18/${f.lat}/${f.lng}`}>{f.distancia_m != null ? `${Math.round(f.distancia_m)} m` : 'ver'} · ±{Math.round(f.precision_m ?? 0)} m</a> : '—'}</td>
                <td>{puedeCorregir && !corregidos.has(f.id) && (
                  <details><summary className="btn-secundario btn-chico list-none">Corregir</summary>
                    <FormAccion accion={corregirFichaje} className="mt-2 w-64 space-y-2" boton="Guardar corrección">
                      <input type="hidden" name="empleado_id" value={f.empleado_id} /><input type="hidden" name="original_id" value={f.id} />
                      <input type="hidden" name="turno_id" value={f.turno_id ?? ''} /><input type="hidden" name="tz" value={tzs} />
                      <select name="tipo" defaultValue={f.tipo} className="input"><option value="entrada">Entrada</option><option value="salida">Salida</option><option value="pausa_inicio">Inicio pausa</option><option value="pausa_fin">Fin pausa</option></select>
                      <input type="date" name="fecha" defaultValue={fechaLocal(new Date(f.hora), tzs)} className="input" />
                      <input type="time" name="hora" defaultValue={horaLocal(new Date(f.hora), tzs)} className="input" />
                      <input name="motivo" required placeholder="Motivo (obligatorio)" className="input" />
                    </FormAccion>
                  </details>
                )}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
      )}
    </div>
  );
}
