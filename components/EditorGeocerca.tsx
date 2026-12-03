'use client';
import { useState } from 'react';
import { variantesDireccion } from '@/lib/domain/direccion';
import { Mapa } from './Mapa';

/** Geocerca sobre el mapa: buscador de dirección, clic para centrar y radio ajustable. */
export function EditorGeocerca({ lat: lat0, lng: lng0, radio: radio0, direccion: dir0 }: { lat?: number; lng?: number; radio?: number; direccion?: string }) {
  const [lat, setLat] = useState(lat0 ?? -34.6037);
  const [lng, setLng] = useState(lng0 ?? -58.3816);
  const [radio, setRadio] = useState(radio0 ?? 100);
  const [direccion, setDireccion] = useState(dir0 ?? '');
  const [buscando, setBuscando] = useState(false);
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'ambar' | 'rojo'; texto: string } | null>(null);

  async function buscar() {
    const variantes = variantesDireccion(direccion);
    if (!variantes.length) return;
    setBuscando(true);
    setAviso(null);
    try {
      for (const [i, q] of variantes.entries()) {
        const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`, {
          headers: { 'Accept-Language': 'es' },
        });
        if (!r.ok) continue;
        const [hit] = (await r.json()) as { lat: string; lon: string; display_name: string; class?: string }[];
        if (!hit) continue;
        setLat(Number(hit.lat));
        setLng(Number(hit.lon));
        const aproximado = i > 0 || hit.class === 'highway';
        setAviso({
          tono: aproximado ? 'ambar' : 'ok',
          texto: aproximado
            ? `Ubicación aproximada: ${hit.display_name}. Hacé clic en el mapa sobre el lugar exacto.`
            : `Encontrado: ${hit.display_name}`,
        });
        return;
      }
      setAviso({ tono: 'rojo', texto: 'No encontré la dirección. Buscá sólo calle y ciudad, o hacé clic en el mapa sobre el lugar.' });
    } catch {
      setAviso({ tono: 'rojo', texto: 'No se pudo buscar (¿sin conexión?). Hacé clic en el mapa sobre el lugar.' });
    } finally {
      setBuscando(false);
    }
  }

  return (
    <div className="space-y-3">
      <div>
        <label>Dirección</label>
        <div className="flex gap-2">
          <input name="direccion" className="input" value={direccion} onChange={(e) => setDireccion(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); buscar(); } }} placeholder="Calle, número, ciudad" />
          <button type="button" className="btn-secundario mt-1" onClick={buscar} disabled={buscando}>{buscando ? '…' : 'Buscar'}</button>
        </div>
        {aviso && (
          <p className={`mt-1 text-sm ${aviso.tono === 'ok' ? 'text-marca-700 dark:text-marca-400' : aviso.tono === 'ambar' ? 'text-amber-700 dark:text-amber-400' : 'text-red-600 dark:text-red-400'}`}>
            {aviso.texto}
          </p>
        )}
      </div>
      <Mapa sitios={[{ id: 'x', nombre: 'Sitio', lat, lng, radio_m: radio }]} alto={320} onClick={(a, b) => { setLat(a); setLng(b); }} />
      <p className="muted">Hacé clic en el mapa para mover el centro de la geocerca.</p>
      <div className="grid grid-cols-3 gap-3">
        <div><label>Latitud</label><input name="lat" className="input" type="number" step="any" value={lat} onChange={(e) => setLat(Number(e.target.value))} /></div>
        <div><label>Longitud</label><input name="lng" className="input" type="number" step="any" value={lng} onChange={(e) => setLng(Number(e.target.value))} /></div>
        <div><label>Radio: {radio} m</label><input name="radio_m" type="range" min={20} max={5000} step={10} value={radio} onChange={(e) => setRadio(Number(e.target.value))} className="mt-3 w-full" /></div>
      </div>
    </div>
  );
}
