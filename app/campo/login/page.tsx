import { FormAccion } from '@/components/FormAccion';
import { ingresarCampo } from '../../login/actions';

export const metadata = { title: 'Ingresar · Campo' };

export default function LoginCampo() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-marca-700 p-6">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl dark:bg-zinc-900">
        <div className="mb-6 text-center">
          <div className="text-2xl font-bold text-marca-700 dark:text-marca-500">Jornix</div>
          <div className="muted">Ingresá con tu celular y tu PIN</div>
        </div>
        <FormAccion accion={ingresarCampo} boton="Entrar" botonClase="btn-primario w-full py-3 text-base">
          <div><label>Celular</label><input name="celular" inputMode="tel" autoComplete="tel" required className="input py-3 text-lg" placeholder="11 2345 6789" /></div>
          <div><label>PIN</label><input name="pin" inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="current-password" required className="input py-3 text-center text-2xl tracking-[0.5em]" placeholder="••••••" /></div>
        </FormAccion>
      </div>
    </main>
  );
}
