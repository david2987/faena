/**
 * Avisos por push y WhatsApp: reglas puras (sin Next ni Supabase).
 */

/**
 * Número de WhatsApp en formato internacional sin "+" (el que pide la API de Meta).
 * Pensado para Argentina: los celulares van como 54 9 + área + número, sin el 0 ni el 15.
 *  - "11 2345-6789"      → 5491123456789
 *  - "+54 9 11 2345 6789" → 5491123456789
 *  - "54 11 2345 6789"   → 5491123456789 (agrega el 9 de celular)
 *  - "011 15 2345-6789"  → 5491123456789 (saca el 0 y el 15 cuando el largo lo confirma)
 *  - otro país (+598…)   → se deja como está
 * Devuelve null si no parece un número válido.
 */
export function numeroWhatsapp(entrada: string | null | undefined, pais = '54'): string | null {
  if (!entrada) return null;
  const masInternacional = /^\s*(\+|00)/.test(entrada);
  let d = entrada.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (!masInternacional && d.startsWith('0')) d = d.slice(1); // 011… → 11…

  if (pais === '54') {
    if (!masInternacional && !d.startsWith('54')) d = quitar15(d);
    if (!d.startsWith('54')) {
      if (masInternacional) return largoValido(d) ? d : null; // otro país
      d = '54' + d;
    }
    let resto = d.slice(2);
    if (!resto.startsWith('9')) resto = '9' + quitar15(resto);
    d = '54' + resto;
    return d.length === 13 ? d : null;
  }
  if (!masInternacional && !d.startsWith(pais)) d = pais + d;
  return largoValido(d) ? d : null;
}

/** Saca el "15" que se marca entre el área y el número (área 2–4 dígitos + 15 + resto = 12 dígitos). */
function quitar15(d: string): string {
  if (d.length !== 12) return d;
  for (const area of [2, 3, 4]) {
    if (d.slice(area, area + 2) === '15') return d.slice(0, area) + d.slice(area + 2);
  }
  return d;
}

const largoValido = (d: string) => d.length >= 8 && d.length <= 15;

/** Para mostrar: +54 9 1123456789 (el área argentina varía de 2 a 4 dígitos: no se separa). */
export function mostrarNumero(n: string | null | undefined): string {
  if (!n) return '';
  return /^549\d{10}$/.test(n) ? `+54 9 ${n.slice(3)}` : `+${n}`;
}

/**
 * Texto para un parámetro de plantilla de WhatsApp: la API rechaza saltos de línea,
 * tabulaciones y más de 4 espacios seguidos, y no admite parámetros vacíos.
 */
export function parametroWhatsapp(texto: string | null | undefined, max = 600): string {
  const limpio = (texto ?? '').replace(/[\r\n\t]+/g, ' · ').replace(/ {2,}/g, ' ').trim();
  if (!limpio) return '-';
  return limpio.length > max ? limpio.slice(0, max - 1).trimEnd() + '…' : limpio;
}

export interface Aviso {
  titulo: string;
  cuerpo: string | null;
  enlace: string | null;
  tipo: string;
  id: string;
}

/** Lo que recibe el service worker (debe entrar en un registro de 4 KB). */
export function contenidoPush(a: Aviso, empresa: string) {
  return {
    titulo: a.titulo.slice(0, 120),
    cuerpo: (a.cuerpo ?? '').slice(0, 400) || empresa,
    enlace: a.enlace && a.enlace.startsWith('/') && !a.enlace.startsWith('//') ? a.enlace : '/',
    tag: `${a.tipo}-${a.id}`,
  };
}

/** Parámetros de la plantilla: {{1}} empresa, {{2}} título, {{3}} detalle (con enlace si hay). */
export function parametrosPlantilla(a: Aviso, empresa: string, urlApp: string | null): string[] {
  const enlace = a.enlace && a.enlace.startsWith('/') && !a.enlace.startsWith('//') && urlApp
    ? `${urlApp.replace(/\/$/, '')}${a.enlace}` : null;
  const detalle = [a.cuerpo, enlace].filter(Boolean).join(' · ');
  return [parametroWhatsapp(empresa, 60), parametroWhatsapp(a.titulo, 200), parametroWhatsapp(detalle)];
}

/** Estados que informa el webhook de WhatsApp → estado del envío. */
export function estadoWhatsapp(status: string): 'enviado' | 'entregado' | 'leido' | 'error' | null {
  switch (status) {
    case 'sent': return 'enviado';
    case 'delivered': return 'entregado';
    case 'read': return 'leido';
    case 'failed': return 'error';
    default: return null;
  }
}
