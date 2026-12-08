import { EnVivo } from '@/components/EnVivo';
import { FormAccion } from '@/components/FormAccion';
import { Badge, Encabezado, Estado, Pestanas, Vacio } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { nombreEmpleado, q } from '@/lib/consultas';
import { fecha, fechaHora, hora } from '@/lib/formato';
import { urlsFirmadas } from '@/lib/storage';
import { createClient } from '@/lib/supabase/server';
import { estadoCobertura, TEXTO_NO_CUBRIBLE } from '@/lib/domain/cobertura';
import { asignarCubrefaltas, justificarFalta, resolverLicencia } from './actions';

export const metadata = { title: 'Ausencias y cobertura' };

export default async function Ausencias({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const perfil = await requirePermiso('ausencias.ver', 'cobertura.asignar');
  const sp = await searchParams;
  const vista = q(sp, 'vista') ?? 'faltas';
  const faltaSel = q(sp, 'falta');
  const tz = perfil.empresa.zona_horaria;
  const supabase = await createClient();
  const asigna = perfil.permisos.has('cobertura.asignar');

  const [{ data: abiertas }, { data: historial }, { data: licencias }] = await Promise.all([
    supabase.from('faltas').select('id, estado, motivo, vence_en, detectada_en, turnos!faltas_turno_id_fkey(inicio, fin), sitios(nombre, zona_horaria), empleados!faltas_empleado_id_fkey(nombre, apellido)')
      .in('estado', ['abierta', 'sin_cubrir']).order('vence_en'),
    supabase.from('faltas').select('id, estado, motivo, detectada_en, resuelta_en, turnos!faltas_turno_id_fkey(inicio), sitios(nombre), empleados!faltas_empleado_id_fkey(nombre, apellido), cubre:empleados!faltas_cubrefaltas_id_fkey(nombre, apellido)')
      .not('estado', 'in', '(abierta,sin_cubrir)').order('detectada_en', { ascending: false }).limit(100),
    supabase.from('licencias').select('*, empleados(nombre, apellido, legajo)').order('created_at', { ascending: false }).limit(100),
  ]);

  let sugeridos: { empleado_id: string; nombre: string; conoce_sitio: boolean; turnos_en_sitio: number }[] = [];
  if (faltaSel && asigna) {
    const { data } = await supabase.rpc('sugerir_cubrefaltas', { p_falta: faltaSel });
    sugeridos = data ?? [];
  }
  const certs = await urlsFirmadas((licencias ?? []).map((l) => l.certificado_path));
  const pendientes = (licencias ?? []).filter((l) => l.estado === 'pendiente').length;

  return (
    <div>
      <Encabezado titulo="Ausencias y cobertura" descripcion="Cada 5 minutos se detectan turnos sin entrada pasada la tolerancia.">
        <EnVivo tablas={['faltas']} />
      </Encabezado>
      <Pestanas activa={vista} items={[
        { clave: 'faltas', label: `Faltas abiertas (${abiertas?.length ?? 0})`, href: '/panel/ausencias?vista=faltas' },
        { clave: 'licencias', label: `Licencias${pendientes ? ` (${pendientes} pendientes)` : ''}`, href: '/panel/ausencias?vista=licencias' },
        { clave: 'historial', label: 'Historial', href: '/panel/ausencias?vista=historial' },
      ]} />

      {vista === 'faltas' && ((abiertas ?? []).length === 0 ? <Vacio titulo="Todo cubierto">No hay faltas abiertas.</Vacio> : (
        <div className="space-y-3">
          {abiertas!.map((f) => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const t = f.turnos as any; const s = f.sitios as any;
            const restan = f.vence_en ? Math.round((Date.parse(f.vence_en) - Date.now()) / 60000) : null;
            const cob = estadoCobertura(t?.inicio, t?.fin);
            const abierta = faltaSel === f.id && cob === 'cubrible';
            return (
              <div key={f.id} className={`card ${abierta ? 'border-marca-500' : ''}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-medium">{s?.nombre} · {fecha(t?.inicio, s?.zona_horaria)} {hora(t?.inicio, s?.zona_horaria)}–{hora(t?.fin, s?.zona_horaria)}</div>
                    {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                    <div className="muted">{f.motivo === 'vacante' ? 'Turno vacante' : f.motivo === 'licencia' ? `Licencia de ${nombreEmpleado(f.empleados as any)}` : `Sin entrada: ${nombreEmpleado(f.empleados as any)}`}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Estado valor={f.estado} />
                    {cob !== 'cubrible' && <Badge tono="gris">{TEXTO_NO_CUBRIBLE[cob]}: sólo se puede justificar</Badge>}
                    {cob === 'cubrible' && restan !== null && <Badge tono={restan < 0 ? 'rojo' : 'ambar'}>{restan < 0 ? `ventana vencida hace ${-restan} min` : `quedan ${restan} min`}</Badge>}
                    {asigna && !abierta && cob === 'cubrible' && <a href={`/panel/ausencias?falta=${f.id}`} className="btn-primario btn-chico">Buscar cubrefaltas</a>}
                    {asigna && <FormAccion accion={justificarFalta} boton="Justificar" botonClase="btn-secundario btn-chico" className="" confirmar="¿Marcar la falta como justificada (no se cubre)?"><input type="hidden" name="falta_id" value={f.id} /></FormAccion>}
                  </div>
                </div>
                {abierta && (
                  <div className="mt-3 border-t border-zinc-100 pt-3 dark:border-zinc-800">
                    <h3 className="mb-2 text-sm font-medium">Cubrefaltas sugeridos (conocen el sitio primero, sin turno superpuesto)</h3>
                    {sugeridos.length === 0 ? <p className="muted">No hay cubrefaltas disponibles. Marcá personas como cubrefaltas en Personal.</p> : (
                      <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                        {sugeridos.map((c) => (
                          <li key={c.empleado_id} className="flex items-center justify-between py-2 text-sm">
                            <span>{c.nombre} {c.conoce_sitio && <Badge tono="verde">conoce el sitio</Badge>} <span className="muted">· {c.turnos_en_sitio} turnos ahí</span></span>
                            <FormAccion accion={asignarCubrefaltas} boton="Asignar" botonClase="btn-primario btn-chico" className="">
                              <input type="hidden" name="falta_id" value={f.id} /><input type="hidden" name="empleado_id" value={c.empleado_id} />
                            </FormAccion>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}

      {vista === 'licencias' && ((licencias ?? []).length === 0 ? <Vacio>Sin licencias.</Vacio> : (
        <div className="tabla-wrap"><table>
          <thead><tr><th>Persona</th><th>Tipo</th><th>Desde</th><th>Hasta</th><th>Paga</th><th>Certificado</th><th>Estado</th><th></th></tr></thead>
          <tbody>{licencias!.map((l) => (
            <tr key={l.id}>
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              <td>{nombreEmpleado(l.empleados as any)}</td><td className="capitalize">{l.tipo}</td><td>{fecha(l.desde)}</td><td>{fecha(l.hasta)}</td>
              <td>{l.paga ? 'Sí' : 'No'}</td>
              <td>{l.certificado_path && certs[l.certificado_path] ? <a className="text-marca-600" target="_blank" href={certs[l.certificado_path]}>ver</a> : '—'}</td>
              <td><Estado valor={l.estado} />{l.motivo_rechazo && <div className="muted text-xs">{l.motivo_rechazo}</div>}</td>
              <td>{l.estado === 'pendiente' && perfil.permisos.has('licencias.aprobar') && (
                <div className="flex gap-1">
                  <FormAccion accion={resolverLicencia} boton="Aprobar" botonClase="btn-primario btn-chico" className=""><input type="hidden" name="id" value={l.id} /><input type="hidden" name="aprobar" value="1" /></FormAccion>
                  <details><summary className="btn-secundario btn-chico list-none">Rechazar</summary>
                    <FormAccion accion={resolverLicencia} boton="Confirmar rechazo" botonClase="btn-peligro btn-chico" className="mt-1 w-56 space-y-1">
                      <input type="hidden" name="id" value={l.id} /><input type="hidden" name="aprobar" value="0" /><input name="motivo" placeholder="Motivo" className="input" required />
                    </FormAccion>
                  </details>
                </div>
              )}</td>
            </tr>
          ))}</tbody>
        </table></div>
      ))}

      {vista === 'historial' && ((historial ?? []).length === 0 ? <Vacio>Sin historial.</Vacio> : (
        <div className="tabla-wrap"><table>
          <thead><tr><th>Turno</th><th>Sitio</th><th>Persona</th><th>Motivo</th><th>Estado</th><th>Cubrió</th><th>Resuelta</th></tr></thead>
          <tbody>{historial!.map((f) => (
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            <tr key={f.id}><td>{fechaHora((f.turnos as any)?.inicio, tz)}</td><td>{(f.sitios as any)?.nombre}</td><td>{nombreEmpleado(f.empleados as any)}</td>
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              <td>{f.motivo}</td><td><Estado valor={f.estado} /></td><td>{(f as any).cubre ? nombreEmpleado((f as any).cubre) : '—'}</td><td>{fechaHora(f.resuelta_en, tz)}</td></tr>
          ))}</tbody>
        </table></div>
      ))}
    </div>
  );
}
