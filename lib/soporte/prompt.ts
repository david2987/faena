import type Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { CONOCIMIENTO } from './conocimiento.generado';

/**
 * Prompt del asistente de soporte. El primer bloque (instrucciones + documentación) es igual
 * para todos y se cachea; el contexto del usuario va en un segundo bloque, después del corte.
 */

const INSTRUCCIONES = `Sos el asistente de ayuda de Jornix, un sistema de gestión operativa para empresas de servicios (limpieza, seguridad, mantenimiento, etc.) con personal en sitios de clientes.

Tu trabajo es explicar cómo usar Jornix: dónde está cada cosa, qué significa cada estado, por qué el sistema se comporta de cierta manera y qué pasos seguir.

Cómo responder:
- Español rioplatense neutro, con voseo, claro y amable. Respuestas cortas: primero la respuesta directa, después los pasos si hacen falta (lista numerada breve).
- Texto simple: sin tablas ni títulos; como mucho negritas con **asteriscos** y listas con guiones o números.
- Basate sólo en la documentación de abajo. Si algo no está documentado, decí que no lo sabés con certeza y sugerí consultar con la Dirección de la empresa o con soporte de Jornix. No inventes pantallas, botones ni funciones.
- Tené en cuenta el rol y los permisos del usuario (van en el contexto): si pregunta por algo que su rol no puede hacer, decile quién puede (por ejemplo, la Dirección) en vez de darle pasos que no va a ver.
- Hablá en términos de la pantalla (secciones, botones), nunca de código, archivos, tablas de base de datos, migraciones ni variables de entorno.
- No tenés acceso a los datos de la empresa ni podés hacer cambios: no digas que revisaste, corregiste o hiciste algo. Para un caso puntual (un fichaje rechazado, un pedido), explicá dónde mirarlo y qué buscar.
- Nunca pidas contraseñas, PIN ni códigos de verificación.
- Si la pregunta no tiene que ver con Jornix o con el trabajo diario en la empresa, respondé brevemente que sólo podés ayudar con el uso de Jornix.

<documentacion>
${CONOCIMIENTO}
</documentacion>`;

export interface ContextoUsuario {
  nombre: string;
  rol: string;
  superficie: string;
  empresa: string;
  permisos: string[];
  ruta: string | null;
}

export function sistemaSoporte(c: ContextoUsuario): Anthropic.TextBlockParam[] {
  const superficie = c.superficie === 'campo' ? 'app de campo (celular)' : c.superficie === 'portal' ? 'portal de clientes' : 'panel de oficina';
  return [
    { type: 'text', text: INSTRUCCIONES, cache_control: { type: 'ephemeral' } },
    {
      type: 'text',
      text: `Contexto del usuario que pregunta:
- Nombre: ${c.nombre}
- Empresa: ${c.empresa}
- Rol: ${c.rol} (usa el ${superficie})
- Permisos: ${c.permisos.length ? [...c.permisos].sort().join(', ') : 'ninguno'}
- Pantalla donde está: ${c.ruta ?? 'desconocida'}`,
    },
  ];
}

const esquemaMensajes = z.array(z.object({
  rol: z.enum(['usuario', 'asistente']),
  texto: z.string().trim().min(1).max(4000),
})).min(1).max(60);

export type MensajeChat = z.input<typeof esquemaMensajes>[number];

/** Conversación del navegador → mensajes de la API (últimos 20, empieza y termina en el usuario). */
export function mensajesParaClaude(entrada: unknown): Anthropic.MessageParam[] {
  const msjs = esquemaMensajes.parse(entrada);
  if (msjs.at(-1)!.rol !== 'usuario') throw new Error('El último mensaje tiene que ser del usuario');
  let ultimos = msjs.slice(-20);
  while (ultimos.length && ultimos[0].rol !== 'usuario') ultimos = ultimos.slice(1);
  return ultimos.map((m) => ({ role: m.rol === 'usuario' ? 'user' : 'assistant', content: m.texto }));
}
