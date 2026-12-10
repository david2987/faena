'use client';
import { Bot, SendHorizontal, Sparkles, User } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

interface Mensaje { rol: 'usuario' | 'asistente'; texto: string }

/** Negritas con **asteriscos**; el resto como texto (sin HTML del modelo). */
function Texto({ t }: { t: string }) {
  return <>{t.split(/(\*\*[^*\n]+\*\*)/g).map((p, i) => (p.startsWith('**') && p.endsWith('**') ? <strong key={i}>{p.slice(2, -2)}</strong> : p))}</>;
}

/** Chat con el asistente de ayuda (Claude). La conversación vive sólo en esta pantalla. */
export function AsistenteSoporte({ sugerencias, volverA }: { sugerencias: string[]; volverA?: string | null }) {
  const ruta = usePathname();
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [entrada, setEntrada] = useState('');
  const [enviando, setEnviando] = useState(false);
  const fin = useRef<HTMLDivElement>(null);
  useEffect(() => { fin.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [mensajes]);

  async function enviar(pregunta: string) {
    const q = pregunta.trim();
    if (!q || enviando) return;
    const historial: Mensaje[] = [...mensajes, { rol: 'usuario', texto: q.slice(0, 4000) }];
    setMensajes([...historial, { rol: 'asistente', texto: '' }]);
    setEntrada('');
    setEnviando(true);
    try {
      const r = await fetch('/api/soporte', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mensajes: historial.filter((m) => m.texto), ruta: volverA ?? ruta }),
      });
      if (!r.body) throw new Error(await r.text());
      const lector = r.body.getReader();
      const dec = new TextDecoder();
      let acumulado = '';
      for (;;) {
        const { done, value } = await lector.read();
        if (done) break;
        acumulado += dec.decode(value, { stream: true });
        setMensajes([...historial, { rol: 'asistente', texto: acumulado }]);
      }
      if (!acumulado) setMensajes([...historial, { rol: 'asistente', texto: 'No hubo respuesta. Probá de nuevo.' }]);
    } catch {
      setMensajes([...historial, { rol: 'asistente', texto: 'No se pudo conectar con el asistente. Revisá la conexión y probá de nuevo.' }]);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {mensajes.length === 0 ? (
        <div className="card text-center">
          <span className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-marca-50 text-marca-600 dark:bg-marca-400/10 dark:text-marca-300"><Sparkles className="size-6" /></span>
          <h2>¿En qué te ayudo?</h2>
          <p className="muted mx-auto mt-1 max-w-md text-sm">Preguntame cómo hacer algo en Jornix. Respondo con la documentación del sistema y según tu rol; no veo ni cambio los datos de tu empresa.</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {sugerencias.map((s) => <button key={s} type="button" className="btn-secundario btn-chico" onClick={() => enviar(s)}>{s}</button>)}
          </div>
        </div>
      ) : (
        <ul className="space-y-3">
          {mensajes.map((m, i) => (
            <li key={i} className={`flex gap-2.5 ${m.rol === 'usuario' ? 'flex-row-reverse' : ''}`}>
              <span className={`grid size-8 shrink-0 place-items-center rounded-full ${m.rol === 'usuario' ? 'bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300' : 'bg-marca-50 text-marca-600 dark:bg-marca-400/10 dark:text-marca-300'}`}>
                {m.rol === 'usuario' ? <User className="size-4" /> : <Bot className="size-4" />}
              </span>
              <div className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${m.rol === 'usuario' ? 'bg-marca-600 text-white' : 'card p-0 px-3.5 py-2.5'}`}>
                {m.texto ? <Texto t={m.texto} /> : <span className="inline-flex gap-1"><span className="size-1.5 animate-bounce rounded-full bg-current" /><span className="size-1.5 animate-bounce rounded-full bg-current [animation-delay:150ms]" /><span className="size-1.5 animate-bounce rounded-full bg-current [animation-delay:300ms]" /></span>}
              </div>
            </li>
          ))}
          <div ref={fin} />
        </ul>
      )}
      <form className="sticky bottom-0 flex items-end gap-2 bg-inherit pb-1" onSubmit={(e) => { e.preventDefault(); enviar(entrada); }}>
        <textarea value={entrada} onChange={(e) => setEntrada(e.target.value)} rows={2} maxLength={4000}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(entrada); } }}
          placeholder="Escribí tu pregunta…" className="input min-h-12 flex-1 resize-none" disabled={enviando} />
        <button type="submit" className="btn-primario h-12" disabled={enviando || !entrada.trim()} aria-label="Enviar">
          <SendHorizontal className="size-4" />
        </button>
      </form>
      <p className="muted text-center text-xs">Las respuestas las genera una IA y pueden tener errores. Ante una duda importante, consultá con la Dirección de tu empresa.</p>
    </div>
  );
}
