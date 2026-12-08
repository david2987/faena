import { FormAccion } from '@/components/FormAccion';
import { Encabezado } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { modoSelfie } from '@/lib/domain/fichaje';
import { fecha } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';
import { agregarFeriado, agregarZona, guardarConfiguracion, quitarFeriado } from './actions';

export const metadata = { title: 'Configuración' };

export default async function Configuracion() {
  const perfil = await requirePermiso('configuracion.gestionar');
  const supabase = await createClient();
  const [{ data: e }, { data: zonas }, { data: feriados }] = await Promise.all([
    supabase.from('empresas').select('*').eq('id', perfil.empresa_id).single(),
    supabase.from('zonas').select('*').order('nombre'),
    supabase.from('feriados').select('*').gte('fecha', new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10)).order('fecha'),
  ]);
  const c = perfil.empresa.config;
  const Num = ({ k, l, ayuda }: { k: keyof typeof c; l: string; ayuda?: string }) => (
    <div><label>{l}</label><input name={k} type="number" step="any" defaultValue={c[k] as number} className="input" />{ayuda && <p className="mt-1 text-xs text-zinc-500">{ayuda}</p>}</div>
  );
  const Chk = ({ k, l }: { k: keyof typeof c; l: string }) => <label className="flex items-center gap-2 font-normal"><input type="checkbox" name={k} defaultChecked={!!c[k]} />{l}</label>;
  return (
    <div className="space-y-6">
      <Encabezado titulo="Configuración de la empresa" />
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
