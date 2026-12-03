import Link from 'next/link';
import { FormAccion } from '@/components/FormAccion';
import { crearRecorrido } from '@/components/recorridos/actions';
import { Estado } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { fechaHora } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';

export const metadata = { title: 'Recorridos' };

export default async function RecorridosCampo() {
  const perfil = await requirePermiso('recorridos.gestionar');
  const supabase = await createClient();
  const [{ data: sitios }, { data: plantillas }, { data: recientes }] = await Promise.all([
    supabase.from('sitios').select('id, nombre').eq('activo', true).order('nombre'),
    supabase.from('checklist_plantillas').select('id, nombre').eq('tipo', 'recorrido').eq('activo', true),
    supabase.from('recorridos').select('id, estado, created_at, cumplimiento_pct, sitios(nombre)').eq('supervisor_id', perfil.id).order('created_at', { ascending: false }).limit(15),
  ]);
  return (
    <div className="space-y-4">
      <h1 className="text-xl">Nuevo recorrido</h1>
      <FormAccion accion={crearRecorrido} boton="Comenzar" botonClase="btn-primario w-full py-3" className="card space-y-3">
        <input type="hidden" name="base" value="/campo/recorridos" />
        <div><label>Sitio</label><select name="sitio_id" className="input">{(sitios ?? []).map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></div>
        <div><label>Desde plantilla</label><select name="plantilla_id" className="input"><option value="">Punto por punto</option>{(plantillas ?? []).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></div>
      </FormAccion>
      <h2>Mis recorridos</h2>
      <ul className="space-y-2">
        {(recientes ?? []).map((r) => (
          <li key={r.id}><Link href={`/campo/recorridos/${r.id}`} className="card flex justify-between text-sm">
            {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
            <span>{(r.sitios as any)?.nombre}<br /><span className="muted">{fechaHora(r.created_at, perfil.empresa.zona_horaria)}</span></span>
            <span className="text-right"><Estado valor={r.estado} />{r.cumplimiento_pct != null && <div>{r.cumplimiento_pct}%</div>}</span>
          </Link></li>
        ))}
      </ul>
    </div>
  );
}
