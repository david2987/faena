'use client';
import { useState } from 'react';
import { Mapa } from './Mapa';

/** Geocerca sobre el mapa: buscador de dirección, clic para centrar y radio ajustable. */
export function EditorGeocerca({ lat: lat0, lng: lng0, radio: radio0, direccion: dir0 }: { lat?: number; lng?: number; radio?: number; direccion?: string }) {
  const [lat, setLat] = useState(lat0 ?? -34.6037);
  const [lng, setLng] = useState(lng0 ?? -58.3816);
  const [radio, setRadio] = useState(radio0 ?? 100);
  const [direccion, setDireccion] = useState(dir0 ?? '');
  const [buscando, setBuscando] = useState(false);

  async function buscar() {
    if (!direccion.trim()) return;
    setBuscando(true);
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(direccion)}`, {
        headers: { 'Accept-Language': 'es' },
      });
      const [hit] = await r.json();
      if (hit) {
        setLat(Number(hit.lat));
        setLng(Number(hit.lon));
      } else alert('No se encontró la dirección');
    } finally {
      setBuscando(false);
    }
  }

  return (
    <div className="space-y-3">
      <div>
        <label>Dirección</label>
        <div className="flex gap-2">
          <input name="direccion" className="input" value={direccion} onChange={(e) => setDireccion(e.target.value)} placeholder="Calle, número, ciudad" />
          <button type="button" className="btn-secundario mt-1" onClick={buscar} disabled={buscando}>{buscando ? '…' : 'Buscar'}</button>
        </div>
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
