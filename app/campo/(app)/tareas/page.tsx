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
  if (!actual) return <div className="card muted">Las tareas aparecen cuando tenés un turno en curso.</div>;
  const { data: plantillas } = await supabase.from('checklist_plantillas').select('id, nombre, sitio_id, checklist_tareas(id, area, descripcion, requiere_foto, orden)')
    .eq('activo', true).eq('tipo', 'checklist').or(`sitio_id.is.null,sitio_id.eq.${actual.sitio_id}`);
  const hoyIni = new Date(ahora - 16 * 3600000).toISOString();
  const { data: hechas } = await supabase.from('checklist_ejecuciones').select('plantilla_id').eq('empleado_id', perfil.empleado_id ?? '').eq('sitio_id', actual.sitio_id).gte('completada_en', hoyIni);
  const yaHechas = new Set((hechas ?? []).map((h) => h.plantilla_id));
  return (
    <div className="space-y-4">
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
      <h1 className="text-xl">Tareas · {(actual.sitios as any)?.nombre}</h1>
      {(plantillas ?? []).length === 0 && <p className="muted">No hay checklists para este sitio.</p>}
      {(plantillas ?? []).map((p) => yaHechas.has(p.id) ? (
        <div key={p.id} className="card text-marca-700">✓ {p.nombre} — completado en este turno</div>
      ) : (
        <EjecutarChecklist key={p.id} plantillaId={p.id} sitioId={actual.sitio_id} nombre={p.nombre} empresaId={perfil.empresa_id}
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          tareas={[...(p.checklist_tareas as any[])].sort((a, b) => a.orden - b.orden)} />
      ))}
    </div>
  );
}
