import type { Permiso } from './domain/permisos';

export interface Seccion {
  slug: string;
  titulo: string;
  icono: string;
  permisos: Permiso[]; // alcanza con tener uno
}
export interface Area {
  titulo: string;
  secciones: Seccion[];
}

/** Las 22 secciones del panel de oficina, en 6 áreas. Fuente única del menú. */
export const AREAS: Area[] = [
  {
    titulo: 'Operación',
    secciones: [
      { slug: '', titulo: 'Dirección', icono: '◉', permisos: ['panel.ver'] },
      { slug: 'mapa', titulo: 'Mapa en vivo', icono: '⌖', permisos: ['mapa.ver'] },
      { slug: 'asistencia', titulo: 'Asistencia', icono: '✓', permisos: ['asistencia.ver'] },
      { slug: 'turnos', titulo: 'Turnos', icono: '▦', permisos: ['turnos.ver', 'turnos.gestionar'] },
      { slug: 'ausencias', titulo: 'Ausencias y cobertura', icono: '⚠', permisos: ['ausencias.ver', 'cobertura.asignar'] },
      { slug: 'horas', titulo: 'Horas', icono: '◷', permisos: ['horas.ver'] },
    ],
  },
  {
    titulo: 'Administración',
    secciones: [
      { slug: 'prenomina', titulo: 'Prenómina', icono: '$', permisos: ['prenomina.ver', 'prenomina.generar'] },
      { slug: 'personal', titulo: 'Personal', icono: '☺', permisos: ['personal.ver', 'personal.gestionar'] },
    ],
  },
  {
    titulo: 'Materiales',
    secciones: [
      { slug: 'pedidos', titulo: 'Pedidos', icono: '⇩', permisos: ['pedidos.ver', 'pedidos.aprobar', 'pedidos.entregar'] },
      { slug: 'stock', titulo: 'Stock', icono: '▤', permisos: ['stock.ver'] },
      { slug: 'catalogo', titulo: 'Catálogo', icono: '☰', permisos: ['catalogo.gestionar', 'stock.ver'] },
      { slug: 'compras', titulo: 'Compras', icono: '⛟', permisos: ['compras.gestionar'] },
    ],
  },
  {
    titulo: 'Calidad',
    secciones: [
      { slug: 'checklists', titulo: 'Checklists', icono: '☑', permisos: ['checklists.gestionar'] },
      { slug: 'recorridos', titulo: 'Recorridos', icono: '⟳', permisos: ['recorridos.gestionar'] },
      { slug: 'reclamos', titulo: 'Reclamos', icono: '!', permisos: ['reclamos.ver', 'reclamos.gestionar'] },
    ],
  },
  {
    titulo: 'Comercial',
    secciones: [
      { slug: 'clientes', titulo: 'Clientes y sitios', icono: '⌂', permisos: ['clientes.gestionar'] },
      { slug: 'cotizador', titulo: 'Cotizador', icono: '∑', permisos: ['cotizador.usar'] },
      { slug: 'prospectos', titulo: 'Prospectos', icono: '➚', permisos: ['prospectos.gestionar'] },
    ],
  },
  {
    titulo: 'Empresa',
    secciones: [
      { slug: 'reportes', titulo: 'Reportes', icono: '▲', permisos: ['reportes.ver'] },
      { slug: 'usuarios', titulo: 'Usuarios y roles', icono: '⚿', permisos: ['usuarios.gestionar'] },
      { slug: 'auditoria', titulo: 'Auditoría', icono: '⎙', permisos: ['auditoria.ver'] },
      { slug: 'configuracion', titulo: 'Configuración', icono: '⚙', permisos: ['configuracion.gestionar'] },
    ],
  },
];

export const TODAS_LAS_SECCIONES = AREAS.flatMap((a) => a.secciones);

export function areasVisibles(permisos: Set<string>): Area[] {
  return AREAS.map((a) => ({ ...a, secciones: a.secciones.filter((s) => s.permisos.some((p) => permisos.has(p))) })).filter(
    (a) => a.secciones.length > 0,
  );
}
