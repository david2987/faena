import { AsistenteSoporte } from '@/components/AsistenteSoporte';
import { Encabezado } from '@/components/ui';
import { requirePerfil } from '@/lib/auth';
import { esRutaInterna } from '@/lib/formato';

export const metadata = { title: 'Ayuda y soporte' };

export default async function Ayuda({ searchParams }: { searchParams: Promise<{ desde?: string }> }) {
  const perfil = await requirePerfil('panel');
  const sp = await searchParams;
  const p = perfil.permisos;
  const sugerencias = [
    p.has('cobertura.asignar') && '¿Cómo asigno un cubrefaltas?',
    p.has('prenomina.generar') && '¿Cómo se calculan las horas extra?',
    p.has('pedidos.aprobar') && '¿Qué significa que un pedido esté observado?',
    p.has('asistencia.ver') && '¿Por qué un fichaje queda rechazado?',
    '¿Cómo activo el doble factor?',
    '¿Cómo recibo los avisos en el celular?',
  ].filter(Boolean).slice(0, 4) as string[];
  return (
    <div className="mx-auto max-w-3xl">
      <Encabezado titulo="Ayuda y soporte" eyebrow="Asistente" descripcion="Respuestas al instante sobre cómo usar Jornix." />
      <AsistenteSoporte sugerencias={sugerencias} volverA={esRutaInterna(sp.desde) ? sp.desde : null} />
    </div>
  );
}
