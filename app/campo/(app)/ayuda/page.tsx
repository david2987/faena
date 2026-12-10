import { AsistenteSoporte } from '@/components/AsistenteSoporte';
import { requirePerfil } from '@/lib/auth';

export const metadata = { title: 'Ayuda' };

export default async function AyudaCampo() {
  const perfil = await requirePerfil('campo');
  const p = perfil.permisos;
  const sugerencias = [
    '¿Por qué mi fichaje quedó observado?',
    p.has('pedidos.crear') && '¿Cómo pido materiales?',
    p.has('recibos.firmar') && '¿Cómo firmo mi recibo?',
    '¿Cómo activo las notificaciones?',
  ].filter(Boolean) as string[];
  return (
    <div className="space-y-3">
      <h1 className="text-xl">Ayuda</h1>
      <AsistenteSoporte sugerencias={sugerencias} />
    </div>
  );
}
