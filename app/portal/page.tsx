import { CheckCircle2, ChevronDown, Inbox, LogOut, MessageSquareReply, MessageSquareWarning, Plus, Timer } from 'lucide-react';
import { FormAccion } from '@/components/FormAccion';
import { TemaToggle } from '@/components/TemaToggle';
import { Avatar, Encabezado, Estado, Stat, Vacio } from '@/components/ui';
import { Isotipo } from '@/components/Logo';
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
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950">
      <header className="sticky top-0 z-20 border-b border-zinc-200/70 bg-white/80 backdrop-blur-xl dark:border-white/5 dark:bg-zinc-950/80">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4">
          <div className="flex items-center gap-3">
            <Isotipo className="size-8" />
            <div><div className="text-sm font-semibold">{perfil.empresa.nombre}</div><div className="text-xs text-zinc-500">Portal de clientes</div></div>
          </div>
          <div className="flex items-center gap-2">
            <TemaToggle />
            <Avatar nombre={perfil.nombre} />
            <form action={salir}><button className="btn-icono" aria-label="Salir" title="Salir"><LogOut className="size-4" /></button></form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-8">
        <Encabezado eyebrow="Portal de clientes" titulo={`Hola, ${perfil.nombre.split(' ')[0]}`} descripcion="Seguí el estado de tus reclamos y cargá nuevos pedidos de servicio." />
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat etiqueta="Abiertos" icono={Inbox} valor={m.abiertos} tono={m.abiertos > 0 ? 'alerta' : 'ok'} />
          <Stat etiqueta="1ª respuesta promedio" icono={Timer} valor={formatearDuracion(m.primeraRespuestaMin)} />
          <Stat etiqueta="Solución promedio" icono={CheckCircle2} valor={formatearDuracion(m.solucionMin)} />
        </div>
        {(sitios ?? []).length > 0 && (
          <details className="card group">
            <summary className="flex cursor-pointer items-center gap-3 font-semibold">
              <span className="grid size-9 place-items-center rounded-lg bg-marca-50 text-marca-600 dark:bg-marca-400/10 dark:text-marca-300"><Plus className="size-5" /></span>
              <span className="flex-1">Nuevo reclamo</span><ChevronDown className="size-4 text-zinc-400 transition group-open:rotate-180" />
            </summary>
            <FormAccion accion={crearReclamoPortal} boton="Enviar reclamo" resetear className="mt-5 space-y-4">
              <div><label>Sitio</label><select name="sitio_id" className="input">{sitios!.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></div>
              <div><label>¿Qué pasó?</label><textarea name="descripcion" required minLength={5} maxLength={2000} placeholder="Describí el problema" className="input" rows={3} /></div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div><label>¿Dónde?</label><input name="ubicacion" placeholder="Ej.: baño planta baja" className="input" /></div>
                <div><label>Urgencia</label><select name="urgencia" defaultValue="media" className="input"><option value="baja">Baja</option><option value="media">Media</option><option value="alta">Alta</option></select></div>
              </div>
              <div><label>Foto (opcional)</label><input type="file" name="foto" accept="image/*" className="input" /></div>
            </FormAccion>
          </details>
        )}
        <section>
          <h2 className="mb-3 text-base">Mis reclamos</h2>
          {(reclamos ?? []).length === 0 ? <Vacio icono={MessageSquareWarning} titulo="Sin reclamos">No hay reclamos registrados.</Vacio> : (
            <ul className="space-y-3">
              {(reclamos ?? []).map((r) => (
                <li key={r.id} className="card space-y-2 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                    <div><div className="font-semibold">#{r.numero} · {(r.sitios as any)?.nombre}</div><div className="muted text-xs">{fechaHora(r.created_at, tz)} · urgencia {r.urgencia}{r.ubicacion && ` · ${r.ubicacion}`}</div></div>
                    <Estado valor={r.estado} />
                  </div>
                  <p className="text-zinc-700 dark:text-zinc-300">{r.descripcion}</p>
                  {r.respuesta && (
                    <div className="flex gap-2.5 rounded-xl bg-marca-50/70 p-3 ring-1 ring-inset ring-marca-100 dark:bg-marca-400/5 dark:ring-marca-400/15">
                      <MessageSquareReply className="mt-0.5 size-4 shrink-0 text-marca-600 dark:text-marca-400" />
                      <p><span className="font-medium">Respuesta del equipo:</span> {r.respuesta}</p>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
