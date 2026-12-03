'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { comprimir } from '@/components/Camara';
import { avanceChecklist } from '@/lib/domain/checklist';
import { enviarOEncolar, nuevoIdLocal } from '@/lib/offline';

interface Tarea { id: string; area: string; descripcion: string; requiere_foto: boolean; orden: number }

async function comprimirArchivo(f: File): Promise<Blob> {
  const img = await createImageBitmap(f);
  return comprimir(img, img.width, img.height, 1024);
}

export function EjecutarChecklist({ plantillaId, sitioId, nombre, tareas, empresaId }: { plantillaId: string; sitioId: string; nombre: string; tareas: Tarea[]; empresaId: string }) {
  const router = useRouter();
  const [resp, setResp] = useState<Record<string, { hecho: boolean; foto?: Blob | null; url?: string }>>({});
  const [estado, setEstado] = useState<'editando' | 'enviando' | 'ok' | 'encolado' | 'error'>('editando');
  const [error, setError] = useState('');
  const av = avanceChecklist(tareas, Object.fromEntries(Object.entries(resp).map(([k, v]) => [k, { hecho: v.hecho, foto: v.foto ? 'x' : null }])));
  const areas = [...new Set(tareas.map((t) => t.area))];

  async function enviar() {
    setEstado('enviando');
    const archivos: Record<string, Blob> = {};
    for (const [k, v] of Object.entries(resp)) if (v.foto) archivos[k] = v.foto;
    try {
      const r = await enviarOEncolar({
        id: nuevoIdLocal(), tipo: 'checklist', creada: new Date().toISOString(), intentos: 0, archivos,
        payload: { plantilla_id: plantillaId, sitio_id: sitioId, respuestas: tareas.map((t) => ({ tarea_id: t.id, hecho: !!resp[t.id]?.hecho })) },
      }, empresaId);
      if (r.encolado) window.dispatchEvent(new Event('jornix:cola'));
      setEstado(r.encolado ? 'encolado' : 'ok');
      router.refresh();
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
      setEstado('error');
    }
  }

  if (estado === 'ok') return <div className="card text-center text-marca-700">✓ {nombre} completado</div>;
  if (estado === 'encolado') return <div className="card text-center text-amber-700">📶 {nombre}: guardado sin señal, se envía al volver la conexión</div>;

  return (
    <div className="card space-y-3">
      <div className="flex items-center justify-between"><h2>{nombre}</h2><span className="text-sm tabular-nums">{av.hechas}/{av.total}</span></div>
      <div className="h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"><div className="h-full bg-marca-500 transition-all" style={{ width: `${(100 * av.hechas) / Math.max(1, av.total)}%` }} /></div>
      {areas.map((a) => (
        <div key={a}>
          <div className="mb-1 text-xs font-semibold uppercase text-zinc-500">{a}</div>
          <ul className="space-y-2">
            {tareas.filter((t) => t.area === a).map((t) => {
              const r = resp[t.id];
              return (
                <li key={t.id} className="flex items-center gap-3 rounded-lg border border-zinc-200 p-2 dark:border-zinc-800">
                  <input type="checkbox" className="h-6 w-6 accent-marca-600" checked={!!r?.hecho} onChange={(e) => setResp({ ...resp, [t.id]: { ...r, hecho: e.target.checked } })} />
                  <span className="flex-1 text-sm">{t.descripcion}</span>
                  {t.requiere_foto && (
                    <label className={`cursor-pointer rounded-lg px-2 py-1 text-xs ${r?.foto ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                      {r?.url ? <img src={r.url} alt="" className="h-8 w-8 rounded object-cover" /> : '📷 Foto'}
                      <input type="file" accept="image/*" capture="environment" className="hidden" onChange={async (e) => {
                        const f = e.target.files?.[0]; if (!f) return;
                        const b = await comprimirArchivo(f);
                        setResp((x) => ({ ...x, [t.id]: { ...x[t.id], hecho: true, foto: b, url: URL.createObjectURL(b) } }));
                      }} />
                    </label>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {estado === 'error' && <p className="text-sm text-red-600">{error}</p>}
      <button className="btn-primario w-full py-3" disabled={!av.completo || estado === 'enviando'} onClick={enviar}>
        {av.completo ? (estado === 'enviando' ? 'Enviando…' : 'Cerrar checklist') : `Faltan ${av.pendientes.length} tareas o fotos`}
      </button>
    </div>
  );
}
