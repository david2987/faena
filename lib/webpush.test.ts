import { describe, expect, it } from 'vitest';
import { aBase64Url, cifrarContenido, deBase64Url, encabezadoVapid, generarClavesVapid } from './webpush';

// Vector de prueba de la RFC 8291, apéndice A
const RFC = {
  texto: 'V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24',
  asPrivada: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  asPublica: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  uaPublica: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  cabecera: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  cifrado: '8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ',
};

describe('Web Push: cifrado aes128gcm (RFC 8291)', () => {
  it('reproduce el ejemplo de la RFC byte a byte', async () => {
    const cuerpo = await cifrarContenido(
      { endpoint: 'https://push.example.net/x', p256dh: RFC.uaPublica, auth: RFC.auth },
      deBase64Url(RFC.texto),
      { servidor: { privada: deBase64Url(RFC.asPrivada), publica: deBase64Url(RFC.asPublica) }, salt: deBase64Url(RFC.salt) },
    );
    const cab = deBase64Url(RFC.cabecera);
    expect(aBase64Url(cuerpo.slice(0, cab.length))).toBe(RFC.cabecera);
    expect(aBase64Url(cuerpo.slice(cab.length))).toBe(RFC.cifrado);
  });

  it('rechaza avisos que no entran en un registro', async () => {
    await expect(cifrarContenido({ endpoint: 'https://x', p256dh: RFC.uaPublica, auth: RFC.auth }, new Uint8Array(5000)))
      .rejects.toThrow(/demasiado largo/);
  });
});

describe('Web Push: VAPID', () => {
  it('firma un JWT ES256 verificable con la clave pública', async () => {
    const { publica, privada } = await generarClavesVapid();
    const h = await encabezadoVapid('https://fcm.googleapis.com/fcm/send/abc', { publica, privada, sujeto: 'mailto:soporte@example.com' }, 1_000);
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(h);
    expect(m).not.toBeNull();
    const [, cab, datos, firma, k] = m!;
    expect(k).toBe(publica);
    const payload = JSON.parse(new TextDecoder().decode(deBase64Url(datos)));
    expect(payload).toEqual({ aud: 'https://fcm.googleapis.com', exp: 1_000 + 12 * 3600, sub: 'mailto:soporte@example.com' });
    const clave = await crypto.subtle.importKey('raw', deBase64Url(publica), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, clave, deBase64Url(firma), new TextEncoder().encode(`${cab}.${datos}`));
    expect(ok).toBe(true);
  });
});
