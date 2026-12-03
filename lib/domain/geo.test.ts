import { describe, expect, it } from 'vitest';
import { distanciaM, evaluarGeocerca, puntoEnPoligono, sitioMasCercano } from './geo';

// Obelisco, Buenos Aires
const OBELISCO = { lat: -34.6037, lng: -58.3816 };

describe('geocerca', () => {
  it('distancia cero sobre el mismo punto', () => {
    expect(distanciaM(OBELISCO.lat, OBELISCO.lng, OBELISCO.lat, OBELISCO.lng)).toBe(0);
  });

  it('Haversine: ~111 km por grado de latitud', () => {
    expect(distanciaM(0, 0, 1, 0)).toBeGreaterThan(111_000);
    expect(distanciaM(0, 0, 1, 0)).toBeLessThan(111_300);
  });

  it('dentro / fuera del radio', () => {
    const sitio = { ...OBELISCO, radio_m: 100 };
    // ~55 m al norte
    expect(evaluarGeocerca(sitio, OBELISCO.lat + 0.0005, OBELISCO.lng, 10).dentro).toBe(true);
    // ~222 m al norte
    const fuera = evaluarGeocerca(sitio, OBELISCO.lat + 0.002, OBELISCO.lng, 10);
    expect(fuera.dentro).toBe(false);
    expect(Math.round(fuera.distanciaM)).toBeGreaterThan(200);
  });

  it('precisión GPS por encima del máximo', () => {
    const sitio = { ...OBELISCO, radio_m: 100 };
    expect(evaluarGeocerca(sitio, OBELISCO.lat, OBELISCO.lng, 150, 100).precisionOk).toBe(false);
    expect(evaluarGeocerca(sitio, OBELISCO.lat, OBELISCO.lng, 12, 100).precisionOk).toBe(true);
  });

  it('polígono manda sobre el radio', () => {
    const cuadrado: [number, number][] = [[0, 0], [0, 1], [1, 1], [1, 0]];
    expect(puntoEnPoligono(0.5, 0.5, cuadrado)).toBe(true);
    expect(puntoEnPoligono(1.5, 0.5, cuadrado)).toBe(false);
    const sitio = { lat: 0.5, lng: 0.5, radio_m: 20, poligono: cuadrado };
    expect(evaluarGeocerca(sitio, 0.9, 0.9, null).dentro).toBe(true);
  });

  it('sitio más cercano', () => {
    const sitios = [
      { id: 'a', lat: -34.6, lng: -58.38, radio_m: 100 },
      { id: 'b', lat: -34.7, lng: -58.5, radio_m: 100 },
    ];
    expect(sitioMasCercano(sitios, -34.61, -58.39)?.id).toBe('a');
  });
});
