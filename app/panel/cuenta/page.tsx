import { Bell, KeyRound } from 'lucide-react';
import { DobleFactor } from '@/components/DobleFactor';
import { PreferenciasAviso } from '@/components/PreferenciasAviso';
import { Aviso, Encabezado, TituloTarjeta } from '@/components/ui';
import { requirePerfil } from '@/lib/auth';
import { getPreferenciasAviso } from '@/lib/cuenta';

export const metadata = { title: 'Mi cuenta' };

export default async function MiCuenta({ searchParams }: { searchParams: Promise<{ exigido?: string }> }) {
  const perfil = await requirePerfil('panel');
  const sp = await searchParams;
  const exigido = !!perfil.empresa.config.exigir_2fa && perfil.rol.superficie === 'panel';
  const pref = await getPreferenciasAviso(perfil);
  return (
    <div className="max-w-3xl">
      <Encabezado titulo="Mi cuenta" descripcion={`${perfil.nombre} · ${perfil.email ?? ''} · ${perfil.rol.nombre}`} />
      {sp.exigido && !perfil.mfa && (
        <div className="mb-4"><Aviso tono="error">{perfil.empresa.nombre} exige la autenticación de doble factor. Activala para seguir usando el panel.</Aviso></div>
      )}
      <div className="space-y-4">
        <section className="card">
          <TituloTarjeta titulo="Autenticación de doble factor" descripcion="Un código del celular además de la contraseña" icono={KeyRound} />
          <DobleFactor activo={perfil.mfa} exigido={exigido} />
        </section>
        <section className="card">
          <TituloTarjeta titulo="Avisos" descripcion="Los avisos de la campana también pueden llegarte al celular o a la compu" icono={Bell} />
          <PreferenciasAviso {...pref} />
        </section>
      </div>
    </div>
  );
}
