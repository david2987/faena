'use client';
import { Menu, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { COOKIE_MENU } from '@/lib/navegacion';

/** Título de la sección actual (área / sección) según la ruta. */
export function TituloSeccion({ titulos }: { titulos: Record<string, [string, string]> }) {
  const path = usePathname();
  const clave = Object.keys(titulos)
    .filter((k) => path === k || path.startsWith(k + '/'))
    .sort((a, b) => b.length - a.length)[0];
  const [area, seccion] = clave ? titulos[clave] : ['Panel', ''];
  return (
    <div className="flex min-w-0 items-center gap-2 text-sm">
      <span className="hidden text-zinc-500 sm:inline dark:text-zinc-400">{area}</span>
      {seccion && <span className="hidden text-zinc-300 sm:inline dark:text-zinc-600">/</span>}
      <span className="truncate font-medium text-zinc-900 dark:text-white">{seccion || area}</span>
    </div>
  );
}

/** Menú lateral deslizable para pantallas chicas. Recibe el menú ya renderizado. */
export function MenuMovil({ children }: { children: React.ReactNode }) {
  const [abierto, setAbierto] = useState(false);
  const path = usePathname();
  useEffect(() => setAbierto(false), [path]);
  useEffect(() => {
    document.body.style.overflow = abierto ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [abierto]);
  return (
    <>
      <button type="button" className="btn-icono -ml-2 lg:hidden" onClick={() => setAbierto(true)} aria-label="Abrir menú">
        <Menu className="size-5" />
      </button>
      <div className={`fixed inset-0 z-40 lg:hidden ${abierto ? '' : 'pointer-events-none'}`} aria-hidden={!abierto}>
        <div onClick={() => setAbierto(false)}
          className={`absolute inset-0 bg-zinc-950/60 backdrop-blur-sm transition-opacity duration-300 ${abierto ? 'opacity-100' : 'opacity-0'}`} />
        <div className={`absolute inset-y-0 left-0 flex w-72 max-w-[85vw] transform flex-col bg-zinc-950 shadow-2xl transition-transform duration-300 ${abierto ? 'translate-x-0' : '-translate-x-full'}`}>
          <button type="button" onClick={() => setAbierto(false)} aria-label="Cerrar menú"
            className="absolute right-3 top-4 z-10 grid size-8 place-items-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white">
            <X className="size-5" />
          </button>
          {children}
        </div>
      </div>
    </>
  );
}

/**
 * Contrae / expande el menú lateral (pantallas grandes). Cambia el atributo data-menu del
 * contenedor del panel: el ancho del menú y del contenido se resuelven con CSS.
 */
export function BotonMenu() {
  const alternar = (e: React.MouseEvent<HTMLButtonElement>) => {
    const raiz = e.currentTarget.closest<HTMLElement>('[data-menu]');
    if (!raiz) return;
    const colapsado = raiz.dataset.menu !== 'colapsado';
    raiz.dataset.menu = colapsado ? 'colapsado' : 'abierto';
    document.cookie = `${COOKIE_MENU}=${colapsado ? 'colapsado' : 'abierto'}; path=/; max-age=31536000; samesite=lax`;
  };
  return (
    <button type="button" onClick={alternar} className="btn-icono -ml-2 hidden lg:grid" title="Contraer o expandir el menú" aria-label="Contraer o expandir el menú">
      <PanelLeftClose className="size-[18px] group-data-[menu=colapsado]/panel:hidden" />
      <PanelLeftOpen className="hidden size-[18px] group-data-[menu=colapsado]/panel:block" />
    </button>
  );
}
