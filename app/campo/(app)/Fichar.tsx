'use client';
import { CheckCircle2, Coffee, Loader2, LogIn, LogOut, MapPin, Play, RotateCcw, WifiOff, XCircle, AlertTriangle, type LucideIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Camara } from '@/components/Camara';
import { evaluarGeocerca, formatearDistancia, sitioMasCercano, type SitioGeo } from '@/lib/domain/geo';
import { MOTIVOS_FICHAJE } from '@/lib/formato';
import { enviarOEncolar, nuevoIdLocal } from '@/lib/offline';

type Tipo = 'entrada' | 'salida' | 'pausa_inicio' | 'pausa_fin';
interface Sitio extends SitioGeo { id: string; nombre: string }

const ETIQUETA: Record<Tipo, string> = { entrada: 'Marcar entrada', salida: 'Marcar salida', pausa_inicio: 'Iniciar pausa', pausa_fin: 'Terminar pausa' };
const ICONO: Record<Tipo, LucideIcon> = { entrada: LogIn, salida: LogOut, pausa_inicio: Coffee, pausa_fin: Play };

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
        {acciones.map((a) => {
          const Icono = ICONO[a];
          const principal = a === 'salida' || a === 'entrada';
          return (
            <button key={a} onClick={() => setTipo(a)}
              className={`group relative flex items-center gap-4 overflow-hidden rounded-2xl p-4 text-left transition active:scale-[0.99] ${principal
                ? 'bg-gradient-to-br from-marca-500 to-marca-700 text-white shadow-marca'
                : 'bg-white text-zinc-900 shadow-suave ring-1 ring-zinc-200 dark:bg-zinc-900 dark:text-white dark:ring-white/10'}`}>
              <span className={`grid size-12 shrink-0 place-items-center rounded-xl ${principal ? 'bg-white/15 ring-1 ring-inset ring-white/20' : 'bg-marca-50 text-marca-600 dark:bg-marca-400/10 dark:text-marca-300'}`}>
                <Icono className="size-6" />
              </span>
              <span className="flex-1">
                <span className="block text-lg font-semibold">{ETIQUETA[a]}</span>
                <span className={`block text-xs ${principal ? 'text-marca-50/80' : 'text-zinc-500 dark:text-zinc-400'}`}>Con ubicación{exigirSelfie ? ' y selfie' : ''} · hora del servidor</span>
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="card space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-lg bg-marca-50 text-marca-600 dark:bg-marca-400/10 dark:text-marca-300">{(() => { const I = ICONO[tipo]; return <I className="size-5" />; })()}</span>
          <h2>{ETIQUETA[tipo]}</h2>
        </div>
        <button onClick={reiniciar} className="btn-fantasma btn-chico">Cancelar</button>
      </div>
      <Pasos paso={paso} selfie={exigirSelfie} />

      {paso === 'gps' && (
        <div className="space-y-3">
          {gpsError ? <p className="flex items-center gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300"><XCircle className="size-4 shrink-0" />{gpsError}</p> : !pos ? (
            <div className="flex flex-col items-center gap-3 py-6 text-sm text-zinc-500">
              <span className="relative grid size-14 place-items-center rounded-full bg-marca-50 text-marca-600 dark:bg-marca-400/10 dark:text-marca-300">
                <span className="absolute inset-0 animate-ping rounded-full bg-marca-400/30" /><MapPin className="relative size-6" />
              </span>
              Buscando tu ubicación…
            </div>
          ) : (
            <>
              <div className={`rounded-xl p-3 text-sm ring-1 ring-inset ${geo?.dentro ? 'bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-200 dark:ring-emerald-500/20' : 'bg-red-50 text-red-800 ring-red-200 dark:bg-red-500/10 dark:text-red-200 dark:ring-red-500/20'}`}>
                <div className="flex items-start gap-2">
                  {geo?.dentro ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> : <XCircle className="mt-0.5 size-4 shrink-0" />}
                  <span>{objetivo ? (geo?.dentro ? <>Estás dentro de <strong>{objetivo.nombre}</strong></> : <>Estás a {formatearDistancia(geo!.distanciaM)} de <strong>{objetivo.nombre}</strong> (radio {objetivo.radio_m} m)</>) : 'No hay sitios cargados'}</span>
                </div>
                <div className="mt-1 pl-6 text-xs opacity-80">Precisión del GPS ±{Math.round(pos.coords.accuracy)} m {geo && !geo.precisionOk && '· baja precisión: esperá unos segundos al aire libre'}</div>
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
          {url && <img src={url} alt="Selfie" className="mx-auto h-48 w-48 -scale-x-100 rounded-full object-cover ring-4 ring-marca-500/30" />}
          <button className="btn-primario w-full py-4 text-lg" onClick={confirmar}>Confirmar {tipo.replace('_', ' ')}</button>
          {exigirSelfie && <button className="btn-secundario w-full" onClick={() => setPaso('selfie')}>Repetir foto</button>}
        </div>
      )}

      {paso === 'enviando' && <p className="flex items-center justify-center gap-2 py-6 text-sm text-zinc-500"><Loader2 className="size-5 animate-spin text-marca-600" />Enviando…</p>}

      {paso === 'listo' && resultado && (
        <div className="space-y-3 text-center">
          {resultado.encolado ? (
            <div className="flex flex-col items-center gap-2 rounded-2xl bg-amber-50 p-5 text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
              <WifiOff className="size-8" />
              <div className="font-semibold">Guardado sin señal</div>
              <div className="text-sm">Quedó en el teléfono con la hora real. Se envía solo al volver la conexión.</div>
            </div>
          ) : resultado.estado === 'error' ? (
            <div className="flex flex-col items-center gap-2 rounded-2xl bg-red-50 p-5 text-red-800 dark:bg-red-500/10 dark:text-red-200"><XCircle className="size-8" />{resultado.error}</div>
          ) : (
            <div className={`flex flex-col items-center gap-1 rounded-2xl p-5 ${resultado.estado === 'valido' || resultado.estado === 'duplicado' ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200' : resultado.estado === 'observado' ? 'bg-amber-50 text-amber-900 dark:bg-amber-500/10 dark:text-amber-200' : 'bg-red-50 text-red-800 dark:bg-red-500/10 dark:text-red-200'}`}>
              <span className="mb-1 animate-aparecer">{resultado.estado === 'rechazado' ? <XCircle className="size-12" /> : resultado.estado === 'observado' ? <AlertTriangle className="size-12" /> : <CheckCircle2 className="size-12" />}</span>
              <div className="font-semibold">{resultado.estado === 'valido' ? 'Fichaje válido' : resultado.estado === 'observado' ? 'Registrado con observación' : resultado.estado === 'duplicado' ? 'Ya estaba registrado' : 'Fichaje rechazado'}</div>
              {resultado.sitio && <div className="text-sm">{resultado.sitio}{resultado.distancia_m != null ? ` · a ${formatearDistancia(resultado.distancia_m)}` : ''}</div>}
              {(resultado.motivos ?? []).length > 0 && <div className="mt-1 text-sm">{resultado.motivos!.map((m) => MOTIVOS_FICHAJE[m] ?? m).join(' · ')}</div>}
            </div>
          )}
          <button className="btn-secundario w-full" onClick={reiniciar}><RotateCcw className="size-4" />Listo</button>
        </div>
      )}
    </div>
  );
}

const PASOS = [['gps', 'Ubicación'], ['selfie', 'Selfie'], ['confirmar', 'Confirmar']] as const;

function Pasos({ paso, selfie }: { paso: string; selfie: boolean }) {
  const lista = PASOS.filter(([p]) => selfie || p !== 'selfie');
  const actual = paso === 'enviando' || paso === 'listo' ? lista.length : lista.findIndex(([p]) => p === paso);
  return (
    <ol className="flex gap-1.5">
      {lista.map(([p, n], i) => (
        <li key={p} className="flex-1">
          <div className={`h-1 rounded-full ${i <= actual ? 'bg-marca-500' : 'bg-zinc-200 dark:bg-zinc-800'}`} />
          <div className={`mt-1 text-[11px] ${i === actual ? 'font-medium text-zinc-900 dark:text-white' : 'text-zinc-400'}`}>{n}</div>
        </li>
      ))}
    </ol>
  );
}
