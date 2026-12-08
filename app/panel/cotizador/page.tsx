import Link from 'next/link';
import { FormAccion } from '@/components/FormAccion';
import { Encabezado, Estado, Pestanas, Vacio } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { q } from '@/lib/consultas';
import { ETIQUETAS_PARAMETROS, PARAMETROS_POR_DEFECTO, type ParametrosCosto } from '@/lib/domain/cotizador';
import { dinero, fecha, fechaHora } from '@/lib/formato';
import { fechaLocal } from '@/lib/domain/tz';
import { urlLogo } from '@/lib/logo';
import { createClient } from '@/lib/supabase/server';
import { guardarCotizacion, nuevaVersionParametros } from './actions';
import { PresupuestoTrabajo } from './PresupuestoTrabajo';
import { Simulador } from './Simulador';

export const metadata = { title: 'Cotizador' };

/** Segunda opción: presupuesto de monto cerrado con el formato de propuesta de la empresa. */
async function Presupuesto() {
  const perfil = await requirePermiso('cotizador.usar');
  const supabase = await createClient();
  const { data: e } = await supabase.from('empresas').select('direccion, telefono, email').eq('id', perfil.empresa_id).maybeSingle();
  const c = perfil.empresa.config;
  return (
    <PresupuestoTrabajo
      empresa={{ nombre: perfil.empresa.nombre, moneda: perfil.empresa.moneda, direccion: e?.direccion ?? '', telefono: e?.telefono ?? '', email: e?.email ?? '', logo: urlLogo(perfil.empresa.logo_path) }}
      defectos={{
        localidad: c.presupuesto_localidad ?? '', valorHora: c.presupuesto_valor_hora ?? 0, anticipoPct: c.presupuesto_anticipo_pct ?? 30,
        validezDias: c.presupuesto_validez_dias || 5, formaPago: c.presupuesto_forma_pago || 'Transferencia bancaria / efectivo / e-cheq',
      }}
      hoy={fechaLocal(new Date(), perfil.empresa.zona_horaria)}
    />
  );
}

export default async function Cotizador({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const perfil = await requirePermiso('cotizador.usar');
  const sp = await searchParams;
  const vista = q(sp, 'vista') ?? 'nueva';
  const supabase = await createClient();
  const [{ data: versiones }, { data: cotizaciones }, { data: prospectos }, { data: clientes }] = await Promise.all([
    supabase.from('cotizador_parametros').select('*').order('version', { ascending: false }),
    supabase.from('cotizaciones').select('*').order('created_at', { ascending: false }).limit(200),
    supabase.from('prospectos').select('id, nombre').not('etapa', 'in', '(ganado,perdido)').order('nombre'),
    supabase.from('clientes').select('id, nombre').order('nombre'),
  ]);
  const vigente = versiones?.[0];
  const params = { ...PARAMETROS_POR_DEFECTO, ...((vigente?.valores ?? {}) as Partial<ParametrosCosto>) };

  return (
    <div>
      <Encabezado titulo="Cotizador paramétrico" descripcion={`Cotizar en la visita, no días después. Parámetros v${vigente?.version ?? '—'}.`} />
      <Pestanas activa={vista} items={[{ clave: 'nueva', label: 'Nueva cotización', href: '/panel/cotizador' }, { clave: 'presupuesto', label: 'Presupuesto por trabajo', href: '/panel/cotizador?vista=presupuesto' }, { clave: 'propuestas', label: `Propuestas (${cotizaciones?.length ?? 0})`, href: '/panel/cotizador?vista=propuestas' }, { clave: 'parametros', label: 'Parámetros de costo', href: '/panel/cotizador?vista=parametros' }]} />

      {vista === 'nueva' && (
        <FormAccion accion={guardarCotizacion} boton="Guardar propuesta">
          <Simulador parametros={params} />
          <div className="card grid gap-3 md:grid-cols-4">
            <div className="md:col-span-2"><label>Destinatario</label><input name="destinatario" required className="input" placeholder="Empresa / contacto" /></div>
            <div><label>Prospecto</label><select name="prospecto_id" className="input"><option value="">—</option>{(prospectos ?? []).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></div>
            <div><label>Cliente</label><select name="cliente_id" className="input"><option value="">—</option>{(clientes ?? []).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></div>
            <div className="md:col-span-3"><label>Descripción del servicio</label><textarea name="descripcion" rows={2} className="input" placeholder="Servicio de limpieza integral de oficinas…" /></div>
            <div><label>Validez (días)</label><input name="validez_dias" type="number" defaultValue={15} className="input" /></div>
          </div>
        </FormAccion>
      )}

      {vista === 'presupuesto' && <Presupuesto />}

      {vista === 'propuestas' && ((cotizaciones ?? []).length === 0 ? <Vacio>Sin propuestas.</Vacio> : (
        <div className="tabla-wrap"><table>
          <thead><tr><th>N°</th><th>Fecha</th><th>Destinatario</th><th className="text-right">Mensual c/IVA</th><th>Estado</th></tr></thead>
          <tbody>{cotizaciones!.map((c) => (
            <tr key={c.id}><td><Link className="text-marca-600" href={`/panel/cotizador/${c.id}`}>{c.numero}</Link></td><td>{fecha(c.created_at, perfil.empresa.zona_horaria)}</td><td>{c.destinatario}</td>
              <td className="text-right tabular-nums">{dinero(c.total_mensual, perfil.empresa.moneda)}</td><td><Estado valor={c.estado} /></td></tr>
          ))}</tbody>
        </table></div>
      ))}

      {vista === 'parametros' && (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="card lg:col-span-2"><h2 className="mb-1">Parámetros vigentes</h2>
            <p className="muted mb-3">Guardar crea una versión nueva: las propuestas ya emitidas conservan la suya.</p>
            <FormAccion accion={nuevaVersionParametros} className="grid gap-3 md:grid-cols-3" boton="Guardar como versión nueva">
              {(Object.keys(ETIQUETAS_PARAMETROS) as (keyof ParametrosCosto)[]).map((k) => (
                <div key={k}><label>{ETIQUETAS_PARAMETROS[k]}</label><input name={k} type="number" step="0.01" defaultValue={params[k]} className="input" /></div>
              ))}
            </FormAccion>
          </div>
          <div className="card h-fit"><h2 className="mb-2">Versiones</h2>
            <ul className="text-sm">{(versiones ?? []).map((v) => <li key={v.id}>v{v.version} · {fechaHora(v.created_at, perfil.empresa.zona_horaria)}</li>)}</ul>
          </div>
        </div>
      )}
    </div>
  );
}
