/**
 * Web Push sin dependencias (WebCrypto): firma VAPID (RFC 8292) y cifrado del contenido
 * aes128gcm (RFC 8291 + RFC 8188). Funciona en Node 20+ y en Cloudflare Workers.
 * No importa Next ni Supabase: se puede testear solo.
 */

export interface SuscripcionPush {
  endpoint: string;
  p256dh: string; // clave pública del navegador (base64url, 65 bytes sin comprimir)
  auth: string; // secreto de autenticación (base64url, 16 bytes)
}

export interface ClavesVapid {
  publica: string; // base64url, 65 bytes
  privada: string; // base64url, 32 bytes (d)
  sujeto: string; // mailto:soporte@… o https://…
}

const enc = new TextEncoder();

export function aBase64Url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function deBase64Url(texto: string): Uint8Array<ArrayBuffer> {
  const b64 = texto.replace(/-/g, '+').replace(/_/g, '/').replace(/\s/g, '');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function unir(...partes: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of partes) { out.set(p, i); i += p.length; }
  return out;
}

async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, largo: number) {
  const clave = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, clave, largo * 8));
}

function jwkDePublica(publica: Uint8Array): { x: string; y: string } {
  if (publica.length !== 65 || publica[0] !== 4) throw new Error('Clave pública P-256 inválida');
  return { x: aBase64Url(publica.slice(1, 33)), y: aBase64Url(publica.slice(33, 65)) };
}

/** Par de claves ECDH P-256 a partir de los valores crudos (para los tests con vectores fijos). */
async function importarParEcdh(privada: Uint8Array, publica: Uint8Array): Promise<CryptoKeyPair> {
  const { x, y } = jwkDePublica(publica);
  const jwk = { kty: 'EC', crv: 'P-256', x, y, ext: true };
  return {
    privateKey: await crypto.subtle.importKey('jwk', { ...jwk, d: aBase64Url(privada) }, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']),
    publicKey: await crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, true, []),
  };
}

export interface OpcionesCifrado {
  /** Sólo para tests: claves efímeras y salt fijos. */
  servidor?: { privada: Uint8Array; publica: Uint8Array };
  salt?: Uint8Array<ArrayBuffer>;
  tamanioRegistro?: number;
}

/** Cifra el contenido para una suscripción (un único registro aes128gcm). */
export async function cifrarContenido(sus: SuscripcionPush, contenido: Uint8Array, op: OpcionesCifrado = {}): Promise<Uint8Array<ArrayBuffer>> {
  const uaPublica = deBase64Url(sus.p256dh);
  const secreto = deBase64Url(sus.auth);
  const rs = op.tamanioRegistro ?? 4096;
  if (contenido.length + 17 > rs) throw new Error('El aviso es demasiado largo para enviarlo por push');

  const par = op.servidor
    ? await importarParEcdh(op.servidor.privada, op.servidor.publica)
    : (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  const asPublica = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey));

  const { x, y } = jwkDePublica(uaPublica);
  const claveUa = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x, y, ext: true }, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: claveUa }, par.privateKey, 256));

  const ikm = await hkdf(secreto, ecdh, unir(enc.encode('WebPush: info\0'), uaPublica, asPublica), 32);
  const salt = op.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);

  const clave = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const relleno = unir(contenido, new Uint8Array([2])); // 0x02 = último registro
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, clave, relleno));

  const cabecera = new Uint8Array(16 + 4 + 1 + asPublica.length);
  cabecera.set(salt, 0);
  new DataView(cabecera.buffer).setUint32(16, rs);
  cabecera[20] = asPublica.length;
  cabecera.set(asPublica, 21);
  return unir(cabecera, cifrado);
}

/** Encabezado Authorization VAPID para el servicio de push del endpoint. */
export async function encabezadoVapid(endpoint: string, claves: ClavesVapid, ahoraS = Math.floor(Date.now() / 1000)): Promise<string> {
  const publica = deBase64Url(claves.publica);
  const { x, y } = jwkDePublica(publica);
  const clave = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x, y, d: claves.privada, ext: true },
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const json = (o: unknown) => aBase64Url(enc.encode(JSON.stringify(o)));
  const datos = `${json({ typ: 'JWT', alg: 'ES256' })}.${json({ aud: new URL(endpoint).origin, exp: ahoraS + 12 * 3600, sub: claves.sujeto })}`;
  const firma = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, clave, enc.encode(datos)));
  return `vapid t=${datos}.${aBase64Url(firma)}, k=${claves.publica}`;
}

export type ResultadoPush = { ok: true } | { ok: false; vencida: boolean; error: string };

/** Envía un aviso. `vencida` = el navegador dio de baja la suscripción (borrarla). */
export async function enviarPush(sus: SuscripcionPush, contenido: unknown, claves: ClavesVapid, ttlS = 24 * 3600): Promise<ResultadoPush> {
  let cuerpo: Uint8Array<ArrayBuffer>;
  try {
    cuerpo = await cifrarContenido(sus, enc.encode(JSON.stringify(contenido)));
  } catch (e) {
    return { ok: false, vencida: false, error: (e as Error).message };
  }
  const r = await fetch(sus.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await encabezadoVapid(sus.endpoint, claves),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(ttlS),
      Urgency: 'normal',
    },
    body: cuerpo,
  }).catch((e: Error) => e);
  if (r instanceof Error) return { ok: false, vencida: false, error: r.message };
  if (r.ok) return { ok: true };
  const detalle = (await r.text().catch(() => '')).slice(0, 200);
  return { ok: false, vencida: r.status === 404 || r.status === 410, error: `HTTP ${r.status}${detalle ? `: ${detalle}` : ''}` };
}

/** Par de claves VAPID nuevo (para `npm run vapid`). */
export async function generarClavesVapid(): Promise<{ publica: string; privada: string }> {
  const par = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey('jwk', par.privateKey);
  const publica = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey));
  return { publica: aBase64Url(publica), privada: jwk.d! };
}
