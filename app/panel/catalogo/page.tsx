import { ExportarExcel } from '@/components/ExportarExcel';
import { FormAccion } from '@/components/FormAccion';
import { Badge, Encabezado, Vacio } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { q } from '@/lib/consultas';
import { dinero, numero } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';
import { guardarMaterial } from './actions';

export const metadata = { title: 'Catálogo' };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function Campos({ m = {} }: { m?: Record<string, any> }) {
  return (
    <>
      {m.id && <input type="hidden" name="id" value={m.id} />}
      <div><label>Código</label><input name="codigo" defaultValue={m.codigo} required className="input" /></div>
      <div className="md:col-span-2"><label>Nombre</label><input name="nombre" defaultValue={m.nombre} required className="input" /></div>
      <div><label>Categoría</label><input name="categoria" defaultValue={m.categoria} className="input" /></div>
      <div><label>Tipo</label><select name="tipo" defaultValue={m.tipo ?? 'material'} className="input"><option value="material">Material</option><option value="epp">EPP</option><option value="herramienta">Herramienta</option></select></div>
      <div><label>Unidad</label><input name="unidad" defaultValue={m.unidad ?? 'u'} className="input" /></div>
      <div><label>Costo unitario</label><input name="costo_unitario" type="number" step="0.01" defaultValue={m.costo_unitario ?? 0} className="input" /></div>
      <div><label>Stock mínimo</label><input name="stock_minimo" type="number" step="any" defaultValue={m.stock_minimo ?? 0} className="input" /></div>
    </>
  );
}

export default async function Catalogo({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const perfil = await requirePermiso('catalogo.gestionar', 'stock.ver');
  const sp = await searchParams;
  const buscar = (q(sp, 'q') ?? '').replace(/[%,()]/g, '');
  const supabase = await createClient();
  let c = supabase.from('materiales').select('*').order('nombre');
  if (buscar) c = c.or(`nombre.ilike.%${buscar}%,codigo.ilike.%${buscar}%,categoria.ilike.%${buscar}%`);
  const { data } = await c;
  const gestiona = perfil.permisos.has('catalogo.gestionar');
  return (
    <div>
      <Encabezado titulo="Catálogo" descripcion="Materiales, EPP y herramientas. El costo se actualiza con cada compra recibida.">
        <ExportarExcel nombre="catalogo" filas={data ?? []} columnas={[{ clave: 'codigo', titulo: 'Código' }, { clave: 'nombre', titulo: 'Nombre', ancho: 30 }, { clave: 'categoria', titulo: 'Categoría' }, { clave: 'tipo', titulo: 'Tipo' }, { clave: 'unidad', titulo: 'Unidad' }, { clave: 'costo_unitario', titulo: 'Costo unitario' }, { clave: 'stock_minimo', titulo: 'Stock mínimo' }]} />
      </Encabezado>
      <form className="mb-4 flex gap-2"><input name="q" defaultValue={buscar} placeholder="Buscar" className="input max-w-sm" /><button className="btn-secundario mt-1">Buscar</button></form>
      {(data ?? []).length === 0 ? <Vacio>Catálogo vacío.</Vacio> : (
        <div className="tabla-wrap mb-6"><table>
          <thead><tr><th>Código</th><th>Nombre</th><th>Categoría</th><th>Tipo</th><th>Unidad</th><th className="text-right">Costo</th><th className="text-right">Mínimo</th><th></th></tr></thead>
          <tbody>{data!.map((m) => (
            <tr key={m.id} className={m.activo ? '' : 'opacity-50'}>
              <td>{m.codigo}</td><td>{m.nombre}</td><td>{m.categoria}</td><td><Badge tono={m.tipo === 'epp' ? 'azul' : m.tipo === 'herramienta' ? 'violeta' : 'gris'}>{m.tipo}</Badge></td>
              <td>{m.unidad}</td><td className="text-right tabular-nums">{dinero(m.costo_unitario, perfil.empresa.moneda)}</td><td className="text-right">{numero(m.stock_minimo, 2)}</td>
              <td>{gestiona && <details><summary className="btn-secundario btn-chico list-none">Editar</summary>
                <FormAccion accion={guardarMaterial} className="mt-2 grid w-[36rem] gap-2 md:grid-cols-4" boton="Guardar"><Campos m={m} />
                  <label className="flex items-center gap-1 font-normal"><input type="hidden" name="activo" value="off" /><input type="checkbox" name="activo" value="on" defaultChecked={m.activo} /> Activo</label>
                </FormAccion></details>}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {gestiona && <div className="card"><h2 className="mb-3">Nuevo material</h2><FormAccion accion={guardarMaterial} className="grid gap-3 md:grid-cols-4" boton="Crear" resetear><Campos /></FormAccion></div>}
    </div>
  );
}
