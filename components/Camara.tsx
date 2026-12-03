'use client';
import { useEffect, useRef, useState } from 'react';

/** Redimensiona a `max` px (lado mayor) y devuelve JPEG. */
export async function comprimir(origen: CanvasImageSource & { width?: number; height?: number }, w: number, h: number, max = 640): Promise<Blob> {
  const escala = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * escala);
  c.height = Math.round(h * escala);
  c.getContext('2d')!.drawImage(origen, 0, 0, c.width, c.height);
  return new Promise((ok) => c.toBlob((b) => ok(b!), 'image/jpeg', 0.75));
}

/**
 * Cámara en vivo (no permite elegir de la galería). Por defecto, frontal para la selfie.
 */
export function Camara({ onCaptura, frontal = true }: { onCaptura: (b: Blob) => void; frontal?: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [lista, setLista] = useState(false);

  useEffect(() => {
    let stream: MediaStream | null = null;
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: frontal ? 'user' : 'environment', width: { ideal: 1280 } }, audio: false })
      .then((s) => {
        stream = s;
        if (video.current) {
          video.current.srcObject = s;
          video.current.play().then(() => setLista(true)).catch(() => setLista(true));
        }
      })
      .catch(() => setError('No se pudo abrir la cámara. Revisá los permisos del navegador.'));
    if (!navigator.mediaDevices) setError('Este dispositivo no permite usar la cámara desde el navegador.');
    return () => stream?.getTracks().forEach((t) => t.stop());
  }, [frontal]);

  async function capturar() {
    const v = video.current!;
    onCaptura(await comprimir(v, v.videoWidth, v.videoHeight, 640));
  }

  if (error) return <p className="text-sm text-red-600">{error}</p>;
  return (
    <div className="space-y-2">
      <video ref={video} playsInline muted className={`aspect-[3/4] w-full rounded-xl bg-black object-cover ${frontal ? '-scale-x-100' : ''}`} />
      <button type="button" className="btn-primario w-full py-3" onClick={capturar} disabled={!lista}>
        📷 Tomar foto
      </button>
    </div>
  );
}
