import Link from 'next/link';
import { ExportarExcel } from '@/components/ExportarExcel';
import { Badge, Encabezado, Estado, Vacio } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { nombreEmpleado, q } from '@/lib/consultas';
import { createClient } from '@/lib/supabase/server';
import { crearEmpleado } from './actions';
import { FormEmpleado } from './FormEmpleado';

export const metadata = { title: 'Personal' };

export default async function Personal({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const perfil = await requirePermiso('personal.ver', 'personal.gestionar');
  const sp = await searchParams;
  const buscar = q(sp, 'q') ?? '';
  const supabase = await createClient();
  let c = supabase.from('empleados').select('*, zonas(nombre)').order('apellido');
  if (buscar) c = c.or(`nombre.ilike.%${buscar.replace(/[%,()]/g, '')}%,apellido.ilike.%${buscar.replace(/[%,()]/g, '')}%,legajo.ilike.%${buscar.replace(/[%,()]/g, '')}%`);
  if (q(sp, 'bajas') !== '1') c = c.neq('estado', 'baja');
  const [{ data: empleados }, { data: zonas }, { data: docs }] = await Promise.all([
    c, supabase.from('zonas').select('id, nombre').order('nombre'),
    supabase.from('empleado_documentos').select('empleado_id, vence_el').lte('vence_el', new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)),
  ]);
  const porVencer = new Set((docs ?? []).map((d) => d.empleado_id));

  return (
    <div>
      <Encabezado titulo="Personal" descripcion={`${empleados?.length ?? 0} personas`}>
        <ExportarExcel nombre="personal" filas={(empleados ?? []).map((e) => ({ ...e, zona: (e.zonas as { nombre: string } | null)?.nombre }))} columnas={[
          { clave: 'legajo', titulo: 'Legajo' }, { clave: 'apellido', titulo: 'Apellido' }, { clave: 'nombre', titulo: 'Nombre' }, { clave: 'dni', titulo: 'DNI' },
          { clave: 'cuil', titulo: 'CUIL', ancho: 16 }, { clave: 'puesto', titulo: 'Puesto' }, { clave: 'zona', titulo: 'Zona' }, { clave: 'fecha_ingreso', titulo: 'Ingreso' },
          { clave: 'modalidad', titulo: 'Modalidad' }, { clave: 'estado', titulo: 'Estado' },
        ]} />
      </Encabezado>
      <form className="mb-4 flex gap-2">
        <input name="q" defaultValue={buscar} placeholder="Buscar por nombre o legajo" className="input max-w-sm" />
        <label className="mt-3 flex items-center gap-1 font-normal"><input type="checkbox" name="bajas" value="1" defaultChecked={q(sp, 'bajas') === '1'} /> incluir bajas</label>
        <button className="btn-secundario mt-1">Buscar</button>
      </form>
      {(empleados ?? []).length === 0 ? <Vacio>No hay personal cargado.</Vacio> : (
        <div className="tabla-wrap mb-6"><table>
          <thead><tr><th>Legajo</th><th>Persona</th><th>Puesto</th><th>Zona</th><th>Modalidad</th><th>Estado</th><th></th></tr></thead>
          <tbody>{empleados!.map((e) => (
            <tr key={e.id}><td>{e.legajo}</td><td><Link className="text-marca-600" href={`/panel/personal/${e.id}`}>{nombreEmpleado(e)}</Link></td><td>{e.puesto}</td>
              <td>{(e.zonas as { nombre: string } | null)?.nombre}</td><td className="capitalize">{e.modalidad}</td><td><Estado valor={e.estado} /></td>
              <td className="space-x-1">{e.es_cubrefaltas && <Badge tono="violeta">cubrefaltas</Badge>}{porVencer.has(e.id) && <Badge tono="ambar">docs por vencer</Badge>}</td></tr>
          ))}</tbody>
        </table></div>
      )}
      {perfil.permisos.has('personal.gestionar') && (
        <details className="card"><summary className="cursor-pointer font-medium">+ Alta de personal</summary>
          <div className="mt-4"><FormEmpleado accion={crearEmpleado} zonas={zonas ?? []} boton="Crear legajo" /></div>
        </details>
      )}
    </div>
  );
}
