import {
  BarChart3, Boxes, Building2, Calculator, CalendarClock, ClipboardCheck, Fingerprint, History, LayoutDashboard,
  ListChecks, MapPinned, MessageSquareWarning, PackageCheck, Settings, ShieldCheck, ShoppingCart, Tags, Timer,
  TrendingUp, UserX, Users, Wallet, type LucideIcon,
} from 'lucide-react';
import type { Permiso } from './domain/permisos';
import { PERMISOS_REPORTES } from './domain/reportes';

export interface Seccion {
  slug: string;
  titulo: string;
  icono: LucideIcon;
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
      { slug: '', titulo: 'Dirección', icono: LayoutDashboard, permisos: ['panel.ver'] },
      { slug: 'mapa', titulo: 'Mapa en vivo', icono: MapPinned, permisos: ['mapa.ver'] },
      { slug: 'asistencia', titulo: 'Asistencia', icono: Fingerprint, permisos: ['asistencia.ver'] },
      { slug: 'turnos', titulo: 'Turnos', icono: CalendarClock, permisos: ['turnos.ver', 'turnos.gestionar'] },
      { slug: 'ausencias', titulo: 'Ausencias y cobertura', icono: UserX, permisos: ['ausencias.ver', 'cobertura.asignar'] },
      { slug: 'horas', titulo: 'Horas', icono: Timer, permisos: ['horas.ver'] },
    ],
  },
  {
    titulo: 'Administración',
    secciones: [
      { slug: 'prenomina', titulo: 'Prenómina', icono: Wallet, permisos: ['prenomina.ver', 'prenomina.generar'] },
      { slug: 'personal', titulo: 'Personal', icono: Users, permisos: ['personal.ver', 'personal.gestionar'] },
    ],
  },
  {
    titulo: 'Materiales',
    secciones: [
      { slug: 'pedidos', titulo: 'Pedidos', icono: PackageCheck, permisos: ['pedidos.ver', 'pedidos.aprobar', 'pedidos.entregar'] },
      { slug: 'stock', titulo: 'Stock', icono: Boxes, permisos: ['stock.ver'] },
      { slug: 'catalogo', titulo: 'Catálogo', icono: Tags, permisos: ['catalogo.gestionar', 'stock.ver'] },
      { slug: 'compras', titulo: 'Compras', icono: ShoppingCart, permisos: ['compras.gestionar'] },
    ],
  },
  {
    titulo: 'Calidad',
    secciones: [
      { slug: 'checklists', titulo: 'Checklists', icono: ListChecks, permisos: ['checklists.gestionar'] },
      { slug: 'recorridos', titulo: 'Recorridos', icono: ClipboardCheck, permisos: ['recorridos.gestionar'] },
      { slug: 'reclamos', titulo: 'Reclamos', icono: MessageSquareWarning, permisos: ['reclamos.ver', 'reclamos.gestionar'] },
    ],
  },
  {
    titulo: 'Comercial',
    secciones: [
      { slug: 'clientes', titulo: 'Clientes y sitios', icono: Building2, permisos: ['clientes.gestionar'] },
      { slug: 'cotizador', titulo: 'Cotizador', icono: Calculator, permisos: ['cotizador.usar'] },
      { slug: 'prospectos', titulo: 'Prospectos', icono: TrendingUp, permisos: ['prospectos.gestionar'] },
    ],
  },
  {
    titulo: 'Empresa',
    secciones: [
      { slug: 'reportes', titulo: 'Reportes', icono: BarChart3, permisos: PERMISOS_REPORTES },
      { slug: 'usuarios', titulo: 'Usuarios y roles', icono: ShieldCheck, permisos: ['usuarios.gestionar'] },
      { slug: 'auditoria', titulo: 'Auditoría', icono: History, permisos: ['auditoria.ver'] },
      { slug: 'configuracion', titulo: 'Configuración', icono: Settings, permisos: ['configuracion.gestionar'] },
    ],
  },
];

export const TODAS_LAS_SECCIONES = AREAS.flatMap((a) => a.secciones);

export function areasVisibles(permisos: Set<string>): Area[] {
  return AREAS.map((a) => ({ ...a, secciones: a.secciones.filter((s) => s.permisos.some((p) => permisos.has(p))) })).filter(
    (a) => a.secciones.length > 0,
  );
}

/** Título y área de cada ruta del panel (para el encabezado superior). */
export function titulosPorRuta(): Record<string, [string, string]> {
  const out: Record<string, [string, string]> = {};
  for (const a of AREAS) for (const s of a.secciones) out[`/panel${s.slug ? '/' + s.slug : ''}`] = [a.titulo, s.titulo];
  out['/panel/notificaciones'] = ['Empresa', 'Avisos'];
  out['/panel/cuenta'] = ['Cuenta', 'Mi cuenta'];
  out['/panel/ayuda'] = ['Cuenta', 'Ayuda y soporte'];
  return out;
}

/** Cookie que recuerda si el menú lateral del panel está contraído (la lee el layout para no parpadear). */
export const COOKIE_MENU = 'jx_menu';
