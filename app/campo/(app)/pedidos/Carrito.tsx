'use client';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { enviarOEncolar, nuevoIdLocal } from '@/lib/offline';

interface Material { id: string; codigo: string; nombre: string; unidad: string; categoria: string | null }

export function Carrito({ materiales, sitios, sitioDefecto, empresaId }: { materiales: Material[]; sitios: { id: string; nombre: string }[]; sitioDefecto?: string; empresaId: string }) {
  const router = useRouter();
  const [buscar, setBuscar] = useState('');
  const [carrito, setCarrito] = useState<Record<string, number>>({});
  const [sitio, setSitio] = useState(sitioDefecto ?? sitios[0]?.id ?? '');
  const [prioridad, setPrioridad] = useState('normal');
  const [fecha, setFecha] = useState('');
  const [obs, setObs] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const filtrados = useMemo(() => {
    const q = buscar.toLowerCase();
    return materiales.filter((m) => !q || m.nombre.toLowerCase().includes(q) || m.codigo.toLowerCase().includes(q) || (m.categoria ?? '').toLowerCase().includes(q)).slice(0, 40);
  }, [buscar, materiales]);
  const items = Object.entries(carrito).filter(([, c]) => c > 0);
  const nombre = (id: string) => materiales.find((m) => m.id === id);

  async function enviar() {
    if (!sitio || !items.length) return;
    setEnviando(true);
    try {
      const r = await enviarOEncolar({
        id: nuevoIdLocal(), tipo: 'pedido', creada: new Date().toISOString(), intentos: 0, archivos: {},
        payload: { sitio_id: sitio, prioridad, fecha, observaciones: obs, items: items.map(([material_id, cantidad]) => ({ material_id, cantidad })) },
      }, empresaId);
      if (r.encolado) window.dispatchEvent(new Event('jornix:cola'));
      setMsg(r.encolado ? 'Sin señal: el pedido se envía al volver la conexión.' : 'Pedido enviado. Te avisamos cuando lo aprueben.');
      setCarrito({}); setObs('');
      router.refresh();
    } catch (e) {
      setMsg(String((e as Error)?.message ?? e));
    }
    setEnviando(false);
  }

  return (
    <div className="space-y-3">
      <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar material…" className="input py-3" />
      <ul className="card max-h-72 divide-y divide-zinc-100 overflow-y-auto p-0 dark:divide-zinc-800">
        {filtrados.map((m) => (
          <li key={m.id} className="flex items-center justify-between gap-2 p-2 text-sm">
            <span>{m.nombre} <span className="muted text-xs">{m.unidad}</span></span>
            <span className="flex items-center gap-1">
              <button className="btn-secundario btn-chico w-8" onClick={() => setCarrito((c) => ({ ...c, [m.id]: Math.max(0, (c[m.id] ?? 0) - 1) }))}>−</button>
              <input type="number" min={0} step="any" value={carrito[m.id] ?? 0} onChange={(e) => setCarrito((c) => ({ ...c, [m.id]: Number(e.target.value) }))} className="w-14 rounded border border-zinc-300 px-1 py-1 text-center dark:border-zinc-700 dark:bg-zinc-900" />
              <button className="btn-secundario btn-chico w-8" onClick={() => setCarrito((c) => ({ ...c, [m.id]: (c[m.id] ?? 0) + 1 }))}>+</button>
            </span>
          </li>
        ))}
      </ul>
      {items.length > 0 && (
        <div className="card space-y-3">
          <h2>Carrito ({items.length})</h2>
          <ul className="text-sm">{items.map(([id, c]) => <li key={id}>{c} × {nombre(id)?.nombre}</li>)}</ul>
          <div><label>Sitio</label><select value={sitio} onChange={(e) => setSitio(e.target.value)} className="input">{sitios.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></div>
          <div className="grid grid-cols-2 gap-2">
            <div><label>Prioridad</label><select value={prioridad} onChange={(e) => setPrioridad(e.target.value)} className="input"><option value="baja">Baja</option><option value="normal">Normal</option><option value="alta">Alta</option><option value="urgente">Urgente</option></select></div>
            <div><label>Para el</label><input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className="input" /></div>
          </div>
          <textarea value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Observaciones" className="input" rows={2} />
          <button className="btn-primario w-full py-3" onClick={enviar} disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar pedido'}</button>
        </div>
      )}
      {msg && <p className="text-center text-sm text-marca-700">{msg}</p>}
    </div>
  );
}
