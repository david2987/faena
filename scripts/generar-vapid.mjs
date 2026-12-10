#!/usr/bin/env node
/**
 * Genera un par de claves VAPID para las notificaciones push.
 *   npm run vapid
 * Cargalas una sola vez: si cambian, todos los dispositivos tienen que volver a activar las notificaciones.
 */
const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const b64url = (b) => Buffer.from(b).toString('base64url');
const publica = b64url(await crypto.subtle.exportKey('raw', par.publicKey));
const { d } = await crypto.subtle.exportKey('jwk', par.privateKey);
console.log(`NEXT_PUBLIC_VAPID_PUBLIC_KEY=${publica}`);
console.log(`VAPID_PRIVATE_KEY=${d}`);
console.log('VAPID_SUBJECT=mailto:soporte@tu-dominio.com');
