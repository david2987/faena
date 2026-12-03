'use client';
export function Imprimir({ etiqueta = 'Imprimir / PDF' }: { etiqueta?: string }) {
  return (
    <button type="button" className="btn-secundario no-print" onClick={() => window.print()}>
      ⎙ {etiqueta}
    </button>
  );
}
