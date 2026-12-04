'use client';
import { Download } from 'lucide-react';

export interface ColumnaExcel {
  clave: string;
  titulo: string;
  ancho?: number;
}

/** Genera el .xlsx en el navegador (ExcelJS) a partir de filas ya cargadas. */
export function ExportarExcel({ nombre, columnas, filas }: { nombre: string; columnas: ColumnaExcel[]; filas: Record<string, unknown>[] }) {
  async function exportar() {
    const ExcelJS = (await import('exceljs')).default;
    const libro = new ExcelJS.Workbook();
    libro.creator = 'Jornix';
    const hoja = libro.addWorksheet(nombre.slice(0, 31));
    hoja.columns = columnas.map((c) => ({ header: c.titulo, key: c.clave, width: c.ancho ?? Math.max(12, c.titulo.length + 2) }));
    hoja.getRow(1).font = { bold: true };
    hoja.views = [{ state: 'frozen', ySplit: 1 }];
    filas.forEach((f) => hoja.addRow(f));
    const buf = await libro.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${nombre}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <button type="button" className="btn-secundario" onClick={exportar} disabled={filas.length === 0}>
      <Download className="size-4" /> Excel
    </button>
  );
}
