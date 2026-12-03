'use client';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
import type { Map as MLMap, Marker } from 'maplibre-gl';

export interface SitioMapa {
  id: string;
  nombre: string;
  lat: number;
  lng: number;
  radio_m: number;
  poligono?: [number, number][] | null;
}
export interface PuntoMapa {
  id: string;
  lat: number;
  lng: number;
  color: string;
  titulo: string;
  detalle?: string;
}

const ESTILO = 'https://tiles.openfreemap.org/styles/liberty';

function circulo(lat: number, lng: number, radio: number, pasos = 64): [number, number][] {
  const coords: [number, number][] = [];
  const dLat = radio / 111320;
  const dLng = radio / (111320 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= pasos; i++) {
    const a = (i / pasos) * 2 * Math.PI;
    coords.push([lng + dLng * Math.cos(a), lat + dLat * Math.sin(a)]);
  }
  return coords;
}

function geocercas(sitios: SitioMapa[]) {
  return {
    type: 'FeatureCollection' as const,
    features: sitios.map((s) => ({
      type: 'Feature' as const,
      properties: { nombre: s.nombre },
      geometry: {
        type: 'Polygon' as const,
        coordinates: [
          s.poligono && s.poligono.length >= 3
            ? [...s.poligono.map(([la, ln]) => [ln, la] as [number, number]), [s.poligono[0][1], s.poligono[0][0]] as [number, number]]
            : circulo(s.lat, s.lng, s.radio_m),
        ],
      },
    })),
  };
}

/** Mapa MapLibre + OpenFreeMap con geocercas y personas en colores. */
export function Mapa({
  sitios, puntos = [], alto = 520, onClick, centro,
}: {
  sitios: SitioMapa[]; puntos?: PuntoMapa[]; alto?: number;
  onClick?: (lat: number, lng: number) => void; centro?: [number, number];
}) {
  const div = useRef<HTMLDivElement>(null);
  const mapa = useRef<MLMap | null>(null);
  const marcadores = useRef<Marker[]>([]);
  const [listo, setListo] = useState(false);
  const onClickRef = useRef(onClick);
  onClickRef.current = onClick;

  useEffect(() => {
    let cancel = false;
    import('maplibre-gl').then((ml) => {
      if (cancel || !div.current) return;
      const inicial = centro ?? (sitios[0] ? [sitios[0].lat, sitios[0].lng] : [-34.6037, -58.3816]);
      const m = new ml.Map({ container: div.current, style: ESTILO, center: [inicial[1], inicial[0]], zoom: 12 });
      m.addControl(new ml.NavigationControl({ showCompass: false }));
      m.on('load', () => {
        m.addSource('geocercas', { type: 'geojson', data: geocercas([]) });
        m.addLayer({ id: 'geocercas-fill', type: 'fill', source: 'geocercas', paint: { 'fill-color': '#1f9d6b', 'fill-opacity': 0.15 } });
        m.addLayer({ id: 'geocercas-line', type: 'line', source: 'geocercas', paint: { 'line-color': '#168056', 'line-width': 2 } });
        setListo(true);
      });
      m.on('click', (e) => onClickRef.current?.(e.lngLat.lat, e.lngLat.lng));
      mapa.current = m;
    });
    return () => {
      cancel = true;
      mapa.current?.remove();
      mapa.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    (m.getSource('geocercas') as unknown as { setData: (d: unknown) => void }).setData(geocercas(sitios));
    import('maplibre-gl').then((ml) => {
      marcadores.current.forEach((mk) => mk.remove());
      marcadores.current = [];
      for (const s of sitios) {
        const el = document.createElement('div');
        el.className = 'rounded bg-white/90 px-1.5 py-0.5 text-[11px] font-medium text-zinc-800 shadow';
        el.textContent = s.nombre;
        marcadores.current.push(new ml.Marker({ element: el, anchor: 'bottom', offset: [0, -6] }).setLngLat([s.lng, s.lat]).addTo(m));
      }
      for (const p of puntos) {
        const mk = new ml.Marker({ color: p.color })
          .setLngLat([p.lng, p.lat])
          .setPopup(new ml.Popup({ offset: 24 }).setHTML(`<strong>${escapar(p.titulo)}</strong>${p.detalle ? `<br/>${escapar(p.detalle)}` : ''}`))
          .addTo(m);
        marcadores.current.push(mk);
      }
      const todos = [...sitios.map((s) => [s.lng, s.lat]), ...puntos.map((p) => [p.lng, p.lat])] as [number, number][];
      if (todos.length > 1) {
        const lngs = todos.map((t) => t[0]);
        const lats = todos.map((t) => t[1]);
        m.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: 60, maxZoom: 16, duration: 0 });
      } else if (todos.length === 1) {
        m.jumpTo({ center: todos[0], zoom: 16 });
      }
    });
  }, [sitios, puntos, listo]);

  return <div ref={div} style={{ height: alto }} className="w-full overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800" />;
}

function escapar(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
