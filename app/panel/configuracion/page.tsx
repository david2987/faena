import { FormAccion } from '@/components/FormAccion';
import { textoVencimiento, UsoPlan } from '@/components/Plan';
import { Badge, Encabezado } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { getMiPlan } from '@/lib/cuenta';
import { modoSelfie } from '@/lib/domain/fichaje';
import { dinero, fecha, hoyLocal } from '@/lib/formato';
import { urlLogo } from '@/lib/logo';
import { createClient } from '@/lib/supabase/server';
import { agregarFeriado, agregarZona, guardarConfiguracion, guardarSeguridadAvisos, ocultarPrimerosPasos, quitarFeriado, quitarLogo, subirLogo } from './actions';

export const metadata = { title: 'Configuración' };

export default async function Configuracion() {
  const perfil = await requirePermiso('configuracion.gestionar');
  const supabase = await createClient();
  const [{ data: e }, { data: zonas }, { data: feriados }, plan, { data: pagos }] = await Promise.all([
    supabase.from('empresas').select('*').eq('id', perfil.empresa_id).single(),
    supabase.from('zonas').select('*').order('nombre'),
    supabase.from('feriados').select('*').gte('fecha', new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10)).order('fecha'),
    getMiPlan(),
    supabase.from('pagos_empresa').select('id, fecha, monto, moneda, cubre_hasta, medio').order('fecha', { ascending: false }).limit(12),
  ]);
  const { data: envios } = await supabase.from('avisos_envios').select('canal, estado, error, actualizado_en')
    .gte('created_at', new Date(Date.now() - 7 * 86400000).toISOString()).order('actualizado_en', { ascending: false }).limit(1000);
  const resumen = (canal: string) => {
    const xs = (envios ?? []).filter((x) => x.canal === canal);
    const ok = xs.filter((x) => ['enviado', 'entregado', 'leido'].includes(x.estado)).length;
    const err = xs.filter((x) => x.estado === 'error');
    return { total: xs.length, ok, errores: err.length, ultimoError: err[0]?.error ?? null };
  };
  const rPush = resumen('push');
  const rWa = resumen('whatsapp');
  const logo = urlLogo(perfil.empresa.logo_path);
  const vence = plan ? textoVencimiento(plan, hoyLocal(perfil.empresa.zona_horaria)) : null;
  const c = perfil.empresa.config;
  const Num = ({ k, l, ayuda }: { k: keyof typeof c; l: string; ayuda?: string }) => (
    <div><label>{l}</label><input name={k} type="number" step="any" defaultValue={c[k] as number} className="input" />{ayuda && <p className="mt-1 text-xs text-zinc-500">{ayuda}</p>}</div>
  );
  const Chk = ({ k, l }: { k: keyof typeof c; l: string }) => <label className="flex items-center gap-2 font-normal"><input type="checkbox" name={k} defaultChecked={!!c[k]} />{l}</label>;
  return (
    <div className="space-y-6">
      <Encabezado titulo="Configuración de la empresa">
        {c.onboarding_oculto && (
          <FormAccion accion={ocultarPrimerosPasos} boton="Mostrar primeros pasos" botonClase="btn-secundario btn-chico" className="">
            <input type="hidden" name="mostrar" value="1" />
          </FormAccion>
        )}
      </Encabezado>

      {plan && (
        <div id="plan" className="card scroll-mt-24">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <h2>Plan {plan.nombre}</h2>
            {plan.es_prueba && <Badge tono="azul">prueba</Badge>}
            {plan.precio_mensual != null && plan.precio_mensual > 0 && <span className="muted text-sm">{dinero(plan.precio_mensual, plan.moneda)} por mes</span>}
            <span className="muted ml-auto text-sm">{vence ?? 'Sin vencimiento'}</span>
          </div>
          <UsoPlan plan={plan} />
          <p className="muted mt-4 text-xs">Al llegar a un límite no se pueden dar de alta más empleados, sitios o usuarios de oficina. Nada se borra. Para cambiar de plan o renovar, escribinos.</p>
          {(pagos ?? []).length > 0 && (
            <div className="tabla-wrap mt-4">
              <table>
                <thead><tr><th>Pago</th><th className="text-right">Monto</th><th>Cubre hasta</th><th>Medio</th></tr></thead>
                <tbody>{(pagos ?? []).map((p) => (
                  <tr key={p.id}><td>{fecha(p.fecha)}</td><td className="text-right tabular-nums">{dinero(p.monto, p.moneda)}</td><td>{fecha(p.cubre_hasta)}</td><td>{p.medio ?? '—'}</td></tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <div id="logo" className="card scroll-mt-24">
        <h2 className="mb-1">Logo</h2>
        <p className="muted mb-4 text-sm">Aparece en el panel, en el ingreso de la empresa y en remitos, propuestas, órdenes de compra e informes. PNG, JPG o WEBP de hasta 1 MB, idealmente con fondo transparente.</p>
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <div className="flex h-28 w-56 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-3 dark:border-zinc-700 dark:bg-white/5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {logo ? <img src={logo} alt={`Logo de ${perfil.empresa.nombre}`} className="h-full w-full object-contain" /> : <span className="muted text-xs">Sin logo</span>}
          </div>
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
            {/* El aviso del resultado va debajo de la fila, no entre el archivo y el botón */}
            <FormAccion accion={subirLogo} boton={logo ? 'Reemplazar logo' : 'Subir logo'} resetear
              className="contents [&>div]:order-last [&>div]:basis-full">
              <input type="file" name="logo" accept="image/png,image/jpeg,image/webp" required className="input min-w-0 basis-full sm:max-w-80 sm:flex-1 sm:basis-auto" />
            </FormAccion>
            {logo && <FormAccion accion={quitarLogo} boton="Quitar" botonClase="btn-secundario" className="contents [&>div]:order-last [&>div]:basis-full" confirmar="¿Quitar el logo?" />}
          </div>
        </div>
      </div>
      <div id="seguridad" className="card scroll-mt-24">
        <h2 className="mb-1">Seguridad y avisos</h2>
        <p className="muted mb-4 text-sm">Cada usuario activa el doble factor y elige sus canales de aviso en «Mi cuenta» (arriba a la derecha) o en «Más» de la app de campo.</p>
        <FormAccion accion={guardarSeguridadAvisos} boton="Guardar">
          <Chk k="exigir_2fa" l="Exigir autenticación de doble factor al personal de oficina (la app de campo sigue con el PIN)" />
          <Chk k="whatsapp_activo" l="Permitir que los usuarios reciban los avisos por WhatsApp" />
        </FormAccion>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {[['Notificaciones push', rPush], ['WhatsApp', rWa]].map(([t, r]) => {
            const x = r as typeof rPush;
            return (
              <div key={t as string} className="rounded-xl bg-zinc-50 p-3 text-sm dark:bg-white/5">
                <div className="font-medium">{t as string} <span className="muted font-normal">· últimos 7 días</span></div>
                {x.total === 0 ? <div className="muted">Sin envíos.</div> : (
                  <div>{x.ok} enviados de {x.total}{x.errores > 0 && <span className="text-red-600 dark:text-red-400"> · {x.errores} con error</span>}</div>
                )}
                {x.ultimoError && <div className="muted mt-1 truncate text-xs" title={x.ultimoError}>Último error: {x.ultimoError}</div>}
              </div>
            );
          })}
        </div>
      </div>

      <FormAccion accion={guardarConfiguracion} boton="Guardar configuración">
        <div className="card grid gap-3 md:grid-cols-4">
          <h2 className="md:col-span-4">Empresa</h2>
          <div className="md:col-span-2"><label>Nombre</label><input name="nombre" defaultValue={e?.nombre} className="input" /></div>
          <div>
            <label>Código de empresa</label>
            <input value={perfil.empresa.codigo} readOnly className="input bg-zinc-50 font-mono dark:bg-white/5" />
            <p className="muted mt-1 text-xs">Lo usa el personal de campo para ingresar. Para cambiarlo, escribinos.</p>
          </div>
          <div><label>CUIT</label><input name="cuit" defaultValue={e?.cuit ?? ''} className="input" /></div>
          <div><label>Teléfono</label><input name="telefono" defaultValue={e?.telefono ?? ''} className="input" /></div>
          <div><label>Email</label><input name="email" type="email" defaultValue={e?.email ?? ''} className="input" /></div>
          <div className="md:col-span-2"><label>Dirección (membrete)</label><input name="direccion" defaultValue={e?.direccion ?? ''} className="input" /></div>
          <div><label>Zona horaria</label><input name="zona_horaria" defaultValue={e?.zona_horaria} className="input" /></div>
          <div><label>Moneda</label><select name="moneda" defaultValue={e?.moneda} className="input"><option>ARS</option><option>USD</option><option>UYU</option><option>CLP</option><option>MXN</option><option>PEN</option><option>COP</option><option>EUR</option></select></div>
        </div>
        <div className="card grid gap-3 md:grid-cols-4">
          <h2 className="md:col-span-4">Jornada y liquidación</h2>
          <Num k="tolerancia_min" l="Tolerancia de retardo (min)" />
          <Num k="jornada_normal_min" l="Jornada normal (min)" ayuda="Base para extras sin turno" />
          <div><label>Franja nocturna desde</label><input name="nocturna_inicio" type="time" defaultValue={c.nocturna_inicio} className="input" /></div>
          <div><label>Franja nocturna hasta</label><input name="nocturna_fin" type="time" defaultValue={c.nocturna_fin} className="input" /></div>
          <div><label>Período de liquidación</label><select name="periodo_liquidacion" defaultValue={c.periodo_liquidacion} className="input"><option value="semanal">Semanal</option><option value="quincenal">Quincenal</option><option value="mensual">Mensual</option></select></div>
          <Num k="recargo_extra_pct" l="Recargo horas extra %" /><Num k="recargo_nocturno_pct" l="Adicional nocturno %" /><Num k="recargo_feriado_pct" l="Recargo feriado %" />
          <Num k="ventana_cobertura_min" l="Ventana de cobertura (min)" ayuda="Tiempo para cubrir una falta" />
        </div>
        <div className="card grid gap-3 md:grid-cols-4">
          <h2 className="md:col-span-4">Presupuestos por trabajo</h2>
          <p className="muted -mt-2 text-sm md:col-span-4">Valores que se cargan solos en Cotizador → Presupuesto por trabajo. El pie del PDF usa el nombre, la dirección, el teléfono y el email de arriba.</p>
          <div><label>Localidad</label><input name="presupuesto_localidad" defaultValue={c.presupuesto_localidad ?? ''} className="input" placeholder="Rosario" /></div>
          <div><label>Valor hora adicional</label><input name="presupuesto_valor_hora" type="number" step="any" defaultValue={c.presupuesto_valor_hora ?? ''} className="input" /></div>
          <div><label>Anticipo para reservar (%)</label><input name="presupuesto_anticipo_pct" type="number" step="any" defaultValue={c.presupuesto_anticipo_pct ?? 30} className="input" /></div>
          <div><label>Validez (días)</label><input name="presupuesto_validez_dias" type="number" defaultValue={c.presupuesto_validez_dias ?? 5} className="input" /></div>
          <div className="md:col-span-4"><label>Forma de pago</label><input name="presupuesto_forma_pago" defaultValue={c.presupuesto_forma_pago ?? 'Transferencia bancaria / efectivo / e-cheq'} className="input" /></div>
        </div>
        <div className="card grid gap-3 md:grid-cols-4">
          <h2 className="md:col-span-4">Reglas de fichaje, stock y reclamos</h2>
          <Chk k="exigir_geocerca" l="Exigir geocerca" />
          <Chk k="exigir_qr" l="Fichar con el QR del sitio (entrada/salida sin QR quedan para revisión)" />
          <div><label>Selfie</label>
            <select name="selfie_modo" defaultValue={modoSelfie(c)} className="input">
              <option value="entrada">Sólo al entrar</option><option value="todos">Al entrar y al salir</option><option value="nunca">Nunca</option>
            </select>
          </div>
          <Chk k="permitir_fuera_geocerca" l="Permitir fuera de geocerca (queda observado)" /><Chk k="stock_permite_negativo" l="Permitir stock negativo" />
          <Num k="precision_max_m" l="Precisión GPS máxima (m)" /><Num k="ventana_sin_senal_h" l="Ventana sin señal (h)" ayuda="Fichajes sin señal hasta este atraso quedan observados para revisar (defecto 72 h)" />
          <Num k="reclamos_limite_hora" l="Límite de reclamos QR / hora (defecto)" />
          <div><label>Tolerancia de pedidos (%)</label><input name="pedidos_tolerancia_pct" type="number" step="any" min={0} defaultValue={c.pedidos_tolerancia_pct ?? 20} className="input" />
            <p className="mt-1 text-xs text-zinc-500">Un pedido queda observado si con él el sitio recibe en el mes más que su promedio de los 3 meses anteriores más este %.</p></div>
          <div><label>Plazo máximo de reparto (días)</label><input name="pedidos_dias_reparto" type="number" min={1} max={60} defaultValue={c.pedidos_dias_reparto ?? 7} className="input" />
            <p className="mt-1 text-xs text-zinc-500">Desde que la oficina aprueba hasta que el sitio firma. Vencido, el pedido queda urgente de reparto y avisa.</p></div>
        </div>
      </FormAccion>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card"><h2 className="mb-3">Zonas</h2>
          <ul className="mb-3 flex flex-wrap gap-2">{(zonas ?? []).map((z) => <li key={z.id} className="rounded-lg border px-2 py-1 text-sm dark:border-zinc-700">{z.nombre}</li>)}</ul>
          <FormAccion accion={agregarZona} className="flex gap-2" boton="Agregar" resetear><input name="nombre" placeholder="Nueva zona" className="input" /></FormAccion>
        </div>
        <div className="card"><h2 className="mb-3">Feriados</h2>
          <ul className="mb-3 max-h-60 space-y-1 overflow-y-auto text-sm">{(feriados ?? []).map((f) => (
            <li key={f.id} className="flex items-center justify-between"><span>{fecha(f.fecha)} · {f.nombre}</span>
              <FormAccion accion={quitarFeriado} boton="×" botonClase="btn-secundario btn-chico" className=""><input type="hidden" name="id" value={f.id} /></FormAccion></li>
          ))}</ul>
          <FormAccion accion={agregarFeriado} className="flex gap-2" boton="Agregar" resetear><input name="fecha" type="date" required className="input" /><input name="nombre" placeholder="Nombre" className="input" /></FormAccion>
        </div>
      </div>
    </div>
  );
}
