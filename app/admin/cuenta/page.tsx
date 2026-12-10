import { KeyRound } from 'lucide-react';
import { DobleFactor } from '@/components/DobleFactor';
import { Encabezado, TituloTarjeta } from '@/components/ui';
import { requireAdminPlataforma } from '@/lib/plataforma';
import { createClient } from '@/lib/supabase/server';

export const metadata = { title: 'Mi cuenta · Administración' };

export default async function CuentaAdmin() {
  const admin = await requireAdminPlataforma();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const activo = (user?.factors ?? []).some((f) => f.status === 'verified');
  return (
    <div className="max-w-3xl">
      <Encabezado titulo="Mi cuenta" descripcion={admin.email} />
      <section className="card">
        <TituloTarjeta titulo="Autenticación de doble factor" descripcion="Muy recomendada: esta cuenta administra todas las empresas" icono={KeyRound} />
        <DobleFactor activo={activo} exigido={false} />
      </section>
    </div>
  );
}
