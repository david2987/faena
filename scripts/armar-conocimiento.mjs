#!/usr/bin/env node
/**
 * Genera lib/soporte/conocimiento.generado.ts: la documentación de uso que lee el asistente
 * de soporte con IA. Toma del README las secciones de producto (1–11 y el glosario) y todo
 * docs/AYUDA.md. Deja afuera arquitectura, seguridad interna, instalación y despliegue.
 *
 *   npm run soporte:conocimiento
 *
 * Volver a generarlo al cambiar el README o docs/AYUDA.md (un test avisa si quedó viejo).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SECCIONES = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 21]);

export function armarConocimiento(raiz) {
  const leer = (r) => readFileSync(join(raiz, r), 'utf8').replace(/\r\n/g, '\n');
  const readme = leer('README.md');
  const partes = readme.split(/^(?=## )/m);
  const elegidas = partes.filter((p) => {
    const m = /^## (\d+)\./.exec(p);
    return m && SECCIONES.has(Number(m[1]));
  });
  const texto = [
    '# Documentación de Jornix (secciones de producto del README)',
    ...elegidas.map((p) => p.trim()),
    leer('docs/AYUDA.md').trim(),
  ].join('\n\n');
  return `// GENERADO por scripts/armar-conocimiento.mjs a partir de README.md y docs/AYUDA.md. No editar a mano.\nexport const CONOCIMIENTO = ${JSON.stringify(texto)};\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const raiz = join(import.meta.dirname, '..');
  const salida = join(raiz, 'lib/soporte/conocimiento.generado.ts');
  writeFileSync(salida, armarConocimiento(raiz));
  console.log(`Escrito ${salida}`);
}
