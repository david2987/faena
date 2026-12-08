'use client';
import { CheckCircle2, Coffee, Loader2, LogIn, LogOut, MapPin, Play, QrCode, RotateCcw, WifiOff, XCircle, AlertTriangle, type LucideIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Camara } from '@/components/Camara';
import { esPausa, pideSelfie, pideUbicacion, type ModoSelfie, type TipoFichaje } from '@/lib/domain/fichaje';
import {
  calidadGps, evaluarGeocerca, formatearDistancia, mejorLectura, pareceUbicacionAproximada, sitioMasCercano, type LecturaGps, type SitioGeo,
} from '@/lib/domain/geo';
import { MOTIVOS_FICHAJE } from '@/lib/formato';
import { enviarOEncolar, nuevoIdLocal } from '@/lib/offline';

type Tipo = TipoFichaje;
export interface Sitio extends SitioGeo { id: string; nombre: string }

const ETIQUETA: Record<Tipo, string> = { entrada: 'Marcar entrada', salida: 'Marcar salida', pausa_inicio: 'Iniciar pausa', pausa_fin: 'Terminar pausa' };
/** Cuánto esperamos a que el GPS afine antes de ofrecer seguir igual. */
const ESPERA_GPS_MS = 20_000;

const ICONO: Record<Tipo, LucideIcon> = { entrada: LogIn, salida: LogOut, pausa_inicio: Coffee, pausa_fin: Play };

/**
 * Fichaje del operario. Entrada: QR + GPS + selfie · Salida: QR + GPS · Pausas: un botón.
 * Con `qr` (se abrió desde el QR pegado en el sitio) el sitio es el del QR.
 * Sin señal se guarda en el teléfono y la oficina lo revisa.
 */
export function Fichar({ ultimo, sitioTurno, sitios, empresaId, precisionMax, selfieModo, exigirQr, qr }: {
  ultimo: Tipo | null; sitioTurno: Sitio | null; sitios: Sitio[]; empresaId: string; precisionMax: number;
  selfieModo: ModoSelfie; exigirQr: boolean; qr?: { token: string; sitio: Sitio } | null;
}) {
  const router = useRouter();
  const [tipo, setTipo] = useState<Tipo | null>(null);
  const [online, setOnline] = useState(true);
  const [paso, setPaso] = useState<'gps' | 'selfie' | 'confirmar' | 'enviando' | 'listo'>('gps');
  const [pos, setPos] = useState<LecturaGps | null>(null);
  const [intento, setIntento] = useState(0);
  const [inicioGps, setInicioGps] = useState(0);
  const [ahora, setAhora] = useState(0);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [selfie, setSelfie] = useState<Blob | null>(null);
  const [resultado, setResultado] = useState<{ estado: string; motivos?: string[]; distancia_m?: number; sitio?: string; encolado?: boolean; error?: string } | null>(null);
  const watch = useRef<number | null>(null);

  const acciones: Tipo[] = ultimo === 'entrada' || ultimo === 'pausa_fin' ? ['pausa_inicio', 'salida'] : ultimo === 'pausa_inicio' ? ['pausa_fin', 'salida'] : ['entrada'];
  const conSelfie = tipo ? pideSelfie(selfieModo, tipo) : false;
  const conUbicacion = tipo ? pideUbicacion(tipo) : false;

  useEffect(() => {
    const act = () => setOnline(navigator.onLine);
    act();
    window.addEventListener('online', act);
    window.addEventListener('offline', act);
    return () => { window.removeEventListener('online', act); window.removeEventListener('offline', act); };
  }, []);

  function iniciar(t: Tipo) {
    setTipo(t);
    setPaso(pideUbicacion(t) ? 'gps' : 'confirmar');
  }

  useEffect(() => {
    if (!tipo || paso !== 'gps') return;
    if (!navigator.geolocation) { setGpsError('Este dispositivo no tiene GPS disponible'); return; }
    const t0 = Date.now();
    setInicioGps(t0);
    setAhora(t0);
    // Nos quedamos con la lectura más precisa: la primera suele ser aproximada (antenas/wifi).
    watch.current = navigator.geolocation.watchPosition(
      (p) => { setGpsError(null); setPos((prev) => mejorLectura(prev, { lat: p.coords.latitude, lng: p.coords.longitude, precision: p.coords.accuracy, t: Date.now() })); },
      (e) => { if (e.code === 1) setGpsError('Permití el acceso a la ubicación para fichar'); else if (e.code !== 3) setGpsError('No se pudo obtener la ubicación'); },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 60000 },
    );
    const reloj = setInterval(() => setAhora(Date.now()), 1000);
    return () => { clearInterval(reloj); if (watch.current != null) navigator.geolocation.clearWatch(watch.current); };
  }, [tipo, paso, intento]);

  const objetivo = useMemo(() => {
    if (qr) return qr.sitio;
    if (sitioTurno) return sitioTurno;
    return pos ? sitioMasCercano(sitios, pos.lat, pos.lng) : null;
  }, [qr, sitioTurno, sitios, pos]);
  const geo = pos && objetivo ? evaluarGeocerca(objetivo, pos.lat, pos.lng, pos.precision, precisionMax) : null;
  const calidad = pos ? calidadGps(pos.precision, precisionMax) : null;
  const esperando = ahora - inicioGps < ESPERA_GPS_MS;
  const segundosRestantes = Math.max(0, Math.ceil((ESPERA_GPS_MS - (ahora - inicioGps)) / 1000));
  const url = useMemo(() => (selfie ? URL.createObjectURL(selfie) : null), [selfie]);

  function reiniciar() {
    setTipo(null); setPaso('gps'); setPos(null); setSelfie(null); setResultado(null); setGpsError(null);
  }

  function seguir() {
    if (watch.current != null) navigator.geolocation.clearWatch(watch.current);
    setPaso(conSelfie ? 'selfie' : 'confirmar');
  }

  async function confirmar() {
    if (!tipo || (conUbicacion && !pos)) return;
    setPaso('enviando');
    const op = {
      id: nuevoIdLocal(), tipo: 'fichaje' as const, creada: new Date().toISOString(), intentos: 0,
      payload: {
        tipo, lat: pos?.lat ?? null, lng: pos?.lng ?? null, precision: pos ? Math.round(pos.precision) : null,
        ...(qr && !esPausa(tipo) ? { qr: qr.token } : {}),
      },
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
    // Con QR obligatorio y señal, entrada/salida se hacen escaneando el QR del sitio
    const pedirQr = exigirQr && !qr && online;
    return (
      <div className="grid gap-3">
        {qr && (
          <div className="flex items-center gap-2 rounded-xl bg-marca-50 px-3 py-2 text-sm text-marca-800 ring-1 ring-inset ring-marca-200 dark:bg-marca-400/10 dark:text-marca-200 dark:ring-marca-400/20">
            <QrCode className="size-4 shrink-0" />QR de <strong>{qr.sitio.nombre}</strong>
          </div>
        )}
        {!online && (
          <div className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-inset ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/20">
            <WifiOff className="mt-0.5 size-4 shrink-0" />Sin señal: podés fichar igual. Se guarda en el teléfono, se envía al volver la señal y queda para revisión de la oficina.
          </div>
        )}
        {acciones.map((a) => {
          const Icono = ICONO[a];
          const principal = a === 'salida' || a === 'entrada';
          if (pedirQr && !esPausa(a)) {
            return (
              <div key={a} className="card space-y-3 text-center">
                <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-marca-50 text-marca-600 dark:bg-marca-400/10 dark:text-marca-300"><QrCode className="size-7" /></span>
                <div>
                  <div className="text-lg font-semibold">{ETIQUETA[a]}</div>
                  <p className="muted text-sm">Escaneá con la cámara del celular el QR pegado en el sitio.</p>
                </div>
                <button onClick={() => iniciar(a)} className="btn-fantasma btn-chico mx-auto">No puedo escanear: marcar sin QR (queda para revisión)</button>
              </div>
            );
          }
          const pide = [!esPausa(a) && (qr ? 'QR' : 'ubicación'), !esPausa(a) && qr && 'ubicación', pideSelfie(selfieModo, a) && 'selfie'].filter(Boolean).join(', ');
          return (
            <button key={a} onClick={() => iniciar(a)}
              className={`group relative flex items-center gap-4 overflow-hidden rounded-2xl p-4 text-left transition active:scale-[0.99] ${principal
                ? 'bg-gradient-to-br from-marca-500 to-marca-700 text-white shadow-marca'
                : 'bg-white text-zinc-900 shadow-suave ring-1 ring-zinc-200 dark:bg-zinc-900 dark:text-white dark:ring-white/10'}`}>
              <span className={`grid size-12 shrink-0 place-items-center rounded-xl ${principal ? 'bg-white/15 ring-1 ring-inset ring-white/20' : 'bg-marca-50 text-marca-600 dark:bg-marca-400/10 dark:text-marca-300'}`}>
                <Icono className="size-6" />
              </span>
              <span className="flex-1">
                <span className="block text-lg font-semibold">{ETIQUETA[a]}</span>
                <span className={`block text-xs ${principal ? 'text-marca-50/80' : 'text-zinc-500 dark:text-zinc-400'}`}>{pide ? `Con ${pide}` : 'Un toque'} · hora del servidor</span>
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
      <Pasos paso={paso} ubicacion={conUbicacion} selfie={conSelfie} />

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
              </div>
              <PrecisionGps precision={pos.precision} maximo={precisionMax} calidad={calidad!} />

              {calidad !== 'mala' ? (
                <button className="btn-primario w-full py-3" onClick={seguir}>Continuar</button>
              ) : esperando ? (
                <p className="flex items-center justify-center gap-2 py-1 text-sm text-zinc-500">
                  <Loader2 className="size-4 animate-spin text-marca-600" />Afinando la ubicación… ({segundosRestantes} s)
                </p>
              ) : (
                <div className="space-y-2">
                  <ConsejosGps aproximada={pareceUbicacionAproximada(pos.precision)} />
                  <button className="btn-secundario w-full" onClick={() => { setPos(null); setIntento((i) => i + 1); }}><RotateCcw className="size-4" />Volver a intentar</button>
                  <button className="btn-fantasma w-full text-sm" onClick={seguir}>Continuar igual (queda para revisión)</button>
                </div>
              )}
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
          {conSelfie && <button className="btn-secundario w-full" onClick={() => setPaso('selfie')}>Repetir foto</button>}
        </div>
      )}

      {paso === 'enviando' && <p className="flex items-center justify-center gap-2 py-6 text-sm text-zinc-500"><Loader2 className="size-5 animate-spin text-marca-600" />Enviando…</p>}

      {paso === 'listo' && resultado && (
        <div className="space-y-3 text-center">
          {resultado.encolado ? (
            <div className="flex flex-col items-center gap-2 rounded-2xl bg-amber-50 p-5 text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
              <WifiOff className="size-8" />
              <div className="font-semibold">Guardado sin señal</div>
              <div className="text-sm">Quedó en el teléfono con la hora real. Se envía solo al volver la conexión y la oficina lo revisa. Tus horas cuentan igual.</div>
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

function Pasos({ paso, ubicacion, selfie }: { paso: string; ubicacion: boolean; selfie: boolean }) {
  const lista = PASOS.filter(([p]) => (selfie || p !== 'selfie') && (ubicacion || p !== 'gps'));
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

/** Barra de precisión: cuánto error tiene la ubicación y cuánto acepta la empresa. */
function PrecisionGps({ precision, maximo, calidad }: { precision: number; maximo: number; calidad: 'buena' | 'aceptable' | 'mala' }) {
  const color = calidad === 'buena' ? 'bg-emerald-500' : calidad === 'aceptable' ? 'bg-amber-500' : 'bg-red-500';
  const texto = calidad === 'buena' ? 'Precisión buena' : calidad === 'aceptable' ? 'Precisión aceptable' : 'Precisión baja';
  const lleno = Math.max(6, Math.min(100, (maximo / Math.max(precision, 1)) * 100));
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium">{texto}</span>
        <span className="tabular-nums text-zinc-500">±{Math.round(precision)} m · máximo ±{maximo} m</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"><div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${lleno}%` }} /></div>
    </div>
  );
}

/** Qué puede hacer el operario cuando el GPS no afina. */
function ConsejosGps({ aproximada }: { aproximada: boolean }) {
  return (
    <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-inset ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/20">
      <div className="mb-1 flex items-center gap-2 font-medium"><AlertTriangle className="size-4 shrink-0" />{aproximada ? 'Tu celular está dando la ubicación aproximada' : 'El GPS no logra la precisión necesaria'}</div>
      <ul className="list-disc space-y-1 pl-5 text-xs">
        {aproximada && <li><strong>iPhone:</strong> Ajustes → Privacidad → Localización → Safari (o el navegador) → activá <strong>Ubicación exacta</strong>.</li>}
        {aproximada && <li><strong>Android:</strong> Ajustes → Ubicación → activá <strong>Precisión de la ubicación de Google</strong>, y en el permiso del navegador elegí <strong>Precisa</strong>.</li>}
        <li>Encendé el <strong>Wi-Fi</strong> aunque no te conectes: ayuda mucho adentro de edificios.</li>
        <li>Acercate a una ventana o salí unos pasos al aire libre y volvé a intentar.</li>
        <li>Desactivá el ahorro de batería mientras fichás.</li>
      </ul>
    </div>
  );
}
