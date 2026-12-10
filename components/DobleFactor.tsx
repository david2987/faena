'use client';
import { ShieldCheck, ShieldOff } from 'lucide-react';
import { useState, useTransition } from 'react';
import { confirmarDobleFactor, desactivarDobleFactor, iniciarDobleFactor, type AltaFactor } from '@/app/panel/cuenta/actions';
import { FormAccion } from './FormAccion';
import { Aviso, Badge } from './ui';

/** Activar / desactivar la autenticación de doble factor (app de códigos TOTP). */
export function DobleFactor({ activo, exigido }: { activo: boolean; exigido: boolean }) {
  const [alta, setAlta] = useState<AltaFactor | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();

  if (activo) {
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-2"><ShieldCheck className="size-5 text-marca-600 dark:text-marca-400" /><Badge tono="verde" punto>Activado</Badge></div>
        <p className="muted text-sm">Cada vez que ingreses con tu contraseña te vamos a pedir el código de tu app de autenticación.</p>
        {exigido ? (
          <p className="muted text-sm">Tu empresa exige el doble factor para el personal de oficina: no se puede desactivar.</p>
        ) : (
          <details>
            <summary className="enlace cursor-pointer text-sm">Desactivar</summary>
            <FormAccion accion={desactivarDobleFactor} boton="Desactivar doble factor" botonClase="btn-peligro" className="mt-3 flex flex-wrap items-start gap-2">
              <input name="codigo" inputMode="numeric" autoComplete="one-time-code" required placeholder="Código actual" className="input max-w-40 font-mono" />
            </FormAccion>
          </details>
        )}
      </div>
    );
  }

  if (!alta) {
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-2"><ShieldOff className="size-5 text-zinc-400" /><Badge tono={exigido ? 'rojo' : 'gris'}>{exigido ? 'Obligatorio: falta activarlo' : 'Desactivado'}</Badge></div>
        <p className="muted text-sm">
          Además de la contraseña, al ingresar vas a tener que poner un código que genera tu celular
          (Google Authenticator, Microsoft Authenticator, Authy, 1Password…). Así nadie entra con tu contraseña sola.
        </p>
        {error && <Aviso tono="error">{error}</Aviso>}
        <button type="button" className="btn-primario" disabled={pendiente}
          onClick={() => iniciar(async () => {
            setError(null);
            const r = await iniciarDobleFactor();
            if (r.ok && r.data) setAlta(r.data); else if (!r.ok) setError(r.error);
          })}>
          {pendiente ? 'Preparando…' : 'Activar doble factor'}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        <li>Abrí tu app de autenticación y elegí agregar una cuenta.</li>
        <li>Escaneá este código QR (o cargá la clave a mano).</li>
        <li>Escribí el código de 6 dígitos que te muestra la app.</li>
      </ol>
      <div className="flex flex-wrap items-center gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={alta.qr} alt="Código QR para la app de autenticación" className="size-44 rounded-xl bg-white p-2 ring-1 ring-zinc-200" />
        <div className="min-w-0 text-sm">
          <div className="muted text-xs">Clave para cargar a mano</div>
          <code className="block break-all rounded-lg bg-zinc-100 px-2 py-1 font-mono text-xs dark:bg-zinc-800">{alta.secreto}</code>
        </div>
      </div>
      <FormAccion accion={confirmarDobleFactor} boton="Confirmar y activar" className="flex flex-wrap items-start gap-2">
        <input type="hidden" name="factor_id" value={alta.factorId} />
        <input name="codigo" inputMode="numeric" autoComplete="one-time-code" required autoFocus placeholder="123 456"
          className="input max-w-40 text-center font-mono tracking-widest" />
      </FormAccion>
      <button type="button" className="enlace text-sm" onClick={() => setAlta(null)}>Cancelar</button>
    </div>
  );
}
