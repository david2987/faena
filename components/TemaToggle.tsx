'use client';
import { Moon, Sun } from 'lucide-react';

/** Alterna modo claro/oscuro; la preferencia queda guardada en el dispositivo. */
export function TemaToggle({ className = 'btn-icono' }: { className?: string }) {
  return (
    <button
      type="button"
      className={className}
      title="Modo claro / oscuro"
      aria-label="Cambiar entre modo claro y oscuro"
      onClick={() => {
        const oscuro = document.documentElement.classList.toggle('dark');
        localStorage.setItem('tema', oscuro ? 'oscuro' : 'claro');
      }}
    >
      <Sun className="size-[18px] dark:hidden" />
      <Moon className="hidden size-[18px] dark:block" />
    </button>
  );
}
