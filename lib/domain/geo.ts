/**
 * Geocerca: misma lógica que distancia_m() y punto_en_poligono() en PostgreSQL.
 * En el cliente sólo sirve de pre-chequeo; la decisión final la toma registrar_fichaje().
 */

const RADIO_TIERRA_M = 6371008.8;
const rad = (g: number) => (g * Math.PI) / 180;

/** Distancia Haversine en metros. */
export function distanciaM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * RADIO_TIERRA_M * Math.asin(Math.sqrt(a));
}

/** Polígono como lista de [lat, lng]. Ray casting. */
export function puntoEnPoligono(lat: number, lng: number, poligono: [number, number][]): boolean {
  if (poligono.length < 3) return false;
  let dentro = false;
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const [yi, xi] = poligono[i];
    const [yj, xj] = poligono[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

export interface SitioGeo {
  lat: number;
  lng: number;
  radio_m: number;
  poligono?: [number, number][] | null;
}

export interface ResultadoGeocerca {
  dentro: boolean;
  distanciaM: number;
  precisionOk: boolean;
}

export function evaluarGeocerca(
  sitio: SitioGeo,
  lat: number,
  lng: number,
  precisionM: number | null,
  precisionMaxM = 100,
): ResultadoGeocerca {
  const d = distanciaM(lat, lng, sitio.lat, sitio.lng);
  const dentro =
    sitio.poligono && sitio.poligono.length >= 3 ? puntoEnPoligono(lat, lng, sitio.poligono) : d <= sitio.radio_m;
  return { dentro, distanciaM: d, precisionOk: precisionM == null || precisionM <= precisionMaxM };
}

/** Sitio más cercano a un punto. */
export function sitioMasCercano<T extends SitioGeo>(sitios: T[], lat: number, lng: number): T | null {
  let mejor: T | null = null;
  let dMin = Infinity;
  for (const s of sitios) {
    const d = distanciaM(lat, lng, s.lat, s.lng);
    if (d < dMin) {
      dMin = d;
      mejor = s;
    }
  }
  return mejor;
}

export function formatearDistancia(m: number): string {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
}
