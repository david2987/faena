'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Camara } from '@/components/Camara';
import { evaluarGeocerca, formatearDistancia, sitioMasCercano, type SitioGeo } from '@/lib/domain/geo';
import { MOTIVOS_FICHAJE } from '@/lib/formato';
import { enviarOEncolar, nuevoIdLocal } from '@/lib/offline';

type Tipo = 'entrada' | 'salida' | 'pausa_inicio' | 'pausa_fin';
interface Sitio extends SitioGeo { id: string; nombre: string }

const ETIQUETA: Record<Tipo, string> = { entrada: 'Marcar entrada', salida: 'Marcar salida', pausa_inicio: 'Iniciar pausa', pausa_fin: 'Terminar pausa' };

export function Fichar({ ultimo, sitioTurno, sitios, empresaId, precisionMax, exigirSelfie }: {
  ultimo: Tipo | null; sitioTurno: Sitio | null; sitios: Sitio[]; empresaId: string; precisionMax: number; exigirSelfie: boolean;
}) {
  const router = useRouter();
  const [tipo, setTipo] = useState<Tipo | null>(null);
  const [paso, setPaso] = useState<'gps' | 'selfie' | 'confirmar' | 'enviando' | 'listo'>('gps');
  const [pos, setPos] = useState<GeolocationPosition | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [selfie, setSelfie] = useState<Blob | null>(null);
  const [resultado, setResultado] = useState<{ estado: string; motivos?: string[]; distancia_m?: number; sitio?: string; encolado?: boolean; error?: string } | null>(null);
  const watch = useRef<number | null>(null);

  const acciones: Tipo[] = ultimo === 'entrada' || ultimo === 'pausa_fin' ? ['pausa_inicio', 'salida'] : ultimo === 'pausa_inicio' ? ['pausa_fin', 'salida'] : ['entrada'];

  useEffect(() => {
    if (!tipo || paso !== 'gps') return;
    if (!navigator.geolocation) { setGpsError('Este dispositivo no tiene GPS disponible'); return; }
    watch.current = navigator.geolocation.watchPosition(setPos, (e) => setGpsError(e.code === 1 ? 'Permití el acceso a la ubicación para fichar' : 'No se pudo obtener la ubicación'), { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
    return () => { if (watch.current != null) navigator.geolocation.clearWatch(watch.current); };
  }, [tipo, paso]);

  const objetivo = useMemo(() => {
    if (sitioTurno) return sitioTurno;
    return pos ? sitioMasCercano(sitios, pos.coords.latitude, pos.coords.longitude) : null;
  }, [sitioTurno, sitios, pos]);
  const geo = pos && objetivo ? evaluarGeocerca(objetivo, pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy, precisionMax) : null;
  const url = useMemo(() => (selfie ? URL.createObjectURL(selfie) : null), [selfie]);

  function reiniciar() {
    setTipo(null); setPaso('gps'); setPos(null); setSelfie(null); setResultado(null); setGpsError(null);
  }

  async function confirmar() {
    if (!tipo || !pos) return;
    setPaso('enviando');
    const op = {
      id: nuevoIdLocal(), tipo: 'fichaje' as const, creada: new Date().toISOString(), intentos: 0,
      payload: { tipo, lat: pos.coords.latitude, lng: pos.coords.longitude, precision: pos.coords.accuracy },
      archivos: (selfie ? { selfie } : {}) as Record<string, Blob>,
    };
    try {
      const r = await enviarOEncolar(op, empresaId);
      if (r.encolado) {
        window.dispatchEvent(new Event('jornix:cola'));
        setResultado({ estado: 'encolado', encolado: true });
      } else setResultado(r.data as never);
    } catch (e) {
      setResultado({ estado: 'error', error: String((e as Error)?.message ?? e) });
    }
    setPaso('listo');
    router.refresh();
  }

  if (!tipo) {
    return (
      <div className="grid gap-3">
        {acciones.map((a) => (
          <button key={a} onClick={() => setTipo(a)} className={`${a === 'salida' || a === 'entrada' ? 'btn-primario' : 'btn-secundario'} py-5 text-lg`}>{ETIQUETA[a]}</button>
        ))}
      </div>
    );
  }

  return (
    <div className="card space-y-4">
      <div className="flex items-center justify-between"><h2>{ETIQUETA[tipo]}</h2><button onClick={reiniciar} className="text-sm text-zinc-500">Cancelar</button></div>

      {paso === 'gps' && (
        <div className="space-y-3">
          {gpsError ? <p className="text-sm text-red-600">{gpsError}</p> : !pos ? <p className="muted">Buscando tu ubicación…</p> : (
            <>
              <div className={`rounded-lg p-3 text-sm ${geo?.dentro ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' : 'bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200'}`}>
                {objetivo ? (geo?.dentro ? <>✓ Estás dentro de <strong>{objetivo.nombre}</strong></> : <>✗ Estás a {formatearDistancia(geo!.distanciaM)} de <strong>{objetivo.nombre}</strong> (radio {objetivo.radio_m} m)</>) : 'No hay sitios cargados'}
                <div className="mt-1 text-xs">Precisión del GPS ±{Math.round(pos.coords.accuracy)} m {geo && !geo.precisionOk && '· baja precisión: esperá unos segundos al aire libre'}</div>
              </div>
              <button className="btn-primario w-full py-3" onClick={() => { if (watch.current != null) navigator.geolocation.clearWatch(watch.current); setPaso(exigirSelfie ? 'selfie' : 'confirmar'); }}>
                Continuar
              </button>
              <p className="muted text-xs">La validación final la hace el servidor. La hora la pone el servidor, no el teléfono.</p>
            </>
          )}
        </div>
      )}

      {paso === 'selfie' && <Camara frontal onCaptura={(b) => { setSelfie(b); setPaso('confirmar'); }} />}

      {paso === 'confirmar' && (
        <div className="space-y-3">
          {url && <img src={url} alt="Selfie" className="mx-auto h-48 w-48 -scale-x-100 rounded-full object-cover" />}
          <button className="btn-primario w-full py-4 text-lg" onClick={confirmar}>Confirmar {tipo.replace('_', ' ')}</button>
          {exigirSelfie && <button className="btn-secundario w-full" onClick={() => setPaso('selfie')}>Repetir foto</button>}
        </div>
      )}

      {paso === 'enviando' && <p className="muted">Enviando…</p>}

      {paso === 'listo' && resultado && (
        <div className="space-y-3 text-center">
          {resultado.encolado ? (
            <div className="rounded-lg bg-amber-50 p-4 text-amber-900 dark:bg-amber-950 dark:text-amber-200">📶 Sin señal: quedó guardado en el teléfono con la hora real. Se envía solo al volver la conexión.</div>
          ) : resultado.estado === 'error' ? (
            <div className="rounded-lg bg-red-50 p-4 text-red-800">{resultado.error}</div>
          ) : (
            <div className={`rounded-lg p-4 ${resultado.estado === 'valido' || resultado.estado === 'duplicado' ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200' : resultado.estado === 'observado' ? 'bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200' : 'bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200'}`}>
              <div className="text-2xl">{resultado.estado === 'rechazado' ? '✗' : '✓'}</div>
              <div className="font-semibold">{resultado.estado === 'valido' ? 'Fichaje válido' : resultado.estado === 'observado' ? 'Registrado con observación' : resultado.estado === 'duplicado' ? 'Ya estaba registrado' : 'Fichaje rechazado'}</div>
              {resultado.sitio && <div className="text-sm">{resultado.sitio}{resultado.distancia_m != null ? ` · a ${formatearDistancia(resultado.distancia_m)}` : ''}</div>}
              {(resultado.motivos ?? []).length > 0 && <div className="mt-1 text-sm">{resultado.motivos!.map((m) => MOTIVOS_FICHAJE[m] ?? m).join(' · ')}</div>}
            </div>
          )}
          <button className="btn-secundario w-full" onClick={reiniciar}>Listo</button>
        </div>
      )}
    </div>
  );
}
