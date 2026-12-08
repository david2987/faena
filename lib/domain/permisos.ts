/**
 * Catálogo de permisos y roles de fábrica de Jornix.
 * Fuente única en TypeScript; espejado en supabase/migrations/0009_permisos.sql
 * y en crear_roles_por_defecto() (última versión: 0019_pedidos_reparto.sql).
 */

export const MODULOS = [
  'panel',
  'asistencia',
  'turnos',
  'ausencias',
  'horas',
  'prenomina',
  'personal',
  'pedidos',
  'stock',
  'compras',
  'calidad',
  'comercial',
  'administracion',
] as const;
export type Modulo = (typeof MODULOS)[number];

export const PERMISOS = {
  'panel.ver': { modulo: 'panel', descripcion: 'Ver el panel de dirección' },
  'mapa.ver': { modulo: 'panel', descripcion: 'Ver el mapa en vivo' },

  'fichaje.marcar': { modulo: 'asistencia', descripcion: 'Fichar entrada, salida y pausas' },
  'asistencia.ver': { modulo: 'asistencia', descripcion: 'Ver asistencia y fichajes' },
  'asistencia.corregir': { modulo: 'asistencia', descripcion: 'Corregir fichajes con motivo' },

  'turnos.ver': { modulo: 'turnos', descripcion: 'Ver turnos' },
  'turnos.gestionar': { modulo: 'turnos', descripcion: 'Crear y modificar turnos' },

  'ausencias.ver': { modulo: 'ausencias', descripcion: 'Ver faltas y licencias' },
  'cobertura.asignar': { modulo: 'ausencias', descripcion: 'Asignar cubrefaltas' },
  'licencias.solicitar': { modulo: 'ausencias', descripcion: 'Solicitar licencias' },
  'licencias.aprobar': { modulo: 'ausencias', descripcion: 'Aprobar o rechazar licencias' },

  'horas.ver': { modulo: 'horas', descripcion: 'Ver horas trabajadas' },

  'prenomina.ver': { modulo: 'prenomina', descripcion: 'Ver prenóminas' },
  'prenomina.generar': { modulo: 'prenomina', descripcion: 'Generar y ajustar prenóminas' },
  'prenomina.validar': { modulo: 'prenomina', descripcion: 'Validar (congelar) prenóminas' },
  'recibos.firmar': { modulo: 'prenomina', descripcion: 'Ver y firmar sus propios recibos' },
  'recibos.gestionar': { modulo: 'prenomina', descripcion: 'Publicar recibos y aprobar firmas' },

  'personal.ver': { modulo: 'personal', descripcion: 'Ver legajos' },
  'personal.gestionar': { modulo: 'personal', descripcion: 'Alta y edición de personal' },

  'pedidos.crear': { modulo: 'pedidos', descripcion: 'Pedir materiales' },
  'pedidos.ver': { modulo: 'pedidos', descripcion: 'Ver pedidos' },
  'pedidos.aprobar': { modulo: 'pedidos', descripcion: 'Aprobar o rechazar pedidos' },
  'pedidos.entregar': { modulo: 'pedidos', descripcion: 'Entregar pedidos con remito' },

  'stock.ver': { modulo: 'stock', descripcion: 'Ver stock y depósitos' },
  'stock.mover': { modulo: 'stock', descripcion: 'Registrar movimientos de stock' },
  'catalogo.gestionar': { modulo: 'stock', descripcion: 'Gestionar catálogo y depósitos' },

  'compras.gestionar': { modulo: 'compras', descripcion: 'Proveedores, órdenes y recepciones' },

  'checklists.ejecutar': { modulo: 'calidad', descripcion: 'Completar checklists' },
  'checklists.gestionar': { modulo: 'calidad', descripcion: 'Gestionar plantillas de checklist' },
  'recorridos.gestionar': { modulo: 'calidad', descripcion: 'Realizar recorridos de supervisión' },
  'reclamos.ver': { modulo: 'calidad', descripcion: 'Ver reclamos' },
  'reclamos.gestionar': { modulo: 'calidad', descripcion: 'Atender reclamos' },

  'clientes.gestionar': { modulo: 'comercial', descripcion: 'Clientes, sitios y geocercas' },
  'cotizador.usar': { modulo: 'comercial', descripcion: 'Cotizar y emitir propuestas' },
  'prospectos.gestionar': { modulo: 'comercial', descripcion: 'Gestionar prospectos (CRM)' },

  'reportes.ver': { modulo: 'administracion', descripcion: 'Ver y exportar reportes' },
  'usuarios.gestionar': { modulo: 'administracion', descripcion: 'Usuarios, roles y permisos' },
  'auditoria.ver': { modulo: 'administracion', descripcion: 'Ver la auditoría' },
  'configuracion.gestionar': { modulo: 'administracion', descripcion: 'Configuración de la empresa' },
} as const satisfies Record<string, { modulo: Modulo; descripcion: string }>;

export type Permiso = keyof typeof PERMISOS;
export const TODOS_LOS_PERMISOS = Object.keys(PERMISOS) as Permiso[];

export type Superficie = 'panel' | 'campo' | 'portal';
export type Alcance = 'empresa' | 'zona' | 'propio';

export interface RolPorDefecto {
  clave: string;
  nombre: string;
  superficie: Superficie;
  alcance: Alcance;
  permisos: Permiso[];
}

export const ROLES_POR_DEFECTO: RolPorDefecto[] = [
  { clave: 'direccion', nombre: 'Dirección', superficie: 'panel', alcance: 'empresa', permisos: TODOS_LOS_PERMISOS },
  {
    clave: 'operaciones', nombre: 'Operaciones', superficie: 'panel', alcance: 'empresa',
    permisos: [
      'panel.ver', 'mapa.ver', 'asistencia.ver', 'asistencia.corregir', 'turnos.ver', 'turnos.gestionar',
      'ausencias.ver', 'cobertura.asignar', 'licencias.aprobar', 'horas.ver', 'personal.ver',
      'pedidos.ver', 'pedidos.aprobar', 'stock.ver', 'checklists.gestionar', 'recorridos.gestionar',
      'reclamos.ver', 'reclamos.gestionar', 'reportes.ver',
    ],
  },
  {
    clave: 'administracion', nombre: 'Administración / RRHH', superficie: 'panel', alcance: 'empresa',
    permisos: [
      'panel.ver', 'personal.ver', 'personal.gestionar', 'asistencia.ver', 'asistencia.corregir', 'horas.ver',
      'prenomina.ver', 'prenomina.generar', 'prenomina.validar', 'recibos.gestionar', 'ausencias.ver', 'licencias.aprobar',
      'turnos.ver', 'compras.gestionar', 'stock.ver', 'reportes.ver',
    ],
  },
  {
    clave: 'deposito', nombre: 'Depósito / Pañol', superficie: 'panel', alcance: 'empresa',
    permisos: [
      'panel.ver', 'catalogo.gestionar', 'stock.ver', 'stock.mover', 'pedidos.ver', 'pedidos.aprobar',
      'pedidos.entregar', 'compras.gestionar',
    ],
  },
  {
    clave: 'comercial', nombre: 'Comercial', superficie: 'panel', alcance: 'empresa',
    permisos: ['panel.ver', 'clientes.gestionar', 'cotizador.usar', 'prospectos.gestionar', 'reportes.ver', 'reclamos.ver'],
  },
  {
    clave: 'supervisor', nombre: 'Supervisor', superficie: 'campo', alcance: 'zona',
    permisos: [
      'fichaje.marcar', 'turnos.ver', 'ausencias.ver', 'cobertura.asignar', 'asistencia.ver',
      'pedidos.crear', 'pedidos.ver', 'pedidos.aprobar', 'recorridos.gestionar', 'checklists.ejecutar',
      'licencias.solicitar', 'reclamos.ver', 'recibos.firmar',
    ],
  },
  {
    clave: 'encargado', nombre: 'Encargado', superficie: 'campo', alcance: 'propio',
    permisos: ['fichaje.marcar', 'checklists.ejecutar', 'pedidos.crear', 'licencias.solicitar', 'recibos.firmar'],
  },
  {
    clave: 'operario', nombre: 'Operario', superficie: 'campo', alcance: 'propio',
    permisos: ['fichaje.marcar', 'checklists.ejecutar', 'pedidos.crear', 'licencias.solicitar', 'recibos.firmar'],
  },
  {
    clave: 'repartidor', nombre: 'Repartidor', superficie: 'campo', alcance: 'empresa',
    permisos: ['pedidos.ver', 'pedidos.entregar', 'fichaje.marcar', 'recibos.firmar'],
  },
  { clave: 'cliente', nombre: 'Cliente', superficie: 'portal', alcance: 'propio', permisos: ['reclamos.ver'] },
];

export function puede(permisos: ReadonlySet<string> | readonly string[], p: Permiso): boolean {
  return Array.isArray(permisos) ? permisos.includes(p) : (permisos as ReadonlySet<string>).has(p);
}

export function permisosPorModulo(): Record<Modulo, Permiso[]> {
  const out = Object.fromEntries(MODULOS.map((m) => [m, [] as Permiso[]])) as Record<Modulo, Permiso[]>;
  for (const p of TODOS_LOS_PERMISOS) out[PERMISOS[p].modulo].push(p);
  return out;
}

export const NOMBRE_MODULO: Record<Modulo, string> = {
  panel: 'Panel',
  asistencia: 'Asistencia',
  turnos: 'Turnos',
  ausencias: 'Ausencias y licencias',
  horas: 'Horas',
  prenomina: 'Prenómina',
  personal: 'Personal',
  pedidos: 'Pedidos',
  stock: 'Stock y catálogo',
  compras: 'Compras',
  calidad: 'Calidad',
  comercial: 'Comercial',
  administracion: 'Administración',
};
