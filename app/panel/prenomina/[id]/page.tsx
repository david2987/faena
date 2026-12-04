import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FileSignature } from 'lucide-react';
import { ExportarExcel } from '@/components/ExportarExcel';
import { FormAccion } from '@/components/FormAccion';
import { Aviso, Encabezado, Estado } from '@/components/ui';
import { requirePermiso } from '@/lib/auth';
import { nombreEmpleado } from '@/lib/consultas';
import { formatearMinutos as fm } from '@/lib/domain/horas';
import { dinero, fecha, fechaHora } from '@/lib/formato';
import { createClient } from '@/lib/supabase/server';
import { ajustarItem, recalcularPrenomina, validarPrenomina } from '../actions';

export default async function DetallePrenomina({ params }: { params: Promise<{ id: string }> }) {
  const perfil = await requirePermiso('prenomina.ver', 'prenomina.generar');
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: pn }, { data: items }] = await Promise.all([
    supabase.from('prenominas').select('*, validador:perfiles!prenominas_validada_por_fkey(nombre)').eq('id', id).maybeSingle(),
    supabase.from('prenomina_items').select('*, empleados(legajo, nombre, apellido, cuil)').eq('prenomina_id', id),
  ]);
  if (!pn) notFound();
  const filas = (items ?? []).sort((a, b) => nombreEmpleado(a.empleados as never).localeCompare(nombreEmpleado(b.empleados as never)));
  const borrador = pn.estado === 'borrador';
  const m = perfil.empresa.moneda;
  const total = filas.reduce((a, i) => a + Number(i.total), 0);

  return (
    <div>
      <Encabezado titulo={pn.nombre} descripcion={`${fecha(pn.desde)} – ${fecha(pn.hasta)} · ${filas.length} personas · total ${dinero(total, m)}`}>
        <Estado valor={pn.estado} />
        {!borrador && perfil.permisos.has('recibos.gestionar') && (
          <Link href={`/panel/prenomina/${id}/recibos`} className="btn-primario"><FileSignature className="size-4" /> Recibos y firmas</Link>
        )}
        <ExportarExcel nombre={`prenomina_${pn.desde}_${pn.hasta}`} filas={filas.map((i) => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const e = i.empleados as any;
          return {
            legajo: e?.legajo, cuil: e?.cuil, persona: nombreEmpleado(e), modalidad: i.modalidad, jornadas: i.jornadas,
            trabajadas: fm(i.min_trabajados), normales: fm(i.min_normales), extra: fm(i.min_extra), nocturnas: fm(i.min_nocturnos), feriado: fm(i.min_feriado),
            retardo_min: i.min_retardo, faltas: i.faltas_injustificadas, basico: Number(i.basico), extras: Number(i.importe_extra),
            nocturno: Number(i.importe_nocturno), feriado_imp: Number(i.importe_feriado), desc_retardos: Number(i.descuento_retardos),
            desc_faltas: Number(i.descuento_faltas), bonos: Number(i.bonos), descuentos: Number(i.descuentos), total: Number(i.total),
          };
        })} columnas={[
          { clave: 'legajo', titulo: 'Legajo' }, { clave: 'cuil', titulo: 'CUIL', ancho: 16 }, { clave: 'persona', titulo: 'Persona', ancho: 28 },
          { clave: 'modalidad', titulo: 'Modalidad' }, { clave: 'jornadas', titulo: 'Jornadas' }, { clave: 'trabajadas', titulo: 'Hs trabajadas' },
          { clave: 'normales', titulo: 'Hs normales' }, { clave: 'extra', titulo: 'Hs extra' }, { clave: 'nocturnas', titulo: 'Hs nocturnas' },
          { clave: 'feriado', titulo: 'Hs feriado' }, { clave: 'retardo_min', titulo: 'Retardo (min)' }, { clave: 'faltas', titulo: 'Faltas injust.' },
          { clave: 'basico', titulo: 'Básico' }, { clave: 'extras', titulo: 'Extras' }, { clave: 'nocturno', titulo: 'Adic. nocturno' },
          { clave: 'feriado_imp', titulo: 'Feriado' }, { clave: 'desc_retardos', titulo: 'Desc. retardos' }, { clave: 'desc_faltas', titulo: 'Desc. faltas' },
          { clave: 'bonos', titulo: 'Bonos' }, { clave: 'descuentos', titulo: 'Descuentos' }, { clave: 'total', titulo: 'Total estimado' },
        ]} />
        {borrador && perfil.permisos.has('prenomina.generar') && (
          <FormAccion accion={recalcularPrenomina} boton="Recalcular" botonClase="btn-secundario" className=""><input type="hidden" name="id" value={id} /></FormAccion>
        )}
        {borrador && perfil.permisos.has('prenomina.validar') && (
          <FormAccion accion={validarPrenomina} boton="Validar y congelar" className="" confirmar="Una vez validada, la prenómina no admite cambios nunca más. ¿Continuar?"><input type="hidden" name="id" value={id} /></FormAccion>
        )}
      </Encabezado>
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
      {!borrador && <div className="mb-4"><Aviso tono="ok">Validada por {(pn.validador as any)?.nombre ?? '—'} el {fechaHora(pn.validada_en, perfil.empresa.zona_horaria)}. La base de datos rechaza cualquier cambio en este período.</Aviso></div>}
      <p className="muted mb-3 text-xs">Importes estimados de prenómina para el liquidador de sueldos; no incluyen retenciones ni aportes.</p>
      <div className="tabla-wrap"><table className="min-w-[1100px]">
        <thead><tr><th>Persona</th><th>Modal.</th><th>Hs trab.</th><th>Extra</th><th>Noct.</th><th>Feriado</th><th>Retardo</th><th>Faltas</th><th>Básico</th><th>Adicionales</th><th>Descuentos</th><th>Bonos / desc. manuales</th><th>Total</th></tr></thead>
        <tbody>{filas.map((i) => (
          <tr key={i.id}>
            {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
            <td>{nombreEmpleado(i.empleados as any)}<div className="muted text-xs">Leg. {(i.empleados as any)?.legajo}</div></td>
            <td className="capitalize">{i.modalidad}</td><td className="tabular-nums">{fm(i.min_trabajados)}</td><td className="tabular-nums">{fm(i.min_extra)}</td>
            <td className="tabular-nums">{fm(i.min_nocturnos)}</td><td className="tabular-nums">{fm(i.min_feriado)}</td><td>{i.min_retardo} min</td><td>{i.faltas_injustificadas}</td>
            <td className="tabular-nums">{dinero(i.basico, m)}</td>
            <td className="tabular-nums text-xs">Extra {dinero(i.importe_extra, m)}<br />Noct. {dinero(i.importe_nocturno, m)}<br />Fer. {dinero(i.importe_feriado, m)}</td>
            <td className="tabular-nums text-xs">Ret. {dinero(i.descuento_retardos, m)}<br />Faltas {dinero(i.descuento_faltas, m)}</td>
            <td>{borrador && perfil.permisos.has('prenomina.generar') ? (
              <FormAccion accion={ajustarItem} boton="Aplicar" botonClase="btn-secundario btn-chico" className="flex items-center gap-1">
                <input type="hidden" name="prenomina_id" value={id} /><input type="hidden" name="item_id" value={i.id} />
                <input name="bonos" type="number" step="0.01" defaultValue={Number(i.bonos)} className="input w-24" title="Bonos" />
                <input name="descuentos" type="number" step="0.01" defaultValue={Number(i.descuentos)} className="input w-24" title="Descuentos" />
              </FormAccion>
            ) : <span className="text-xs">+{dinero(i.bonos, m)} / −{dinero(i.descuentos, m)}</span>}</td>
            <td className="font-semibold tabular-nums">{dinero(i.total, m)}</td>
          </tr>
        ))}</tbody>
      </table></div>
    </div>
  );
}
