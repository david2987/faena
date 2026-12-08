import { LogoEmpresa } from '@/components/Logo';
import { notFound } from 'next/navigation';
import { Firma } from '@/components/Firma';
import { FormAccion } from '@/components/FormAccion';
import { Imprimir } from '@/components/Imprimir';
import { Badge, Estado } from '@/components/ui';
import type { Perfil } from '@/lib/auth';
import { cumplimiento } from '@/lib/domain/checklist';
import { fechaHora } from '@/lib/formato';
import { urlsFirmadas } from '@/lib/storage';
import { createClient } from '@/lib/supabase/server';
import { agregarPunto, cerrarRecorrido, evaluarPunto } from './actions';

/** Recorrido de supervisión: evaluación punto por punto, cierre con firma e informe imprimible. */
export async function DetalleRecorrido({ id, perfil, ruta }: { id: string; perfil: Perfil; ruta: string }) {
  const supabase = await createClient();
  const [{ data: r }, { data: puntos }] = await Promise.all([
    supabase.from('recorridos').select('*, sitios(nombre, direccion, clientes(nombre)), perfiles(nombre)').eq('id', id).maybeSingle(),
    supabase.from('recorrido_puntos').select('*').eq('recorrido_id', id).order('orden'),
  ]);
  if (!r) notFound();
  const pts = puntos ?? [];
  const fotos = await urlsFirmadas([...pts.map((p) => p.foto_path), r.firma_path]);
  const abierto = r.estado === 'abierto';
  const pct = abierto ? cumplimiento(pts) : r.cumplimiento_pct;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const s = r.sitios as any;
  const tz = perfil.empresa.zona_horaria;

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="no-print flex justify-end"><Imprimir etiqueta="Informe PDF" /></div>
      <div className="card space-y-4 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
          <div><LogoEmpresa path={perfil.empresa.logo_path} nombre={perfil.empresa.nombre} className="mb-2 h-12 max-w-48" /><div className="text-xl font-bold">{perfil.empresa.nombre}</div><div className="muted">Informe de recorrido de supervisión N° {r.numero}</div></div>
          <div className="text-right">
            <div className="text-3xl font-semibold tabular-nums text-marca-600">{pct == null ? '—' : `${pct}%`}</div>
            <div className="muted text-xs">cumplimiento</div><Estado valor={r.estado} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div><div className="muted">Sitio</div>{s?.nombre}<div className="muted">{s?.direccion}</div></div>
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
          <div><div className="muted">Cliente</div>{s?.clientes?.nombre ?? '—'}<div className="muted">Supervisor: {(r.perfiles as any)?.nombre} · {fechaHora(r.created_at, tz)}</div></div>
        </div>
        <ol className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {pts.map((p, i) => (
            <li key={p.id} className="py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1"><span className="muted mr-1">{i + 1}.</span>{p.area && <span className="muted">{p.area}: </span>}{p.descripcion}
                  {p.observacion && <div className="muted text-sm">Obs.: {p.observacion}</div>}</div>
                {p.foto_path && fotos[p.foto_path] && <img src={fotos[p.foto_path]} alt="" className="h-16 w-16 rounded object-cover" />}
                <div>{p.cumple === true ? <Badge tono="verde">Cumple</Badge> : p.cumple === false ? <Badge tono="rojo">No cumple</Badge> : <Badge>Sin evaluar</Badge>}</div>
              </div>
              {abierto && (
                <FormAccion accion={evaluarPunto} className="no-print mt-2 flex flex-wrap items-center gap-2" boton="Guardar" botonClase="btn-secundario btn-chico">
                  <input type="hidden" name="punto_id" value={p.id} /><input type="hidden" name="ruta" value={ruta} />
                  <label className="flex items-center gap-1 font-normal"><input type="radio" name="cumple" value="si" defaultChecked={p.cumple === true} /> Cumple</label>
                  <label className="flex items-center gap-1 font-normal"><input type="radio" name="cumple" value="no" defaultChecked={p.cumple === false} /> No cumple</label>
                  <input name="observacion" defaultValue={p.observacion ?? ''} placeholder="Observación" className="input max-w-xs" />
                  <input type="file" name="foto" accept="image/*" capture="environment" className="text-xs" />
                </FormAccion>
              )}
            </li>
          ))}
        </ol>
        {abierto ? (
          <div className="no-print space-y-4 border-t pt-4">
            <FormAccion accion={agregarPunto} className="flex flex-wrap gap-2" boton="+ Punto" botonClase="btn-secundario" resetear>
              <input type="hidden" name="recorrido_id" value={id} /><input type="hidden" name="ruta" value={ruta} />
              <input name="area" placeholder="Área" className="input w-32" /><input name="descripcion" placeholder="Punto a controlar" className="input flex-1" />
            </FormAccion>
            <FormAccion accion={cerrarRecorrido} boton="Cerrar recorrido con firma" confirmar="Una vez cerrado, el recorrido no se modifica. ¿Continuar?">
              <input type="hidden" name="id" value={id} /><input type="hidden" name="ruta" value={ruta} />
              <div><label>Nombre de quien firma por el cliente</label><input name="firmante" required className="input" /></div>
              <div><label>Firma del cliente</label><Firma /></div>
            </FormAccion>
          </div>
        ) : (
          <div className="flex items-end justify-between border-t pt-6 text-sm">
            <div><div className="muted">Conformidad del cliente</div><div className="font-medium">{r.firmante_nombre}</div><div className="muted">{fechaHora(r.cerrado_en, tz)}</div></div>
            {r.firma_path && fotos[r.firma_path] && <img src={fotos[r.firma_path]} alt="Firma" className="h-24 border-b" />}
          </div>
        )}
      </div>
    </div>
  );
}
