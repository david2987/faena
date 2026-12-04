'use client';
import { Printer } from 'lucide-react';
export function Imprimir({ etiqueta = 'Imprimir / PDF' }: { etiqueta?: string }) {
  return (
    <button type="button" className="btn-secundario no-print" onClick={() => window.print()}>
      <Printer className="size-4" /> {etiqueta}
    </button>
  );
}
