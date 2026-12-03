'use client';
import { useEffect, useRef, useState } from 'react';

/** Firma en pantalla. Entrega un PNG (data URL) en el input oculto `name`. */
export function Firma({ name = 'firma', alto = 160 }: { name?: string; alto?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [valor, setValor] = useState('');
  const dibujando = useRef(false);

  useEffect(() => {
    const c = canvas.current!;
    const ratio = window.devicePixelRatio || 1;
    c.width = c.offsetWidth * ratio;
    c.height = alto * ratio;
    const ctx = c.getContext('2d')!;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#111';
  }, [alto]);

  const pos = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };

  return (
    <div>
      <canvas
        ref={canvas}
        style={{ height: alto, touchAction: 'none' }}
        className="w-full rounded-lg border border-zinc-300 bg-white"
        onPointerDown={(e) => {
          dibujando.current = true;
          const ctx = canvas.current!.getContext('2d')!;
          ctx.beginPath();
          ctx.moveTo(...pos(e));
        }}
        onPointerMove={(e) => {
          if (!dibujando.current) return;
          const ctx = canvas.current!.getContext('2d')!;
          ctx.lineTo(...pos(e));
          ctx.stroke();
        }}
        onPointerUp={() => {
          dibujando.current = false;
          setValor(canvas.current!.toDataURL('image/png'));
        }}
      />
      <input type="hidden" name={name} value={valor} />
      <button
        type="button"
        className="btn-secundario btn-chico mt-1"
        onClick={() => {
          const c = canvas.current!;
          c.getContext('2d')!.clearRect(0, 0, c.width, c.height);
          setValor('');
        }}
      >
        Borrar firma
      </button>
    </div>
  );
}
