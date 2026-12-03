import { Check, ListChecks } from 'lucide-react';
import { Vacio } from '@/components/ui';
import { requirePerfil } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { EjecutarChecklist } from './EjecutarChecklist';

export const metadata = { title: 'Tareas' };

export default async function Tareas() {
  const perfil = await requirePerfil('campo');
  if (!perfil.permisos.has('checklists.ejecutar')) return <p className="muted">Tu rol no completa checklists.</p>;
  const supabase = await createClient();
  const ahora = Date.now();
  const { data: turnos } = await supabase.from('turnos').select('sitio_id, inicio, fin, sitios(nombre)').eq('empleado_id', perfil.empleado_id ?? '')
    .gte('fin', new Date(ahora - 4 * 3600000).toISOString()).lte('inicio', new Date(ahora + 2 * 3600000).toISOString()).limit(1);
  const actual = turnos?.[0];
  if (!actual) return <Vacio icono={ListChecks} titulo="Sin turno en curso">Las tareas aparecen cuando tenés un turno activo.</Vacio>;
  const { data: plantillas } = await supabase.from('checklist_plantillas').select('id, nombre, sitio_id, checklist_tareas(id, area, descripcion, requiere_foto, orden)')
    .eq('activo', true).eq('tipo', 'checklist').or(`sitio_id.is.null,sitio_id.eq.${actual.sitio_id}`);
  const hoyIni = new Date(ahora - 16 * 3600000).toISOString();
  const { data: hechas } = await supabase.from('checklist_ejecuciones').select('plantilla_id').eq('empleado_id', perfil.empleado_id ?? '').eq('sitio_id', actual.sitio_id).gte('completada_en', hoyIni);
  const yaHechas = new Set((hechas ?? []).map((h) => h.plantilla_id));
  return (
    <div className="space-y-4">
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-marca-50 text-marca-600 dark:bg-marca-400/10 dark:text-marca-300"><ListChecks className="size-5" /></span>
        <div><h1 className="text-xl">Tareas</h1><p className="text-sm text-zinc-500">{(actual.sitios as any)?.nombre}</p></div>
      </div>
      {(plantillas ?? []).length === 0 && <Vacio icono={ListChecks}>No hay checklists para este sitio.</Vacio>}
      {(plantillas ?? []).map((p) => yaHechas.has(p.id) ? (
        <div key={p.id} className="card flex items-center gap-3"><span className="grid size-9 place-items-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300"><Check className="size-5" /></span><span className="text-sm"><span className="block font-medium">{p.nombre}</span><span className="text-zinc-500">Completado en este turno</span></span></div>
      ) : (
        <EjecutarChecklist key={p.id} plantillaId={p.id} sitioId={actual.sitio_id} nombre={p.nombre} empresaId={perfil.empresa_id}
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          tareas={[...(p.checklist_tareas as any[])].sort((a, b) => a.orden - b.orden)} />
      ))}
    </div>
  );
}
