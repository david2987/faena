import { urlLogo } from '@/lib/logo';

/**
 * Marca Jornix: una "J" que es a la vez un pin de ubicación con un check
 * (entrada verificada en el sitio).
 */
export function Isotipo({ className = 'size-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="jx-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3fc8a2" />
          <stop offset="1" stopColor="#0b705b" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill="url(#jx-g)" />
      <path d="M24.5 9.5v13.2c0 5-3.3 8.3-8 8.3-3.6 0-6.3-1.9-7.3-5.1l3.9-1.6c.5 1.7 1.7 2.7 3.3 2.7 2 0 3.3-1.4 3.3-4.1V9.5h4.8Z" fill="#fff" />
      <circle cx="29.6" cy="11.2" r="3.4" fill="#d7f7ec" />
      <path d="m28.1 11.2 1.1 1.1 2-2.1" stroke="#0b705b" strokeWidth="1.3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ className = '', claro = false, tamano = 'size-8' }: { className?: string; claro?: boolean; tamano?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <Isotipo className={tamano} />
      <span className={`text-lg font-semibold tracking-tight ${claro ? 'text-white' : 'text-zinc-950 dark:text-white'}`}>Jornix</span>
    </span>
  );
}

/** Logo de la empresa cliente (bucket público `logos`), o nada si no cargó uno. */
export function LogoEmpresa({ path, nombre, className = 'h-12 max-w-40' }: { path: string | null | undefined; nombre: string; className?: string }) {
  const src = urlLogo(path);
  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={`Logo de ${nombre}`} className={`object-contain object-left ${className}`} />;
}
