'use client';
import { useMemo, useState } from 'react';
import { cotizar, type DatosServicio, type ParametrosCosto } from '@/lib/domain/cotizador';

const fmt = (n: number) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(n);

const CAMPOS: [keyof DatosServicio, string, number][] = [
  ['personas', 'Personas', 1], ['horasDia', 'Horas por día', 0.5], ['diasSemana', 'Días por semana (lun–vie)', 1], ['diasFinde', 'Días de fin de semana', 1],
  ['pctNocturno', '% horas nocturnas', 5], ['materialesMes', 'Materiales / mes', 1000], ['equiposMes', 'Equipos / mes', 1000], ['otrosMes', 'Otros / mes', 1000],
];

/** El precio se ve mientras se cargan los datos (misma función que el servidor). */
export function Simulador({ parametros }: { parametros: ParametrosCosto }) {
  const [d, setD] = useState<DatosServicio>({ personas: 3, horasDia: 8, diasSemana: 5, diasFinde: 0, pctNocturno: 0, materialesMes: 0, equiposMes: 0, otrosMes: 0 });
  const r = useMemo(() => cotizar(d, parametros), [d, parametros]);
  const filas: [string, number][] = [
    ['Salarios y adicionales', r.desglose.salariosYAdicionales], ['Aguinaldo, cargas y ART', r.desglose.aguinaldoCargasArt],
    ['Uniformes y transporte', r.desglose.uniformesYTransporte], ['Materiales y equipos', r.desglose.materialesYEquipos],
    ['Supervisión y estructura', r.desglose.supervisionYEstructura], ['Margen', r.desglose.margen], ['IVA', r.desglose.iva],
  ];
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="grid grid-cols-2 gap-3">
        {CAMPOS.map(([k, l, step]) => (
          <div key={k}><label>{l}</label>
            <input name={k} type="number" step={step} min={0} value={d[k]} onChange={(e) => setD({ ...d, [k]: Number(e.target.value) })} className="input" /></div>
        ))}
      </div>
      <div className="rounded-xl bg-zinc-900 p-5 text-white dark:bg-zinc-800">
        <div className="text-xs uppercase tracking-wider text-zinc-400">Precio mensual con IVA</div>
        <div className="mt-1 text-4xl font-semibold tabular-nums">{fmt(r.totalConIva)}</div>
        <div className="mt-1 text-sm text-zinc-400">{d.personas} personas · {d.horasDia} h · {Math.round(r.horasMes)} h/mes · {fmt(r.precioHoraNeto)}/h + IVA</div>
        <table className="mt-4 text-sm"><tbody>
          {filas.map(([l, v]) => <tr key={l}><td className="border-zinc-700 px-0 py-1 text-zinc-300">{l}</td><td className="border-zinc-700 px-0 py-1 text-right tabular-nums">{fmt(v)}</td></tr>)}
        </tbody></table>
      </div>
    </div>
  );
}
