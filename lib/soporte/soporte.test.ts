import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { armarConocimiento } from '../../scripts/armar-conocimiento.mjs';
import { readFileSync } from 'node:fs';
import { mensajesParaClaude, sistemaSoporte } from './prompt';

const RAIZ = join(__dirname, '..', '..');

describe('conocimiento del asistente', () => {
  it('está al día con el README y docs/AYUDA.md (si falla: npm run soporte:conocimiento)', () => {
    const generado = readFileSync(join(RAIZ, 'lib/soporte/conocimiento.generado.ts'), 'utf8').replace(/\r\n/g, '\n');
    expect(generado).toBe(armarConocimiento(RAIZ));
  });

  it('no incluye instalación, despliegue ni seguridad interna', () => {
    const t = armarConocimiento(RAIZ);
    expect(t).not.toMatch(/## 12\. Seguridad/);
    expect(t).not.toMatch(/## 16\. Puesta en marcha/);
    expect(t).not.toMatch(/SUPABASE_SERVICE_ROLE_KEY/);
  });
});

describe('prompt del asistente', () => {
  it('el bloque cacheable no cambia entre usuarios; el contexto va aparte', () => {
    const a = sistemaSoporte({ nombre: 'Ana', rol: 'Operario', superficie: 'campo', empresa: 'X', permisos: ['fichaje.marcar'], ruta: '/campo' });
    const b = sistemaSoporte({ nombre: 'Beto', rol: 'Dirección', superficie: 'panel', empresa: 'Y', permisos: ['panel.ver'], ruta: '/panel' });
    expect(a[0]).toEqual(b[0]);
    expect(a[0].cache_control).toEqual({ type: 'ephemeral' });
    expect(a[1].text).toContain('Operario');
    expect(a[1].text).toContain('fichaje.marcar');
  });

  it('valida y recorta la conversación', () => {
    const largo = Array.from({ length: 40 }, (_, i) => ({ rol: i % 2 ? 'asistente' : 'usuario', texto: `m${i}` }));
    const m = mensajesParaClaude([...largo, { rol: 'usuario', texto: 'última' }]);
    expect(m.length).toBeLessThanOrEqual(20);
    expect(m[0].role).toBe('user');
    expect(m.at(-1)).toEqual({ role: 'user', content: 'última' });
    expect(() => mensajesParaClaude([{ rol: 'asistente', texto: 'hola' }])).toThrow();
    expect(() => mensajesParaClaude([{ rol: 'usuario', texto: 'x'.repeat(5000) }])).toThrow();
  });
});
