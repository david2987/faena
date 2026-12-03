import { FormAccion } from '@/components/FormAccion';
import { TemaToggle } from '@/components/TemaToggle';
import { Estado, Stat } from '@/components/ui';
import { salir } from '@/app/login/actions';
import { requirePerfil } from '@/lib/auth';
import { formatearDuracion, promediosReclamos } from '@/lib/domain/reclamos';
import { fechaHora } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';
import { crearReclamoPortal } from './actions';

export const metadata = { title: 'Portal de clientes' };

/** Portal del cliente: sus sitios, sus reclamos con el estado y la respuesta, y alta de reclamos. */
export default async function Portal() {
  const perfil = await requirePerfil('portal');
  const supabase = await createClient();
  const tz = perfil.empresa.zona_horaria;
  const [{ data: sitios }, { data: reclamos }] = await Promise.all([
    supabase.from('sitios').select('id, nombre').eq('activo', true).order('nombre'),
    supabase.from('reclamos').select('id, numero, estado, descripcion, ubicacion, urgencia, respuesta, created_at, primera_respuesta_en, resuelto_en, origen, sitios(nombre)').order('created_at', { ascending: false }).limit(100),
  ]);
  const m = promediosReclamos(reclamos ?? []);
  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4">
      <header className="flex items-center justify-between">
        <div>
          <div className="text-sm font-semibold uppercase tracking-widest text-marca-600">{perfil.empresa.nombre}</div>
          <h1>Portal de clientes</h1>
        </div>
        <div className="flex items-center gap-2"><TemaToggle /><form action={salir}><button className="btn-secundario btn-chico">Salir</button></form></div>
      </header>
      <div className="grid grid-cols-3 gap-2">
        <Stat etiqueta="Abiertos" valor={m.abiertos} />
        <Stat etiqueta="1ª respuesta prom." valor={formatearDuracion(m.primeraRespuestaMin)} />
        <Stat etiqueta="Solución prom." valor={formatearDuracion(m.solucionMin)} />
      </div>
      {(sitios ?? []).length > 0 && (
        <details className="card">
          <summary className="cursor-pointer font-semibold">Nuevo reclamo</summary>
          <FormAccion accion={crearReclamoPortal} boton="Enviar reclamo" resetear className="mt-3 space-y-3">
            <div><label>Sitio</label><select name="sitio_id" className="input">{sitios!.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></div>
            <textarea name="descripcion" required minLength={5} maxLength={2000} placeholder="¿Qué pasó?" className="input" rows={3} />
            <div className="grid grid-cols-2 gap-2">
              <div><label>¿Dónde?</label><input name="ubicacion" placeholder="Ej.: baño planta baja" className="input" /></div>
              <div><label>Urgencia</label><select name="urgencia" defaultValue="media" className="input"><option value="baja">Baja</option><option value="media">Media</option><option value="alta">Alta</option></select></div>
            </div>
            <div><label>Foto (opcional)</label><input type="file" name="foto" accept="image/*" className="input" /></div>
          </FormAccion>
        </details>
      )}
      <h2>Mis reclamos</h2>
      {(reclamos ?? []).length === 0 && <p className="muted">No hay reclamos registrados.</p>}
      <ul className="space-y-2">
        {(reclamos ?? []).map((r) => (
          <li key={r.id} className="card space-y-1 text-sm">
            {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
            <div className="flex justify-between"><strong>#{r.numero} · {(r.sitios as any)?.nombre}</strong><Estado valor={r.estado} /></div>
            <div className="muted text-xs">{fechaHora(r.created_at, tz)} · urgencia {r.urgencia}{r.ubicacion && ` · ${r.ubicacion}`}</div>
            <p>{r.descripcion}</p>
            {r.respuesta && <p className="rounded bg-marca-50 p-2 dark:bg-marca-950"><strong>Respuesta:</strong> {r.respuesta}</p>}
          </li>
        ))}
      </ul>
    </main>
  );
}
