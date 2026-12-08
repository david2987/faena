/**
 * Cuenta de la empresa: plan, vencimiento, uso, primeros pasos y subdominio.
 * Lógica pura (sin Next ni Supabase).
 */

/** Encabezado interno con el código de empresa del subdominio (lo pone el middleware). */
export const ENCABEZADO_EMPRESA = 'x-jornix-empresa';

/** Subdominios que nunca son códigos de empresa. */
const RESERVADOS = new Set(['www', 'app', 'admin', 'api', 'panel', 'campo', 'portal', 'static', 'mail']);

/**
 * Código de empresa a partir del host (`limsur.jornix.app` → `LIMSUR`), o null si el
 * host no es un subdominio de `dominioBase` con forma de código.
 */
export function codigoDeHost(host: string | null | undefined, dominioBase: string | null | undefined): string | null {
  if (!host || !dominioBase) return null;
  const h = host.toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  const base = dominioBase.toLowerCase().replace(/^\.+|\.+$/g, '');
  if (!base || !h.endsWith(`.${base}`)) return null;
  const sub = h.slice(0, -(base.length + 1));
  if (!/^[a-z0-9]{3,10}$/.test(sub) || RESERVADOS.has(sub)) return null;
  return sub.toUpperCase();
}

/** Dominio base de los subdominios: el configurado o, si no hay, el host de la URL de la app. */
export function resolverDominioBase(dominio: string | null | undefined, appUrl: string | null | undefined): string | null {
  if (dominio) return dominio;
  try {
    return appUrl ? new URL(appUrl).hostname : null;
  } catch {
    return null;
  }
}

/** Días entre dos fechas YYYY-MM-DD (b − a). */
export function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export type NivelVencimiento = 'sin_vencimiento' | 'ok' | 'aviso' | 'vencido';

/** Estado del vencimiento del plan visto desde `hoy`. Avisa a partir de 7 días antes. */
export function estadoVencimiento(venceEl: string | null | undefined, hoy: string): { nivel: NivelVencimiento; dias: number | null } {
  if (!venceEl) return { nivel: 'sin_vencimiento', dias: null };
  const dias = diasEntre(hoy, venceEl);
  return { nivel: dias < 0 ? 'vencido' : dias <= 7 ? 'aviso' : 'ok', dias };
}

/** Porcentaje de uso de un límite (null = sin límite). */
export function porcentajeUso(uso: number, max: number | null | undefined): number | null {
  if (max == null) return null;
  if (max <= 0) return uso > 0 ? 100 : 0;
  return Math.min(100, Math.round((uso / max) * 100));
}

export interface ConteosOnboarding {
  datosEmpresa: boolean;
  logo: boolean;
  sitios: number;
  empleados: number;
  accesosCampo: number;
  turnos: number;
  usuariosOficina: number;
}

export interface PasoOnboarding {
  clave: string;
  titulo: string;
  detalle: string;
  href: string;
  hecho: boolean;
}

/** Primeros pasos para dejar la empresa funcionando, en orden. */
export function pasosOnboarding(c: ConteosOnboarding): PasoOnboarding[] {
  return [
    { clave: 'empresa', titulo: 'Completá los datos de la empresa', detalle: 'CUIT y dirección salen en remitos, propuestas y recibos.', href: '/panel/configuracion', hecho: c.datosEmpresa },
    { clave: 'logo', titulo: 'Subí el logo', detalle: 'Aparece en el panel, el login y los documentos impresos.', href: '/panel/configuracion#logo', hecho: c.logo },
    { clave: 'sitios', titulo: 'Cargá un cliente y su sitio', detalle: 'Con la geocerca y el QR para fichar.', href: '/panel/clientes', hecho: c.sitios > 0 },
    { clave: 'empleados', titulo: 'Cargá el personal', detalle: 'Legajo, modalidad de pago y sitios habilitados.', href: '/panel/personal', hecho: c.empleados > 0 },
    { clave: 'acceso', titulo: 'Dale acceso a la app de campo', detalle: 'Celular y PIN desde la ficha de cada empleado.', href: '/panel/personal', hecho: c.accesosCampo > 0 },
    { clave: 'turnos', titulo: 'Planificá los turnos', detalle: 'Así se detectan faltas y retardos automáticamente.', href: '/panel/turnos', hecho: c.turnos > 0 },
    { clave: 'usuarios', titulo: 'Sumá a tu equipo de oficina', detalle: 'Operaciones, RRHH, depósito o comercial, cada uno con su rol.', href: '/panel/usuarios', hecho: c.usuariosOficina > 1 },
  ];
}
