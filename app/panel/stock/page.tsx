import { ExportarExcel } from '@/components/ExportarExcel';
import { FormAccion } from '@/components/FormAccion';
import { Badge, Encabezado, Pestanas, Stat, Vacio } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { q } from '@/lib/consultas';
import { dinero, fechaHora, numero } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';
import { crearDeposito, registrarMovimiento } from './actions';

export const metadata = { title: 'Stock' };

export default async function Stock({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const perfil = await requirePermiso('stock.ver');
  const sp = await searchParams;
  const vista = q(sp, 'vista') ?? 'existencias';
  const supabase = await createClient();
  const m = perfil.empresa.moneda;
  const [{ data: depositos }, { data: materiales }, { data: existencias }, { data: movimientos }, { data: sitios }] = await Promise.all([
    supabase.from('depositos').select('id, nombre, tipo, sitios(nombre)').eq('activo', true).order('nombre'),
    supabase.from('materiales').select('id, codigo, nombre, unidad, costo_unitario, stock_minimo').eq('activo', true).order('nombre'),
    supabase.from('stock_existencias').select('deposito_id, material_id, cantidad'),
    vista === 'movimientos' ? supabase.from('stock_movimientos').select('*, materiales(nombre, unidad), depositos!stock_movimientos_deposito_id_fkey(nombre), destino:depositos!stock_movimientos_deposito_destino_id_fkey(nombre), sitios(nombre), perfiles(nombre)').order('created_at', { ascending: false }).limit(300) : Promise.resolve({ data: [] }),
    supabase.from('sitios').select('id, nombre').eq('activo', true).order('nombre'),
  ]);
  const ex = new Map<string, number>();
  const total = new Map<string, number>();
  for (const x of existencias ?? []) {
    ex.set(`${x.deposito_id}|${x.material_id}`, Number(x.cantidad));
    total.set(x.material_id, (total.get(x.material_id) ?? 0) + Number(x.cantidad));
  }
  const valor = (materiales ?? []).reduce((a, mt) => a + (total.get(mt.id) ?? 0) * Number(mt.costo_unitario), 0);
  const bajos = (materiales ?? []).filter((mt) => (total.get(mt.id) ?? 0) < Number(mt.stock_minimo));
  const mueve = perfil.permisos.has('stock.mover');

  return (
    <div>
      <Encabezado titulo="Stock y depósitos">
        <ExportarExcel nombre="existencias" filas={(materiales ?? []).map((mt) => ({
          codigo: mt.codigo, material: mt.nombre, unidad: mt.unidad, ...Object.fromEntries((depositos ?? []).map((d) => [d.id, ex.get(`${d.id}|${mt.id}`) ?? 0])),
          total: total.get(mt.id) ?? 0, minimo: Number(mt.stock_minimo), valor: (total.get(mt.id) ?? 0) * Number(mt.costo_unitario),
        }))} columnas={[{ clave: 'codigo', titulo: 'Código' }, { clave: 'material', titulo: 'Material', ancho: 28 }, { clave: 'unidad', titulo: 'Unidad' },
          ...(depositos ?? []).map((d) => ({ clave: d.id, titulo: d.nombre })), { clave: 'total', titulo: 'Total' }, { clave: 'minimo', titulo: 'Mínimo' }, { clave: 'valor', titulo: 'Valor' }]} />
      </Encabezado>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3">
        <Stat etiqueta="Valor del inventario" valor={dinero(valor, m)} />
        <Stat etiqueta="Bajo mínimo" valor={bajos.length} tono={bajos.length ? 'peligro' : 'ok'} />
        <Stat etiqueta="Depósitos" valor={depositos?.length ?? 0} />
      </div>
      <Pestanas activa={vista} items={[{ clave: 'existencias', label: 'Existencias', href: '/panel/stock' }, { clave: 'movimientos', label: 'Movimientos', href: '/panel/stock?vista=movimientos' }, { clave: 'depositos', label: 'Depósitos', href: '/panel/stock?vista=depositos' }]} />

      {vista === 'existencias' && ((materiales ?? []).length === 0 ? <Vacio>Cargá materiales en el Catálogo.</Vacio> : (
        <div className="tabla-wrap"><table>
          <thead><tr><th>Material</th>{(depositos ?? []).map((d) => <th key={d.id} className="text-right">{d.nombre}</th>)}<th className="text-right">Total</th><th className="text-right">Mínimo</th></tr></thead>
          <tbody>{materiales!.map((mt) => {
            const t = total.get(mt.id) ?? 0;
            return (
              <tr key={mt.id}><td>{mt.nombre} <span className="muted text-xs">{mt.codigo}</span></td>
                {(depositos ?? []).map((d) => <td key={d.id} className="text-right tabular-nums">{numero(ex.get(`${d.id}|${mt.id}`) ?? 0, 2)}</td>)}
                <td className="text-right font-medium tabular-nums">{numero(t, 2)} {mt.unidad}</td>
                <td className="text-right">{t < Number(mt.stock_minimo) ? <Badge tono="rojo">{numero(mt.stock_minimo, 2)}</Badge> : numero(mt.stock_minimo, 2)}</td></tr>
            );
          })}</tbody>
        </table></div>
      ))}

      {vista === 'movimientos' && (
        <div className="tabla-wrap"><table>
          <thead><tr><th>Fecha</th><th>Tipo</th><th>Material</th><th>Depósito</th><th className="text-right">Cantidad</th><th>Sitio / ref.</th><th>Autor</th></tr></thead>
          <tbody>{(movimientos ?? []).map((mv) => (
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            <tr key={mv.id}><td>{fechaHora(mv.created_at, perfil.empresa.zona_horaria)}</td><td className="capitalize">{mv.tipo}</td><td>{(mv.materiales as any)?.nombre}</td>
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              <td>{(mv.depositos as any)?.nombre}{mv.tipo === 'transferencia' && ` → ${(mv as any).destino?.nombre}`}</td>
              <td className="text-right tabular-nums">{['egreso', 'consumo', 'transferencia'].includes(mv.tipo) ? '−' : mv.cantidad < 0 ? '' : '+'}{numero(mv.cantidad, 2)}</td>
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              <td>{(mv.sitios as any)?.nombre ?? mv.referencia_tipo}{mv.observacion ? ` · ${mv.observacion}` : ''}</td><td>{(mv.perfiles as any)?.nombre}</td></tr>
          ))}</tbody>
        </table></div>
      )}

      {vista === 'depositos' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="tabla-wrap"><table><thead><tr><th>Depósito</th><th>Tipo</th><th>Sitio</th></tr></thead>
            {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
            <tbody>{(depositos ?? []).map((d) => <tr key={d.id}><td>{d.nombre}</td><td className="capitalize">{d.tipo}</td><td>{(d.sitios as any)?.nombre ?? '—'}</td></tr>)}</tbody></table></div>
          {perfil.permisos.has('catalogo.gestionar') && (
            <div className="card"><h2 className="mb-3">Nuevo depósito</h2>
              <FormAccion accion={crearDeposito} boton="Crear" resetear>
                <div><label>Nombre</label><input name="nombre" required className="input" /></div>
                <div><label>Tipo</label><select name="tipo" className="input"><option value="central">Central</option><option value="panol">Pañol</option><option value="obra">En obra</option><option value="cliente">En el cliente</option></select></div>
                <div><label>Sitio (opcional)</label><select name="sitio_id" className="input"><option value="">—</option>{(sitios ?? []).map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></div>
              </FormAccion>
            </div>
          )}
        </div>
      )}

      {mueve && vista !== 'depositos' && (
        <details className="card mt-6"><summary className="cursor-pointer font-medium">+ Registrar movimiento</summary>
          <FormAccion accion={registrarMovimiento} className="mt-3 grid gap-3 md:grid-cols-6" boton="Registrar" resetear>
            <div><label>Tipo</label><select name="tipo" className="input"><option value="ingreso">Ingreso</option><option value="egreso">Egreso</option><option value="transferencia">Transferencia</option><option value="ajuste">Ajuste (±)</option></select></div>
            <div className="md:col-span-2"><label>Material</label><select name="material_id" className="input">{(materiales ?? []).map((mt) => <option key={mt.id} value={mt.id}>{mt.nombre}</option>)}</select></div>
            <div><label>Depósito</label><select name="deposito_id" className="input">{(depositos ?? []).map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}</select></div>
            <div><label>Destino (transf.)</label><select name="deposito_destino_id" className="input"><option value="">—</option>{(depositos ?? []).map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}</select></div>
            <div><label>Cantidad</label><input name="cantidad" type="number" step="any" required className="input" /></div>
            <div className="md:col-span-6"><label>Observación</label><input name="observacion" className="input" /></div>
          </FormAccion>
          <p className="muted mt-2 text-xs">Los movimientos son inmutables. No se permite quedar en negativo salvo que la configuración lo habilite.</p>
        </details>
      )}
    </div>
  );
}
