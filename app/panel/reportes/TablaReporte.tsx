import { formatearMinutos } from '@/lib/domain/horas';
import { dinero, fecha, numero } from '@/lib/formato';
import type { Col, Fila } from '@/lib/reportes';

export function formatearCelda(v: Fila[string], col: Col, moneda: string): string {
  if (v == null || v === '') return '—';
  if (typeof v === 'string' && col.tipo !== 'fecha') return v;
  const n = Number(v);
  switch (col.tipo) {
    case 'entero': return numero(n);
    case 'decimal': return numero(n, 2);
    case 'dinero': return dinero(n, moneda);
    case 'pct': return `${numero(n, 1)}%`;
    case 'minutos': return formatearMinutos(n);
    case 'horas': return `${numero(n, 1)} h`;
    case 'fecha': return fecha(String(v));
    default: return String(v);
  }
}

const NUMERICAS = new Set(['entero', 'decimal', 'dinero', 'pct', 'minutos', 'horas']);

/** Tabla de reporte: formatea por tipo y dibuja una barra proporcional en la columna marcada. */
export function TablaReporte({ columnas, filas, moneda }: { columnas: Col[]; filas: Fila[]; moneda: string }) {
  const maximos = new Map(columnas.filter((c) => c.barra).map((c) => [c.clave, Math.max(0, ...filas.map((f) => Number(f[c.clave] ?? 0)))]));
  return (
    <div className="tabla-wrap">
      <table>
        <thead>
          <tr>
            <th className="w-10 text-right">#</th>
            {columnas.map((c) => <th key={c.clave} className={NUMERICAS.has(c.tipo ?? '') ? 'text-right' : ''}>{c.titulo}</th>)}
          </tr>
        </thead>
        <tbody>
          {filas.map((f, i) => (
            <tr key={i}>
              <td className="text-right text-xs tabular-nums text-zinc-400">{i + 1}</td>
              {columnas.map((c) => {
                const num = NUMERICAS.has(c.tipo ?? '');
                const max = maximos.get(c.clave);
                const ancho = max ? Math.max(2, Math.round((100 * Number(f[c.clave] ?? 0)) / (c.tipo === 'pct' ? Math.max(100, max) : max))) : 0;
                return (
                  <td key={c.clave} className={num ? 'text-right tabular-nums whitespace-nowrap' : c === columnas[0] ? 'font-medium' : ''}>
                    {max != null ? (
                      <div className="flex items-center justify-end gap-2.5">
                        <span className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-zinc-100 sm:block dark:bg-white/10 print:block">
                          <span className="block h-full rounded-full bg-marca-500" style={{ width: `${f[c.clave] == null ? 0 : ancho}%` }} />
                        </span>
                        <span className="min-w-14">{formatearCelda(f[c.clave], c, moneda)}</span>
                      </div>
                    ) : formatearCelda(f[c.clave], c, moneda)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Filas para Excel: números crudos (los minutos pasan a horas decimales). */
export function filasExcel(columnas: Col[], filas: Fila[]) {
  const cols = columnas.map((c) => ({
    clave: c.clave,
    titulo: c.tipo === 'minutos' ? `${c.titulo} (h)` : c.tipo === 'pct' ? `${c.titulo} (%)` : c.tipo === 'horas' ? `${c.titulo} (h)` : c.titulo,
    ancho: c.ancho,
  }));
  const datos = filas.map((f) => Object.fromEntries(columnas.map((c) => {
    const v = f[c.clave];
    return [c.clave, c.tipo === 'minutos' && v != null ? Math.round((Number(v) / 60) * 100) / 100 : v];
  })));
  return { cols, datos };
}
