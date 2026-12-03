import { Encabezado, Vacio } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { q } from '@/lib/consultas';
import { fechaHora } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';

export const metadata = { title: 'Auditoría' };
const MODULOS = ['personal', 'asistencia', 'turnos', 'ausencias', 'prenomina', 'pedidos', 'stock', 'compras', 'checklists', 'recorridos', 'reclamos', 'comercial', 'usuarios', 'configuracion'];
const IGNORAR = new Set(['updated_at', 'created_at']);

function cambios(antes: Record<string, unknown> | null, despues: Record<string, unknown> | null) {
  if (!antes || !despues) return null;
  return Object.keys(despues).filter((k) => !IGNORAR.has(k) && JSON.stringify(antes[k]) !== JSON.stringify(despues[k]))
    .map((k) => ({ k, a: antes[k], d: despues[k] }));
}
const corto = (v: unknown) => { const s = typeof v === 'string' ? v : JSON.stringify(v); return s && s.length > 60 ? s.slice(0, 60) + '…' : s ?? '∅'; };

export default async function Auditoria({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const perfil = await requirePermiso('auditoria.ver');
  const sp = await searchParams;
  const modulo = q(sp, 'modulo');
  const supabase = await createClient();
  let c = supabase.from('auditoria').select('*').order('created_at', { ascending: false }).limit(300);
  if (modulo) c = c.eq('modulo', modulo);
  const { data } = await c;
  const ids = [...new Set((data ?? []).map((a) => a.usuario_id).filter(Boolean))];
  const { data: usuarios } = ids.length ? await supabase.from('perfiles').select('id, nombre').in('id', ids) : { data: [] };
  const nombre = new Map((usuarios ?? []).map((u) => [u.id, u.nombre]));
  return (
    <div>
      <Encabezado titulo="Auditoría" descripcion="Quién cambió qué y cuándo, con el antes y el después." />
      <form className="mb-4 flex gap-2"><select name="modulo" defaultValue={modulo ?? ''} className="input max-w-xs"><option value="">Todos los módulos</option>{MODULOS.map((m) => <option key={m}>{m}</option>)}</select><button className="btn-secundario mt-1">Filtrar</button></form>
      {(data ?? []).length === 0 ? <Vacio>Sin registros.</Vacio> : (
        <div className="tabla-wrap"><table>
          <thead><tr><th>Cuándo</th><th>Quién</th><th>Módulo</th><th>Acción</th><th>Detalle</th></tr></thead>
          <tbody>{data!.map((a) => {
            const cs = cambios(a.antes, a.despues);
            return (
              <tr key={a.id}><td className="whitespace-nowrap">{fechaHora(a.created_at, perfil.empresa.zona_horaria)}</td><td>{a.usuario_id ? nombre.get(a.usuario_id) ?? '—' : 'sistema'}</td>
                <td>{a.modulo}<div className="muted text-xs">{a.tabla}</div></td><td>{a.accion === 'INSERT' ? 'Alta' : a.accion === 'UPDATE' ? 'Cambio' : 'Baja'}</td>
                <td className="text-xs">{cs ? cs.map((x) => <div key={x.k}><span className="font-medium">{x.k}</span>: <span className="text-red-600 line-through">{corto(x.a)}</span> → <span className="text-marca-600">{corto(x.d)}</span></div>)
                  : <span className="muted">{corto((a.despues ?? a.antes)?.nombre ?? (a.despues ?? a.antes)?.tipo ?? a.registro_id)}</span>}</td></tr>
            );
          })}</tbody>
        </table></div>
      )}
    </div>
  );
}
