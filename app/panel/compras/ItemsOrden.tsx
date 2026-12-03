'use client';
import { useState } from 'react';

export function ItemsOrden({ materiales }: { materiales: { id: string; nombre: string; costo_unitario: number }[] }) {
  const [filas, setFilas] = useState([0]);
  return (
    <div className="space-y-2">
      {filas.map((k) => (
        <div key={k} className="grid grid-cols-6 gap-2">
          <select name="material_id" className="input col-span-3" onChange={(e) => {
            const m = materiales.find((x) => x.id === e.target.value);
            const costo = e.target.closest('div')!.querySelector<HTMLInputElement>('input[name=costo]');
            if (m && costo && !costo.value) costo.value = String(m.costo_unitario);
          }}>
            <option value="">Material…</option>{materiales.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
          </select>
          <input name="cantidad" type="number" step="any" placeholder="Cantidad" className="input" />
          <input name="costo" type="number" step="0.01" placeholder="Costo unit." className="input col-span-2" />
        </div>
      ))}
      <button type="button" className="btn-secundario btn-chico" onClick={() => setFilas((f) => [...f, f.length])}>+ Ítem</button>
    </div>
  );
}
