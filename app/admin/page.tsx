import { Building2, Clock, Fingerprint, Users } from 'lucide-react';
import Link from 'next/link';
import { FormAccion } from '@/components/FormAccion';
import { Badge, Encabezado, Stat, Vacio } from '@/components/ui';
import { estadoVencimiento } from '@/lib/domain/plan';
import { fecha, fechaHora, hoyLocal, numero } from '@/lib/formato';
import { requireAdminPlataforma, type EmpresaPlataforma, type Plan } from '@/lib/plataforma';
import { createClient } from '@/lib/supabase/server';
import { cambiarEstadoEmpresa, crearEmpresa } from './actions';

export default async function AdminEmpresas() {
  await requireAdminPlataforma();
  const supabase = await createClient();
  const [{ data, error }, { data: planesData }] = await Promise.all([
    supabase.rpc('plataforma_empresas'),
    supabase.from('planes').select('*').eq('activo', true).order('orden'),
  ]);
  const empresas = (data ?? []) as EmpresaPlataforma[];
  const planes = (planesData ?? []) as Plan[];
  const hoy = hoyLocal();
  const activas = empresas.filter((e) => e.activa);

  return (
    <>
      <Encabezado eyebrow="Plataforma" titulo="Empresas clientes" descripcion="Alta de empresas, estado de la cuenta y uso de cada una. Los datos internos de cada empresa no se ven desde acá." />

      {error && <p className="mb-4 text-sm text-red-600">No se pudo leer el listado: {error.message}</p>}

      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat etiqueta="Empresas activas" valor={activas.length} detalle={`${empresas.length - activas.length} suspendidas`} icono={Building2} />
        <Stat etiqueta="Usuarios" valor={numero(activas.reduce((s, e) => s + e.usuarios, 0))} icono={Users} />
        <Stat etiqueta="Empleados activos" valor={numero(activas.reduce((s, e) => s + e.empleados_activos, 0))} icono={Users} />
        <Stat etiqueta="Fichajes (30 días)" valor={numero(activas.reduce((s, e) => s + e.fichajes_30d, 0))} icono={Fingerprint} />
      </div>

      <div className="card mb-6 p-0">
        {empresas.length === 0 ? (
          <div className="p-6"><Vacio titulo="Todavía no hay empresas">Creá la primera con el formulario de abajo.</Vacio></div>
        ) : (
          <div className="tabla-wrap">
            <table>
              <thead>
                <tr><th>Empresa</th><th>Código</th><th>Plan</th><th>Estado</th><th className="text-right">Usuarios</th><th className="text-right">Empleados</th><th className="text-right">Sitios</th><th className="text-right">Fichajes 30 d</th><th>Último fichaje</th><th /></tr>
              </thead>
              <tbody>
                {empresas.map((e) => (
                  <tr key={e.id}>
                    <td><Link href={`/admin/empresas/${e.id}`} className="enlace font-medium">{e.nombre}</Link><div className="muted text-xs">alta {fecha(e.created_at)}</div></td>
                    <td className="font-mono">{e.codigo}</td>
                    <td><VencePlan e={e} hoy={hoy} /></td>
                    <td>
                      {e.activa ? <Badge tono="verde" punto>Activa</Badge> : <Badge tono="rojo" punto>Suspendida</Badge>}
                      {!e.activa && <div className="muted mt-1 max-w-48 text-xs">{e.suspendida_motivo} · {fecha(e.suspendida_en)}</div>}
                    </td>
                    <td className="text-right tabular-nums">{numero(e.usuarios)}</td>
                    <td className="text-right tabular-nums">{numero(e.empleados_activos)}</td>
                    <td className="text-right tabular-nums">{numero(e.sitios)}</td>
                    <td className="text-right tabular-nums">{numero(e.fichajes_30d)}</td>
                    <td className="text-xs">{e.ultimo_fichaje ? <span className="inline-flex items-center gap-1"><Clock className="size-3.5" />{fechaHora(e.ultimo_fichaje)}</span> : '—'}</td>
                    <td>
                      {e.activa ? (
                        <FormAccion accion={cambiarEstadoEmpresa} boton="Suspender" botonClase="btn-peligro btn-chico" className="flex items-start gap-2"
                          confirmar={`¿Suspender ${e.nombre}? Ningún usuario de la empresa va a poder entrar.`}>
                          <input type="hidden" name="empresa_id" value={e.id} /><input type="hidden" name="activa" value="0" />
                          <input name="motivo" required placeholder="Motivo" className="input w-36 py-1 text-xs" />
                        </FormAccion>
                      ) : (
                        <FormAccion accion={cambiarEstadoEmpresa} boton="Reactivar" botonClase="btn-secundario btn-chico" className="">
                          <input type="hidden" name="empresa_id" value={e.id} /><input type="hidden" name="activa" value="1" />
                        </FormAccion>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card max-w-2xl">
        <h2 className="mb-1">Nueva empresa</h2>
        <p className="muted mb-4 text-sm">Crea la empresa con sus roles de fábrica, una zona, un depósito y el usuario de Dirección que la va a administrar.</p>
        <FormAccion accion={crearEmpresa} boton="Crear empresa" resetear className="grid gap-4 sm:grid-cols-2">
          <div><label>Empresa</label><input name="empresa" required className="input" placeholder="Limpiezas del Sur S.A." /></div>
          <div>
            <label>Código (opcional)</label>
            <input name="codigo" pattern="[A-Za-z0-9]{3,10}" maxLength={10} className="input font-mono uppercase" placeholder="Se genera del nombre" />
          </div>
          <div>
            <label>Plan</label>
            <select name="plan" defaultValue={planes.some((p) => p.clave === 'prueba') ? 'prueba' : planes[0]?.clave} className="input">
              {planes.map((p) => <option key={p.clave} value={p.clave}>{p.nombre}{p.dias_prueba ? ` (${p.dias_prueba} días)` : ''}</option>)}
            </select>
          </div>
          <div><label>Nombre de quien administra</label><input name="nombre" required className="input" placeholder="Ana Pérez" /></div>
          <div><label>Email</label><input name="email" type="email" required className="input" placeholder="ana@limpiezasdelsur.com" /></div>
          <div><label>Contraseña inicial</label><input name="password" type="password" minLength={8} required autoComplete="new-password" className="input" /></div>
        </FormAccion>
      </div>
    </>
  );
}

function VencePlan({ e, hoy }: { e: EmpresaPlataforma; hoy: string }) {
  const v = estadoVencimiento(e.vence_el, hoy);
  return (
    <div>
      <div className="text-sm">{e.plan_nombre}</div>
      {v.nivel === 'sin_vencimiento' ? <div className="muted text-xs">sin vencimiento</div> : (
        <div className="mt-0.5">
          <Badge tono={v.nivel === 'vencido' ? 'rojo' : v.nivel === 'aviso' ? 'ambar' : 'gris'}>
            {v.nivel === 'vencido' ? 'venció' : 'vence'} {fecha(e.vence_el)}
          </Badge>
        </div>
      )}
    </div>
  );
}
