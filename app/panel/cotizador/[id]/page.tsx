import { LogoEmpresa } from '@/components/Logo';
import { notFound } from 'next/navigation';
import { FormAccion } from '@/components/FormAccion';
import { Imprimir } from '@/components/Imprimir';
import { Estado } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import type { DatosServicio, ResultadoCotizacion } from '@/lib/domain/cotizador';
import { dinero, fecha } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';
import { cambiarEstadoCotizacion } from '../actions';

export default async function Propuesta({ params }: { params: Promise<{ id: string }> }) {
  const perfil = await requirePermiso('cotizador.usar');
  const { id } = await params;
  const supabase = await createClient();
  const { data: c } = await supabase.from('cotizaciones').select('*, cotizador_parametros(version)').eq('id', id).maybeSingle();
  if (!c) notFound();
  const d = c.datos as DatosServicio;
  const r = c.resultado as ResultadoCotizacion;
  const m = perfil.empresa.moneda;
  const vence = new Date(Date.parse(c.created_at) + c.validez_dias * 86400000);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="no-print flex flex-wrap justify-end gap-2">
        {(['borrador', 'enviada', 'aceptada', 'rechazada'] as const).filter((e) => e !== c.estado).map((e) => (
          <FormAccion key={e} accion={cambiarEstadoCotizacion} boton={`Marcar ${e}`} botonClase="btn-secundario" className=""><input type="hidden" name="id" value={id} /><input type="hidden" name="estado" value={e} /></FormAccion>
        ))}
        <Imprimir etiqueta="Propuesta PDF" />
      </div>
      <div className="card space-y-6 p-8">
        <div className="flex justify-between border-b pb-4">
          <div><LogoEmpresa path={perfil.empresa.logo_path} nombre={perfil.empresa.nombre} className="mb-2 h-12 max-w-48" /><div className="text-xl font-bold">{perfil.empresa.nombre}</div><div className="muted">Propuesta comercial</div></div>
          <div className="text-right"><div className="text-lg font-semibold">N° {c.numero}</div><div className="muted">{fecha(c.created_at, perfil.empresa.zona_horaria)}</div><span className="no-print"><Estado valor={c.estado} /></span></div>
        </div>
        <div><div className="muted text-sm">Para</div><div className="text-lg font-medium">{c.destinatario}</div></div>
        {c.descripcion && <p>{c.descripcion}</p>}
        <div className="text-sm">Servicio: {d.personas} personas · {d.horasDia} h por día · {d.diasSemana} días hábiles{d.diasFinde ? ` + ${d.diasFinde} de fin de semana` : ''} por semana{d.pctNocturno ? ` · ${d.pctNocturno}% nocturno` : ''} · {Math.round(r.horasMes)} h/mes.</div>
        <table><tbody>
          {[['Salarios y adicionales', r.desglose.salariosYAdicionales], ['Aguinaldo, cargas sociales y ART', r.desglose.aguinaldoCargasArt], ['Uniformes y transporte', r.desglose.uniformesYTransporte],
            ['Materiales y equipos', r.desglose.materialesYEquipos], ['Supervisión y estructura', r.desglose.supervisionYEstructura], ['Margen', r.desglose.margen]].map(([l, v]) => (
            <tr key={l as string}><td>{l}</td><td className="text-right tabular-nums">{dinero(v as number, m)}</td></tr>
          ))}
          <tr><td className="font-medium">Precio mensual neto</td><td className="text-right font-medium tabular-nums">{dinero(r.precioNeto, m)}</td></tr>
          <tr><td>IVA</td><td className="text-right tabular-nums">{dinero(r.desglose.iva, m)}</td></tr>
          <tr><td className="text-lg font-semibold">Total mensual con IVA</td><td className="text-right text-lg font-semibold tabular-nums">{dinero(r.totalConIva, m)}</td></tr>
        </tbody></table>
        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
        <div className="muted text-xs">Valor hora: {dinero(r.precioHoraNeto, m)} + IVA. Propuesta válida hasta el {fecha(vence, perfil.empresa.zona_horaria)}. Parámetros de costo v{(c.cotizador_parametros as any)?.version}.</div>
      </div>
    </div>
  );
}
