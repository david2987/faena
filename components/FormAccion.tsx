'use client';
import { useActionState, useEffect, useRef } from 'react';
import type { Resultado } from '@/lib/auth';

type Accion = (prev: Resultado<unknown> | null, fd: FormData) => Promise<Resultado<unknown>>;

/** Formulario que invoca una Server Action y muestra el resultado. */
export function FormAccion({
  accion, children, className, boton = 'Guardar', resetear = false, confirmar, botonClase = 'btn-primario',
}: {
  accion: Accion; children?: React.ReactNode; className?: string; boton?: string | null;
  resetear?: boolean; confirmar?: string; botonClase?: string;
}) {
  const [estado, ejecutar, pendiente] = useActionState(accion, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (estado?.ok && resetear) ref.current?.reset();
  }, [estado, resetear]);
  return (
    <form
      ref={ref}
      action={ejecutar}
      className={className ?? 'space-y-3'}
      onSubmit={(e) => {
        if (confirmar && !window.confirm(confirmar)) e.preventDefault();
      }}
    >
      {children}
      {estado && !estado.ok && <p className="text-sm text-red-600">{estado.error}</p>}
      {estado?.ok && estado.mensaje && <p className="text-sm text-marca-600">{estado.mensaje}</p>}
      {boton && (
        <button type="submit" className={botonClase} disabled={pendiente}>
          {pendiente ? 'Procesando…' : boton}
        </button>
      )}
    </form>
  );
}
