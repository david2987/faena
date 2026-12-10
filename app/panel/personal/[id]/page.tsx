import { notFound } from 'next/navigation';
import { FormAccion } from '@/components/FormAccion';
import { HistorialPedidos } from '@/components/HistorialPedidos';
import { Badge, Encabezado, Stat } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { hoy, nombreEmpleado } from '@/lib/consultas';
import { formatearMinutos as fm } from '@/lib/domain/horas';
import { sumarDias } from '@/lib/domain/tz';
import { fecha } from '@/lib/formato';
import { calcularHorasPeriodo } from '@/lib/horasServidor';
import { urlsFirmadas } from '@/lib/storage';
import { createClient } from '@/lib/supabase/server';
import { agregarDocumento, darAccesoCampo, editarEmpleado, eliminarDocumento, guardarSitios } from '../actions';
import { FormEmpleado } from '../FormEmpleado';

export default async function FichaEmpleado({ params }: { params: Promise<{ id: string }> }) {
  const perfil = await requirePermiso('personal.ver', 'personal.gestionar');
  const { id } = await params;
  const supabase = await createClient();
  const tz = perfil.empresa.zona_horaria;
  const hasta = hoy(tz);
  const desde = sumarDias(hasta, -29);
  const [{ data: e }, { data: zonas }, { data: sitios }, { data: habilitados }, { data: docs }, { data: acceso }, { data: roles }, { count: faltas }, horas] = await Promise.all([
    supabase.from('empleados').select('*').eq('id', id).maybeSingle(),
    supabase.from('zonas').select('id, nombre').order('nombre'),
    supabase.from('sitios').select('id, nombre').eq('activo', true).order('nombre'),
    supabase.from('empleado_sitios').select('sitio_id').eq('empleado_id', id),
    supabase.from('empleado_documentos').select('*').eq('empleado_id', id).order('vence_el'),
    supabase.from('perfiles').select('id, telefono, activo, rol_id, roles(nombre)').eq('empleado_id', id).maybeSingle(),
    supabase.from('roles').select('id, nombre, superficie').eq('superficie', 'campo').order('nombre'),
    supabase.from('faltas').select('id', { count: 'exact', head: true }).eq('empleado_id', id).eq('motivo', 'sin_entrada').neq('estado', 'justificada').gte('detectada_en', new Date(Date.now() - 30 * 86400000).toISOString()),
    calcularHorasPeriodo(perfil, desde, hasta, id),
  ]);
  if (!e) notFound();
  const r = horas.resumen.get(id);
  const hab = new Set((habilitados ?? []).map((h) => h.sitio_id));
  const archivos = await urlsFirmadas((docs ?? []).map((d) => d.archivo_path));
  const gestiona = perfil.permisos.has('personal.gestionar');
  const hoyYmd = hoy(tz);

  return (
    <div className="space-y-6">
      <Encabezado titulo={nombreEmpleado(e)} descripcion={`Legajo ${e.legajo} · ${e.puesto ?? 'sin puesto'}${e.cuil ? ' · CUIL ' + e.cuil : ''}`}>
        {e.es_cubrefaltas && <Badge tono="violeta">cubrefaltas</Badge>}
      </Encabezado>

      <div>
        <h2 className="mb-2">Últimos 30 días</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Stat etiqueta="Horas trabajadas" valor={fm(r?.trabajadosMin ?? 0)} />
          <Stat etiqueta="Extras" valor={fm(r?.extraMin ?? 0)} />
          <Stat etiqueta="Retardos" valor={`${r?.retardoMin ?? 0} min`} tono={r?.retardoMin ? 'alerta' : undefined} />
          <Stat etiqueta="Faltas" valor={faltas ?? 0} tono={faltas ? 'peligro' : undefined} />
          <Stat etiqueta="Sin salida" valor={r?.incompletas ?? 0} />
        </div>
      </div>

      {gestiona && <div className="card"><h2 className="mb-3">Datos del legajo</h2><FormEmpleado accion={editarEmpleado} e={e} zonas={zonas ?? []} boton="Guardar cambios" /></div>}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card">
          <h2 className="mb-1">Acceso a la app de campo</h2>
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
          <p className="muted mb-1">{acceso ? `Activo · celular ${acceso.telefono ?? '—'} · rol ${(acceso.roles as any)?.nombre}` : 'Sin acceso todavía.'}</p>
          <p className="muted mb-3 text-xs">
            Para entrar: código de empresa <strong className="font-mono">{perfil.empresa.codigo}</strong>, celular y PIN en{' '}
            <span className="font-mono">{`${process.env.NEXT_PUBLIC_APP_URL ?? ''}/campo/login?empresa=${perfil.empresa.codigo}`}</span>
          </p>
          {gestiona && (
            <FormAccion accion={darAccesoCampo} className="grid gap-3 sm:grid-cols-3" boton={acceso ? 'Guardar cambios' : 'Dar acceso'}>
              <input type="hidden" name="empleado_id" value={id} />
              <div><label>Celular</label><input name="celular" defaultValue={acceso?.telefono ?? e.telefono ?? ''} inputMode="numeric" required className="input" /></div>
              <div>
                <label>{acceso ? 'PIN nuevo' : 'PIN (6 dígitos)'}</label>
                <input name="pin" inputMode="numeric" pattern="\d{6}" maxLength={6} required={!acceso} placeholder={acceso ? 'Vacío = no cambia' : ''} className="input" autoComplete="off" />
              </div>
              <div><label>Rol</label>{/* key: al guardar, React 19 reinicia el formulario al valor con el que se montó el select; con la key se vuelve a montar con el rol guardado */}<select key={acceso?.rol_id ?? 'nuevo'} name="rol_id" defaultValue={acceso?.rol_id ?? ''} className="input">{(roles ?? []).map((ro) => <option key={ro.id} value={ro.id}>{ro.nombre}</option>)}</select></div>
              {acceso && <p className="muted text-xs sm:col-span-3">Cambiá sólo lo que necesites. Para cambiar el rol no hace falta el PIN. Para cambiar el celular escribí también un PIN (puede ser el mismo de antes).</p>}
            </FormAccion>
          )}
        </div>
        <div className="card">
          <h2 className="mb-1">Sitios habilitados</h2>
          <p className="muted mb-3">Si no tiene ninguno, ficha en el sitio más cercano de la empresa.</p>
          <FormAccion accion={guardarSitios} boton={gestiona ? 'Guardar sitios' : null}>
            <input type="hidden" name="id" value={id} />
            <div className="grid max-h-56 grid-cols-2 gap-1 overflow-y-auto">
              {(sitios ?? []).map((s) => <label key={s.id} className="flex items-center gap-2 font-normal"><input type="checkbox" name="sitios" value={s.id} defaultChecked={hab.has(s.id)} disabled={!gestiona} />{s.nombre}</label>)}
            </div>
          </FormAccion>
        </div>
      </div>

      <HistorialPedidos perfil={perfil} empleadoId={id} />

      <div className="card">
        <h2 className="mb-3">Documentación</h2>
        <div className="tabla-wrap mb-4"><table>
          <thead><tr><th>Tipo</th><th>Descripción</th><th>Vence</th><th>Archivo</th><th></th></tr></thead>
          <tbody>{(docs ?? []).map((d) => {
            const vencido = d.vence_el && d.vence_el < hoyYmd;
            const proximo = d.vence_el && !vencido && d.vence_el <= sumarDias(hoyYmd, 30);
            return (
              <tr key={d.id}><td>{d.tipo}</td><td>{d.descripcion}</td>
                <td>{fecha(d.vence_el)} {vencido && <Badge tono="rojo">vencido</Badge>}{proximo && <Badge tono="ambar">por vencer</Badge>}</td>
                <td>{d.archivo_path && archivos[d.archivo_path] ? <a className="text-marca-600" target="_blank" href={archivos[d.archivo_path]}>ver</a> : '—'}</td>
                <td>{gestiona && <FormAccion accion={eliminarDocumento} boton="Quitar" botonClase="btn-secundario btn-chico" className="" confirmar="¿Quitar el documento?"><input type="hidden" name="id" value={d.id} /><input type="hidden" name="empleado_id" value={id} /></FormAccion>}</td></tr>
            );
          })}</tbody>
        </table></div>
        {gestiona && (
          <FormAccion accion={agregarDocumento} className="grid gap-3 md:grid-cols-4" boton="Agregar documento" resetear>
            <input type="hidden" name="empleado_id" value={id} />
            <div><label>Tipo</label><select name="tipo" className="input"><option>ART</option><option>Apto médico</option><option>Curso</option><option>Carnet</option><option>Otro</option></select></div>
            <div><label>Descripción</label><input name="descripcion" className="input" /></div>
            <div><label>Vence</label><input type="date" name="vence_el" className="input" /></div>
            <div><label>Archivo</label><input type="file" name="archivo" accept="image/*,application/pdf" className="input" /></div>
          </FormAccion>
        )}
        <p className="muted mt-2 text-xs">Se avisa automáticamente a 30, 7 y 0 días del vencimiento.</p>
      </div>
    </div>
  );
}
