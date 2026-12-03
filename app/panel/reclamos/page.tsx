import Link from 'next/link';
import { EnVivo } from '@/components/EnVivo';
import { ExportarExcel } from '@/components/ExportarExcel';
import { FormAccion } from '@/components/FormAccion';
import { Badge, Encabezado, Estado, Pestanas, Stat, Vacio } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { q } from '@/lib/consultas';
import { formatearDuracion, promediosReclamos } from '@/lib/domain/reclamos';
import { fechaHora } from '@/lib/formato';
import { urlsFirmadas } from '@/lib/storage';
import { createClient } from '@/lib/supabase/server';
import { actualizarReclamo } from './actions';

export const metadata = { title: 'Reclamos' };

export default async function Reclamos({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const perfil = await requirePermiso('reclamos.ver', 'reclamos.gestionar');
  const sp = await searchParams;
  const estado = q(sp, 'estado') ?? 'activos';
  const sel = q(sp, 'id');
  const tz = perfil.empresa.zona_horaria;
  const supabase = await createClient();
  let c = supabase.from('reclamos').select('*, sitios(nombre), clientes(nombre), responsable:perfiles!reclamos_responsable_id_fkey(nombre)').order('created_at', { ascending: false }).limit(300);
  if (estado === 'activos') c = c.in('estado', ['abierto', 'en_proceso']);
  else if (estado !== 'todos') c = c.eq('estado', estado);
  const desde90 = new Date(Date.now() - 90 * 86400000).toISOString();
  const [{ data: reclamos }, { data: metricas }, { data: responsables }] = await Promise.all([
    c,
    supabase.from('reclamos').select('estado, created_at, primera_respuesta_en, resuelto_en').gte('created_at', desde90),
    supabase.from('perfiles').select('id, nombre, roles!inner(superficie)').eq('activo', true).in('roles.superficie', ['panel', 'campo']).order('nombre'),
  ]);
  const p = promediosReclamos(metricas ?? []);
  const fotos = await urlsFirmadas((reclamos ?? []).filter((r) => r.id === sel).map((r) => r.foto_path));
  const gestiona = perfil.permisos.has('reclamos.gestionar');

  return (
    <div>
      <Encabezado titulo="Reclamos" descripcion="Por QR en cada sitio y desde el portal del cliente.">
        <EnVivo tablas={['reclamos']} />
        <ExportarExcel nombre="reclamos" filas={(reclamos ?? []).map((r) => ({
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          numero: r.numero, fecha: fechaHora(r.created_at, tz), sitio: (r.sitios as any)?.nombre, cliente: (r.clientes as any)?.nombre, origen: r.origen, urgencia: r.urgencia,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          descripcion: r.descripcion, estado: r.estado, responsable: (r as any).responsable?.nombre, primera_respuesta: fechaHora(r.primera_respuesta_en, tz), resuelto: fechaHora(r.resuelto_en, tz),
        }))} columnas={[{ clave: 'numero', titulo: 'N°' }, { clave: 'fecha', titulo: 'Fecha' }, { clave: 'sitio', titulo: 'Sitio', ancho: 22 }, { clave: 'cliente', titulo: 'Cliente' },
          { clave: 'origen', titulo: 'Origen' }, { clave: 'urgencia', titulo: 'Urgencia' }, { clave: 'descripcion', titulo: 'Descripción', ancho: 40 }, { clave: 'estado', titulo: 'Estado' },
          { clave: 'responsable', titulo: 'Responsable' }, { clave: 'primera_respuesta', titulo: '1ª respuesta' }, { clave: 'resuelto', titulo: 'Resuelto' }]} />
      </Encabezado>
      <div className="mb-4 grid grid-cols-3 gap-3">
        <Stat etiqueta="Activos" valor={p.abiertos} tono={p.abiertos ? 'alerta' : 'ok'} />
        <Stat etiqueta="Primera respuesta (prom.)" valor={formatearDuracion(p.primeraRespuestaMin)} detalle="últimos 90 días" />
        <Stat etiqueta="Solución (prom.)" valor={formatearDuracion(p.solucionMin)} detalle="sin contar fuera de alcance" />
      </div>
      <Pestanas activa={estado} items={[['activos', 'Activos'], ['resuelto', 'Resueltos'], ['fuera_alcance', 'Fuera de alcance'], ['todos', 'Todos']].map(([k, l]) => ({ clave: k, label: l, href: `/panel/reclamos?estado=${k}` }))} />
      {(reclamos ?? []).length === 0 ? <Vacio>Sin reclamos.</Vacio> : (
        <div className="space-y-2">
          {reclamos!.map((r) => (
            <div key={r.id} className={`card ${sel === r.id ? 'border-marca-500' : ''}`}>
              <Link href={sel === r.id ? `/panel/reclamos?estado=${estado}` : `/panel/reclamos?estado=${estado}&id=${r.id}`} className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                  <div className="font-medium">#{r.numero} · {(r.sitios as any)?.nombre} {r.ubicacion && <span className="muted">· {r.ubicacion}</span>}</div>
                  <div className="text-sm">{r.descripcion}</div>
                  <div className="muted text-xs">{fechaHora(r.created_at, tz)} · vía {r.origen}{r.contacto_nombre ? ` · ${r.contacto_nombre} ${r.contacto_telefono ?? ''}` : ''}</div>
                </div>
                <div className="flex gap-1"><Badge tono={r.urgencia === 'alta' ? 'rojo' : r.urgencia === 'media' ? 'ambar' : 'gris'}>{r.urgencia}</Badge><Estado valor={r.estado} /></div>
              </Link>
              {sel === r.id && (
                <div className="mt-3 grid gap-4 border-t border-zinc-100 pt-3 md:grid-cols-3 dark:border-zinc-800">
                  <div className="text-sm">
                    {r.foto_path && fotos[r.foto_path] && <a href={fotos[r.foto_path]} target="_blank"><img src={fotos[r.foto_path]} alt="" className="mb-2 max-h-48 rounded" /></a>}
                    <div className="muted">1ª respuesta: {fechaHora(r.primera_respuesta_en, tz)}</div>
                    <div className="muted">Resuelto: {fechaHora(r.resuelto_en, tz)}</div>
                  </div>
                  {gestiona ? (
                    <FormAccion accion={actualizarReclamo} className="space-y-2 md:col-span-2" boton="Guardar">
                      <input type="hidden" name="id" value={r.id} />
                      <div className="grid grid-cols-2 gap-2">
                        <div><label>Estado</label><select name="estado" defaultValue={r.estado} className="input"><option value="abierto">Abierto</option><option value="en_proceso">En proceso</option><option value="resuelto">Resuelto</option><option value="fuera_alcance">Fuera de alcance</option></select></div>
                        <div><label>Responsable</label><select name="responsable_id" defaultValue={r.responsable_id ?? ''} className="input"><option value="">—</option>{(responsables ?? []).map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}</select></div>
                      </div>
                      <div><label>Respuesta (visible en el portal del cliente)</label><textarea name="respuesta" defaultValue={r.respuesta ?? ''} rows={3} className="input" /></div>
                    </FormAccion>
                  ) : r.respuesta && <p className="text-sm md:col-span-2">Respuesta: {r.respuesta}</p>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
