'use client';
import { Camera, Check, WifiOff } from 'lucide-react';
import { Aviso } from '@/components/ui';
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

  if (estado === 'ok') return <div className="card flex items-center gap-3"><span className="grid size-9 place-items-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300"><Check className="size-5" /></span><span className="text-sm"><span className="block font-medium">{nombre}</span><span className="text-zinc-500">Completado</span></span></div>;
  if (estado === 'encolado') return <div className="card flex items-center gap-3"><span className="grid size-9 place-items-center rounded-full bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300"><WifiOff className="size-5" /></span><span className="text-sm"><span className="block font-medium">{nombre}</span><span className="text-zinc-500">Guardado sin señal, se envía al volver la conexión</span></span></div>;

  return (
    <div className="card space-y-3">
      <div className="flex items-center justify-between"><h2 className="text-base">{nombre}</h2><span className="badge bg-zinc-100 text-zinc-700 ring-zinc-200 tabular-nums dark:bg-white/5 dark:text-zinc-300 dark:ring-white/10">{av.hechas}/{av.total}</span></div>
      <div className="h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800"><div className="h-full rounded-full bg-gradient-to-r from-marca-400 to-marca-600 transition-all" style={{ width: `${(100 * av.hechas) / Math.max(1, av.total)}%` }} /></div>
      {areas.map((a) => (
        <div key={a}>
          <div className="eyebrow mb-2">{a}</div>
          <ul className="space-y-2">
            {tareas.filter((t) => t.area === a).map((t) => {
              const r = resp[t.id];
              return (
                <li key={t.id} className={`flex items-center gap-3 rounded-xl p-3 ring-1 ring-inset transition ${r?.hecho ? 'bg-marca-50/60 ring-marca-200 dark:bg-marca-400/5 dark:ring-marca-400/20' : 'ring-zinc-200 dark:ring-white/10'}`}>
                  <input type="checkbox" className="size-6 shrink-0 accent-marca-600" checked={!!r?.hecho} onChange={(e) => setResp({ ...resp, [t.id]: { ...r, hecho: e.target.checked } })} />
                  <span className="flex-1 text-sm">{t.descripcion}</span>
                  {t.requiere_foto && (
                    <label className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium ${r?.foto ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300' : 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300'}`}>
                      {r?.url ? <img src={r.url} alt="" className="h-8 w-8 rounded object-cover" /> : <><Camera className="size-4" />Foto</>}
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
      {estado === 'error' && <Aviso tono="error">{error}</Aviso>}
      <button className="btn-primario w-full py-3" disabled={!av.completo || estado === 'enviando'} onClick={enviar}>
        {av.completo ? (estado === 'enviando' ? 'Enviando…' : 'Cerrar checklist') : `Faltan ${av.pendientes.length} tareas o fotos`}
      </button>
    </div>
  );
}
