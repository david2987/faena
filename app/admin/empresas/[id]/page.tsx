import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FormAccion } from '@/components/FormAccion';
import { Badge, Encabezado, Stat, Vacio } from '@/components/ui';
import { estadoVencimiento, porcentajeUso } from '@/lib/domain/plan';
import { dinero, fecha, fechaHora, hoyLocal, numero } from '@/lib/formato';
import { requireAdminPlataforma, type EmpresaPlataforma, type PagoEmpresa, type Plan } from '@/lib/plataforma';
import { createClient } from '@/lib/supabase/server';
import { cambiarEstadoEmpresa, cambiarPlanEmpresa, registrarPago } from '../../actions';

export const metadata = { title: 'Empresa · Administración' };

const sumarDias = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export default async function AdminEmpresa({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPlataforma();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const [{ data: empresas }, { data: planesData }, { data: pagosData }] = await Promise.all([
    supabase.rpc('plataforma_empresas'),
    supabase.from('planes').select('*').order('orden'),
    supabase.rpc('plataforma_pagos', { p_empresa: id }),
  ]);
  const e = ((empresas ?? []) as EmpresaPlataforma[]).find((x) => x.id === id);
  if (!e) notFound();
  const planes = (planesData ?? []) as Plan[];
  const plan = planes.find((p) => p.clave === e.plan);
  const pagos = (pagosData ?? []) as PagoEmpresa[];
  const hoy = hoyLocal();
  const v = estadoVencimiento(e.vence_el, hoy);
  // Próximo período sugerido: un mes desde el vencimiento actual (o desde hoy si ya venció)
  const desde = e.vence_el && e.vence_el > hoy ? e.vence_el : hoy;
  const sugerido = sumarDias(desde, 30);

  const uso = (etiqueta: string, n: number, max: number | null | undefined) => {
    const pct = porcentajeUso(n, max);
    return <Stat etiqueta={etiqueta} valor={`${numero(n)}${max != null ? ` / ${numero(max)}` : ''}`} detalle={pct == null ? 'sin límite' : `${pct} % del plan`} tono={pct != null && pct >= 100 ? 'alerta' : undefined} />;
  };

  return (
    <>
      <Link href="/admin" className="enlace mb-4 inline-flex items-center gap-1 text-sm"><ArrowLeft className="size-4" />Empresas</Link>
      <Encabezado eyebrow={`Código ${e.codigo}`} titulo={e.nombre} descripcion={`Alta ${fecha(e.created_at)} · último fichaje ${e.ultimo_fichaje ? fechaHora(e.ultimo_fichaje) : '—'}`}>
        {e.activa ? <Badge tono="verde" punto>Activa</Badge> : <Badge tono="rojo" punto>Suspendida</Badge>}
      </Encabezado>
      {!e.activa && <p className="mb-4 text-sm text-red-600">Suspendida el {fecha(e.suspendida_en)}: {e.suspendida_motivo}</p>}

      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        {uso('Empleados activos', e.empleados_activos, plan?.max_empleados)}
        {uso('Sitios activos', e.sitios, plan?.max_sitios)}
        {uso('Usuarios de oficina', e.usuarios, plan?.max_usuarios)}
        <Stat etiqueta="Fichajes (30 días)" valor={numero(e.fichajes_30d)} />
      </div>

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <div className="card">
          <h2 className="mb-1">Plan</h2>
          <p className="muted mb-4 text-sm">
            {e.plan_nombre} · {v.nivel === 'sin_vencimiento' ? 'sin vencimiento' : `${v.nivel === 'vencido' ? 'venció' : 'vence'} el ${fecha(e.vence_el)}`}
            {plan?.dias_gracia ? ` · ${plan.dias_gracia} días de gracia antes de suspender` : ' · se suspende al vencer'}
          </p>
          <FormAccion accion={cambiarPlanEmpresa} boton="Cambiar plan" className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="empresa_id" value={e.id} />
            <div><label>Plan</label>
              <select name="plan" defaultValue={e.plan} className="input">
                {planes.map((p) => <option key={p.clave} value={p.clave}>{p.nombre}{p.activo ? '' : ' (inactivo)'}</option>)}
              </select>
            </div>
            <div><label>Vence el</label><input name="vence_el" type="date" defaultValue={e.vence_el ?? ''} className="input" />
              <p className="muted mt-1 text-xs">Vacío = sin vencimiento.</p></div>
          </FormAccion>
          <p className="muted mt-3 text-xs">Bajar de plan no borra datos: sólo impide nuevas altas por encima del límite.</p>
        </div>

        <div className="card">
          <h2 className="mb-1">Registrar pago</h2>
          <p className="muted mb-4 text-sm">Extiende el vencimiento y reactiva la empresa si estaba suspendida por vencimiento.</p>
          <FormAccion accion={registrarPago} boton="Registrar pago" resetear className="grid gap-3 sm:grid-cols-3">
            <input type="hidden" name="empresa_id" value={e.id} />
            <div><label>Fecha</label><input name="fecha" type="date" defaultValue={hoy} required className="input" /></div>
            <div><label>Monto</label><input name="monto" type="number" step="0.01" min="0" defaultValue={plan?.precio_mensual ?? ''} required className="input" /></div>
            <div><label>Moneda</label><input name="moneda" defaultValue={plan?.moneda ?? 'USD'} maxLength={3} required className="input uppercase" /></div>
            <div><label>Cubre hasta</label><input name="cubre_hasta" type="date" defaultValue={sugerido} required className="input" /></div>
            <div><label>Medio</label><input name="medio" placeholder="Transferencia" className="input" /></div>
            <div><label>Nota</label><input name="nota" placeholder="Factura A 0001-…" className="input" /></div>
          </FormAccion>
        </div>
      </div>

      <div className="card mb-6 p-0">
        <h2 className="p-4 pb-0">Pagos</h2>
        {pagos.length === 0 ? <div className="p-4"><Vacio titulo="Sin pagos registrados">Los pagos que registres aparecen acá y en la Configuración de la empresa.</Vacio></div> : (
          <div className="tabla-wrap">
            <table>
              <thead><tr><th>Fecha</th><th className="text-right">Monto</th><th>Plan</th><th>Cubre hasta</th><th>Medio</th><th>Nota</th></tr></thead>
              <tbody>{pagos.map((p) => (
                <tr key={p.id}>
                  <td>{fecha(p.fecha)}</td><td className="text-right tabular-nums">{dinero(p.monto, p.moneda)}</td>
                  <td>{planes.find((x) => x.clave === p.plan)?.nombre ?? p.plan ?? '—'}</td>
                  <td>{fecha(p.cubre_hasta)}</td><td>{p.medio ?? '—'}</td><td className="text-xs">{p.nota ?? ''}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card max-w-xl">
        <h2 className="mb-3">Estado de la cuenta</h2>
        {e.activa ? (
          <FormAccion accion={cambiarEstadoEmpresa} boton="Suspender" botonClase="btn-peligro" className="flex items-end gap-2"
            confirmar={`¿Suspender ${e.nombre}? Ningún usuario de la empresa va a poder entrar.`}>
            <input type="hidden" name="empresa_id" value={e.id} /><input type="hidden" name="activa" value="0" />
            <div className="flex-1"><label>Motivo</label><input name="motivo" required className="input" /></div>
          </FormAccion>
        ) : (
          <FormAccion accion={cambiarEstadoEmpresa} boton="Reactivar" botonClase="btn-secundario" className="">
            <input type="hidden" name="empresa_id" value={e.id} /><input type="hidden" name="activa" value="1" />
          </FormAccion>
        )}
      </div>
    </>
  );
}
