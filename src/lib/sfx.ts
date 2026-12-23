"use client";

import { getProceduralTrackAudioUrl } from "./proceduralAudio";

const isIOS =
  typeof navigator !== "undefined" &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && (navigator.maxTouchPoints || 0) > 1));
// Safari de Mac (y la web app agregada al Dock): pasar el audio por Web Audio puede dejarlo mudo
// (el motor queda "suspendido" o bloquea audio de otro dominio). Ahí el audio sale directo, como en iPhone.
const isSafariWebKit =
  typeof navigator !== "undefined" && /Safari\//.test(navigator.userAgent) && !/Chrome|Chromium|CriOS|Edg|OPR|Firefox/.test(navigator.userAgent);

// iPhone / Safari: el tema sale directo por el <audio>. Ahí NO se toca Web Audio mientras suena:
// reanudar el motor en segundo plano falla ("Failed to start the audio device") y le corta el audio al tema.
const needsWebAudio = !isIOS && !isSafariWebKit;

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      if (ctx && needsWebAudio && ctx.state === "suspended" && virtualPlaying) {
        ctx.resume().catch(() => {});
      }
      // pausado y con la app a la vista: soltar el audio para que otra app pueda sonar
      if (!virtualPlaying) setAudioSessionType("ambient");
    }
  });
}

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let muted = false;
let volume = 0.85;

let beatTimer: number | null = null;
let currentAudioEl: HTMLAudioElement | null = null;
// Un ÚNICO <audio> reutilizado para todos los tracks: en iOS un elemento nuevo no puede arrancar
// sin un toque del usuario (en segundo plano no hay toque) y el widget del Control Center queda
// atado al elemento viejo. Cambiando solo el `src` sigue sonando y sigue el autoplay.
let reusableAudioEl: HTMLAudioElement | null = null;
let endedCallback: (() => void) | null = null;
/** 0,1 s de silencio (8 bits, 44,1 kHz) para desbloquear el audio en iOS dentro del toque */
const SILENT_WAV = "data:audio/wav;base64,UklGRl4RAABXQVZFZm10IBAAAAABAAEARKwAAESsAAABAAgAZGF0YToRAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIA=";
let mediaSourceNode: MediaElementAudioSourceNode | null = null;
let analyserNode: AnalyserNode | null = null;
let subFilterNode: BiquadFilterNode | null = null;
let subAnalyserNode: AnalyserNode | null = null;
let freqData: Uint8Array<ArrayBuffer> | null = null;
let subTimeData: Float32Array<ArrayBuffer> | null = null;
const connectedElements = new WeakSet<HTMLAudioElement>();

let beatEnergy = 0;
let subBassEnergy = 0;
let highHatEnergy = 0;
let eightOhEightEnergy = 0;
let subFloor = 0.04;
let endedConsumed = false;

/** Evento `ended` real del <audio>: funciona aunque iOS congele los timers en segundo plano */
// ==================== WAV con respaldo en MP3 ====================
// Si suena el WAV (máxima calidad) y la conexión no da (se traba cargando más de unos segundos),
// se pasa solo al MP3 320 en el mismo punto del tema.
const losslessFallback = new Map<string, string>();
const losslessFailed = new Set<string>();
/** ¿Este WAV ya se trabó? (entonces seguir con el MP3 hasta recargar) */
export function isLosslessBlocked(hqUrl: string) {
  return losslessFailed.has(hqUrl);
}
let stallTimer: ReturnType<typeof setTimeout> | null = null;
export function setLosslessFallback(hqUrl: string, mp3Url: string) {
  if (hqUrl && mp3Url && hqUrl !== mp3Url) losslessFallback.set(hqUrl, mp3Url);
}
function clearStall() {
  if (stallTimer) clearTimeout(stallTimer);
  stallTimer = null;
}
function armStall(el: HTMLAudioElement, ms: number) {
  const fb = losslessFallback.get(el.src);
  if (!fb) return;
  clearStall();
  stallTimer = setTimeout(() => {
    stallTimer = null;
    if ((ms > 0 && el.readyState >= 3) || !losslessFallback.has(el.src)) return; // ya carga bien (o ya no es el WAV)
    const t = el.currentTime || 0;
    const wasPlaying = !el.paused;
    losslessFailed.add(el.src);
    losslessFallback.delete(el.src);
    // la conexión no da para WAV: el resto de la sesión, MP3 320 (si no, se traba de nuevo en el próximo)
    (globalThis as { __tbLosslessOff?: boolean }).__tbLosslessOff = true;
    el.src = fb;
    const resume = () => {
      try {
        el.currentTime = t;
      } catch {}
      if (wasPlaying || el.autoplay) el.play().catch(() => {});
    };
    el.addEventListener("loadedmetadata", resume, { once: true });
    el.load();
    el.play().catch(() => {});
  }, ms);
}
// trabas cortitas pero seguidas (el "se traba a cada rato") también cuentan
let stallTimes: number[] = [];
let wasPlayingOnce = false;
let lastSeekAt = 0;
function watchLossless(el: HTMLAudioElement) {
  el.addEventListener("seeking", () => (lastSeekAt = performance.now()));
  const onWait = () => {
    if (!losslessFallback.get(el.src)) return;
    const afterSeek = performance.now() - lastSeekAt < 1500; // adelantar con la barra no es una traba de red
    if (wasPlayingOnce && !afterSeek) {
      const now = performance.now();
      stallTimes = stallTimes.filter((t) => now - t < 60000);
      stallTimes.push(now);
      // 2 trabas en menos de un minuto, o 2 s sin poder seguir sonando → MP3
      armStall(el, stallTimes.length >= 2 ? 0 : 2000);
    } else {
      armStall(el, 5000);
    }
  };
  el.addEventListener("waiting", onWait);
  el.addEventListener("stalled", onWait);
  el.addEventListener("playing", () => (wasPlayingOnce = true));
  el.addEventListener("loadstart", () => {
    wasPlayingOnce = false;
    stallTimes = [];
  });
  el.addEventListener("loadstart", () => armStall(el, 7000)); // arranque: si en 7 s no puede sonar, MP3
  el.addEventListener("playing", clearStall);
  el.addEventListener("canplaythrough", clearStall);
}

// ==================== SESIÓN DE AUDIO (iPhone): no cortar Spotify por un "tap" ====================
// "ambient": los sonidos de la interfaz suenan sin cortar la música de otras apps.
// "playback": cuando de verdad das play a un tema (toma el audio y sigue con el celu bloqueado).
type SessionType = "ambient" | "playback" | "play-and-record";
function applySessionType(type: SessionType) {
  try {
    const a = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (a && a.type !== type) a.type = type;
  } catch {}
}
// Mientras otra pantalla maneja su propio audio (el grabador de videos), el reproductor NO toca la sesión:
// si la pasaba a "ambient", con el celu en silencio el tema del grabador sonaba "mudo".
let sessionLock: Exclude<SessionType, "ambient"> | null = null;
function setAudioSessionType(type: "ambient" | "playback") {
  applySessionType(sessionLock || type);
}
/** El grabador toma la sesión de audio ("playback", o "play-and-record" con el micrófono); null la suelta */
export function lockAudioSession(type: Exclude<SessionType, "ambient"> | null) {
  sessionLock = type;
  if (type) applySessionType(type);
  else applySessionType(virtualPlaying ? "playback" : "ambient");
}
if (typeof navigator !== "undefined") setAudioSessionType("ambient");

// ==================== SIGUIENTE TEMA "CARGADO" (segundo plano) ====================
// Con el celu bloqueado, el sistema congela la página apenas se corta el audio: si al terminar un tema
// hubiera que ir a buscar el siguiente, recién arrancaría al volver a abrir la app. Por eso la app deja
// cargado el link del siguiente y acá se cambia EN EL MISMO evento "ended", sin esperar a nadie.
let nextUpUrl: string | null = null;
let advancedNatively = false;
export function setNextUp(url: string | null) {
  nextUpUrl = url && /^(https?:|blob:)/.test(url) ? url : null;
}

// ==================== FIN "TRABADO" (iPhone) ====================
// Safari a veces calcula mal la duración de un MP3: el audio se termina de verdad un poco antes y nunca
// llega el evento "ended" (queda clavado en 2:01 / 2:01). Si estamos a <2 s del final y el audio se frena
// o deja de avanzar, se da por terminado.
let lastMoveTime = -1;
let lastMoveAt = 0;
function nearEnd(el: HTMLAudioElement) {
  return Number.isFinite(el.duration) && el.duration > 3 && el.currentTime >= el.duration - 2;
}
function watchStuckEnd(el: HTMLAudioElement) {
  const check = () => {
    if (virtualPlaying && !endedConsumed && nearEnd(el)) handleAudioElEnded();
  };
  el.addEventListener("waiting", () => setTimeout(check, 1200));
  el.addEventListener("stalled", () => setTimeout(check, 1200));
  // Reloj propio: en los últimos 2 s se agenda una revisión para cuando el tema ya tendría que haber
  // terminado. Si "ended" no llegó (pasa con el celu bloqueado), se da por terminado igual.
  let endTimer: ReturnType<typeof setTimeout> | null = null;
  el.addEventListener("timeupdate", () => {
    if (endTimer || !virtualPlaying || endedConsumed || !isRealSrc(el) || !nearEnd(el)) return;
    const src = el.src;
    const left = Math.max(0, el.duration - el.currentTime) / (el.playbackRate || 1);
    endTimer = setTimeout(() => {
      endTimer = null;
      if (!virtualPlaying || endedConsumed || el.src !== src || !nearEnd(el)) return;
      if (!el.ended && !el.paused && el.readyState < 3) return; // está cargando el final: esperar
      handleAudioElEnded();
    }, left * 1000 + 900);
  });
  el.addEventListener("pause", () => {
    // pausa que no pedimos (la hace el sistema al quedarse sin audio al final)
    if (virtualPlaying) check();
  });
}

// ==================== LO QUE HACE EL SISTEMA (no la app) ====================
// Una llamada, Siri, otra app que toma el audio, desenchufar los auriculares: el sistema pausa (y a veces
// reanuda) el <audio> por su cuenta. La app se entera acá, así el botón de play y el widget de la pantalla
// de bloqueo siempre dicen la verdad y "play" vuelve a sonar al primer toque.
let externalStateCb: ((playing: boolean) => void) | null = null;
let primeMuted = false;
let retryCount = 0;
let lastBpm = 120;
let waitTimer: ReturnType<typeof setTimeout> | null = null;
function isRealSrc(el: HTMLAudioElement) {
  return Boolean(el.src) && el.src !== SILENT_WAV;
}
function markExternallyPaused(el: HTMLAudioElement) {
  if (!virtualPlaying) return;
  virtualPlaying = false;
  lastProgressTick = 0;
  if (!Number.isNaN(el.currentTime)) virtualCurrentSec = el.currentTime;
  if (beatTimer !== null) {
    clearInterval(beatTimer);
    beatTimer = null;
  }
  // la sesión queda en "playback": así el play de la pantalla de bloqueo puede retomar
  externalStateCb?.(false);
}
/** Volver a cargar el mismo archivo en el mismo punto (se cortó la red, cambió de wifi a datos, etc.) */
function reloadAtPosition(el: HTMLAudioElement) {
  const src = el.src;
  const t = el.currentTime || virtualCurrentSec || 0;
  retryCount += 1;
  const resume = () => {
    if (el.src !== src) return;
    try {
      if (t > 0) el.currentTime = t;
    } catch {}
    if (virtualPlaying) el.play().catch(() => {});
  };
  el.addEventListener("loadedmetadata", resume, { once: true });
  try {
    el.src = src;
    el.load();
  } catch {}
  if (virtualPlaying) el.play().catch(() => {});
}
function watchSystem(el: HTMLAudioElement) {
  el.addEventListener("pause", () => {
    if (!virtualPlaying || !isRealSrc(el) || el.ended || nearEnd(el)) return;
    const src = el.src;
    setTimeout(() => {
      if (el.paused && virtualPlaying && el.src === src && !el.ended) markExternallyPaused(el);
    }, 250);
  });
  el.addEventListener("play", () => {
    if (virtualPlaying || primeMuted || !isRealSrc(el) || el !== currentAudioEl) return;
    // el sistema lo reanudó solo (terminó la llamada, volvieron los auriculares)
    virtualPlaying = true;
    endedConsumed = false;
    lastProgressTick = performance.now();
    holdSession();
    startBeat(lastBpm, 0, false);
    externalStateCb?.(true);
  });
  // Error de carga o de red: WAV → MP3 al toque; si no, reintentar en el mismo punto
  el.addEventListener("error", () => {
    if (!isRealSrc(el)) return;
    if (losslessFallback.has(el.src)) {
      armStall(el, 0);
      return;
    }
    if (!virtualPlaying) return;
    if (retryCount >= 3) {
      markExternallyPaused(el);
      return;
    }
    const src = el.src;
    setTimeout(() => {
      if (virtualPlaying && el.src === src) reloadAtPosition(el);
    }, 600 + retryCount * 1200);
  });
  // Quedó "cargando" y no arranca más (típico al cambiar de red): recargar en el mismo punto
  const clearWait = () => {
    if (waitTimer) clearTimeout(waitTimer);
    waitTimer = null;
  };
  const onWait = () => {
    if (!virtualPlaying || !isRealSrc(el) || losslessFallback.has(el.src) || waitTimer) return;
    const src = el.src;
    const at = el.currentTime;
    waitTimer = setTimeout(() => {
      waitTimer = null;
      if (!virtualPlaying || el.src !== src || el.paused) return;
      if (el.currentTime !== at || el.readyState >= 3 || retryCount >= 3) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) return; // sin red: esperar al "online"
      reloadAtPosition(el);
    }, 9000);
  };
  el.addEventListener("waiting", onWait);
  el.addEventListener("stalled", onWait);
  el.addEventListener("playing", () => {
    clearWait();
  });
  el.addEventListener("timeupdate", () => {
    if (waitTimer && !el.paused && el.readyState >= 3) clearWait();
  });
  el.addEventListener("loadstart", clearWait);
  if (typeof window !== "undefined") {
    window.addEventListener("online", () => {
      if (virtualPlaying && isRealSrc(el) && !el.paused && el.readyState < 3 && el === currentAudioEl) {
        retryCount = 0;
        reloadAtPosition(el);
      }
    });
  }
}

function ensureAudioEl(): HTMLAudioElement {
  if (!reusableAudioEl) {
    reusableAudioEl = new Audio();
    reusableAudioEl.crossOrigin = "anonymous";
    reusableAudioEl.setAttribute("playsinline", "true");
    reusableAudioEl.setAttribute("webkit-playsinline", "true");
    reusableAudioEl.preload = "auto";
    reusableAudioEl.addEventListener("ended", handleAudioElEnded);
    watchLossless(reusableAudioEl);
    watchStuckEnd(reusableAudioEl);
    watchSystem(reusableAudioEl);
  }
  return reusableAudioEl;
}

/** play() con aviso: si el navegador no deja arrancar (sin toque), la app queda en pausa de verdad */
function safePlay(el: HTMLAudioElement) {
  const src = el.src;
  const pr = el.play();
  if (pr && typeof pr.catch === "function") {
    pr.catch((err: unknown) => {
      const name = (err as { name?: string } | null)?.name;
      if (name === "NotAllowedError" && el.src === src && el.paused) markExternallyPaused(el);
    });
  }
}

let sessionIdleTimer: ReturnType<typeof setTimeout> | null = null;
/** Al pausar: soltar el audio para otras apps, pero no con el celu bloqueado (ahí hay que poder retomar) */
function releaseSessionSoon() {
  if (sessionIdleTimer) clearTimeout(sessionIdleTimer);
  sessionIdleTimer = setTimeout(() => {
    sessionIdleTimer = null;
    if (!virtualPlaying && typeof document !== "undefined" && document.visibilityState === "visible") {
      setAudioSessionType("ambient");
    }
  }, 15000);
}
function holdSession() {
  if (sessionIdleTimer) clearTimeout(sessionIdleTimer);
  sessionIdleTimer = null;
  setAudioSessionType("playback");
}

function handleAudioElEnded() {
  if (reusableAudioEl && reusableAudioEl.src === SILENT_WAV) return; // terminó el silencio de desbloqueo
  if (endedConsumed) return;
  endedConsumed = true;
  const el = reusableAudioEl;
  if (el && nextUpUrl && el.src !== nextUpUrl) {
    // cambio instantáneo al siguiente (la app después solo actualiza la pantalla)
    el.src = nextUpUrl;
    nextUpUrl = null;
    advancedNatively = true;
    retryCount = 0;
    virtualCurrentSec = 0;
    lastProgressTick = performance.now();
    el.play().catch(() => {});
    endedCallback?.();
    // si la app no lo adoptó (no debería pasar), que el próximo play no herede la marca
    advancedNatively = false;
    return;
  }
  virtualPlaying = false;
  if (beatTimer !== null) {
    clearInterval(beatTimer);
    beatTimer = null;
  }
  bridgeSilence(el);
  endedCallback?.();
}

// Puente de silencio: si el siguiente no estaba cargado, la app tarda un instante en conseguir su link.
// Con el celu bloqueado, en ese hueco sin audio el sistema congela la página y el tema nuevo recién
// arranca al desbloquear. Un silencio en loop mantiene el audio "vivo" hasta que la app ponga el siguiente
// (o lo corta sola si al final no había nada más para sonar).
let bridgeTimer: ReturnType<typeof setTimeout> | null = null;
function bridgeSilence(el: HTMLAudioElement | null) {
  if (!el || typeof document === "undefined" || document.visibilityState === "visible") return;
  try {
    el.src = SILENT_WAV;
    el.loop = true;
    el.play().catch(() => {});
  } catch {}
  if (bridgeTimer) clearTimeout(bridgeTimer);
  bridgeTimer = setTimeout(() => {
    bridgeTimer = null;
    if (el.src === SILENT_WAV && !virtualPlaying) {
      el.loop = false;
      el.pause();
    }
  }, 30000);
}

// Seguimiento de progreso para canciones con o sin audio subido
let virtualCurrentSec = 0;
let virtualDurationSec = 174;
let virtualPlaying = false;
let lastProgressTick = 0;
let playbackRate = 1.0;
let currentPitchSemitones = 0;
let currentTempoMultiplier = 1.0;

function applyAudioPlaybackRateAndPitch() {
  const pitchRatio = Math.pow(2, currentPitchSemitones / 12);
  const totalRate = Math.max(0.3, Math.min(2.5, currentTempoMultiplier * pitchRatio));
  playbackRate = currentTempoMultiplier;

  if (currentAudioEl) {
    if (Math.abs(currentPitchSemitones) > 0.05) {
      // Varispeed pitch shift en tiempo real
      try {
        (currentAudioEl as unknown as { preservesPitch?: boolean }).preservesPitch = false;
        (currentAudioEl as unknown as { mozPreservesPitch?: boolean }).mozPreservesPitch = false;
        (currentAudioEl as unknown as { webkitPreservesPitch?: boolean }).webkitPreservesPitch = false;
      } catch {}
      currentAudioEl.playbackRate = totalRate;
    } else {
      // Solo cambio de tempo sin alterar el pitch
      try {
        (currentAudioEl as unknown as { preservesPitch?: boolean }).preservesPitch = true;
        (currentAudioEl as unknown as { mozPreservesPitch?: boolean }).mozPreservesPitch = true;
        (currentAudioEl as unknown as { webkitPreservesPitch?: boolean }).webkitPreservesPitch = true;
      } catch {}
      currentAudioEl.playbackRate = Math.max(0.5, Math.min(2.0, currentTempoMultiplier));
    }
  }
}

function ac(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AudioCtx();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : volume * 0.35;
    master.connect(ctx.destination);

    analyserNode = ctx.createAnalyser();
    analyserNode.fftSize = 2048;
    analyserNode.smoothingTimeConstant = 0.35;
    freqData = new Uint8Array(analyserNode.frequencyBinCount);

    // Filtro pasa-bajos dedicado exclusivamente a la banda de 808 (30Hz – 92Hz)
    subFilterNode = ctx.createBiquadFilter();
    subFilterNode.type = "lowpass";
    subFilterNode.frequency.value = 88;
    subFilterNode.Q.value = 1.4;

    subAnalyserNode = ctx.createAnalyser();
    subAnalyserNode.fftSize = 1024;
    subAnalyserNode.smoothingTimeConstant = 0.2;
    subTimeData = new Float32Array(subAnalyserNode.fftSize);

    subFilterNode.connect(subAnalyserNode);

    // Buffer corto de ruido rosa suave para textura táctil de papel/vidrio
    const len = Math.floor(ctx.sampleRate * 0.04);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (last + 0.08 * white) / 1.08;
      last = data[i];
    }
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}

function hapticPulse(..._args: unknown[]) {
  // Ruiditos de interacción UI desactivados por pedido del usuario
  return;
}

function softBrush(..._args: unknown[]) {
  // Ruiditos de interacción UI desactivados por pedido del usuario
  return;
}

/** Pulso del tema (para las animaciones). `synth`: además suena el beat de los demos sin audio */
function startBeat(bpm: number, rootFreq: number, synth: boolean) {
  lastBpm = bpm;
  if (beatTimer !== null) {
    clearInterval(beatTimer);
    beatTimer = null;
  }
  const stepMs = (60 / Math.max(68, Math.min(165, bpm)) / 2) * 1000;
  let step = 0;
  const scale = [1, 1.189, 1.335, 1.498, 1.782];
  const tickStep = () => {
    const audioCtx = synth && !currentAudioEl ? ac() : null;
    const isHeavy808 = step % 16 === 0 || step % 16 === 6 || step % 16 === 10;
    const isGhost808 = step % 16 === 3 || step % 16 === 14;
    const isSnare = step % 8 === 4;
    const isHat = step % 2 === 0 || step % 4 === 3;

    if (isHeavy808 || isGhost808) {
      const hitStrength = isHeavy808 ? (step % 16 === 0 ? 1.0 : 0.88) : 0.62;
      beatEnergy = hitStrength;
      subBassEnergy = hitStrength;
      eightOhEightEnergy = Math.max(eightOhEightEnergy, hitStrength);
      if (!currentAudioEl && synth && audioCtx && master && !muted) {
        const t = audioCtx.currentTime;
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = "sine";
        const glideDur = isHeavy808 ? 0.34 : 0.2;
        o.frequency.setValueAtTime(rootFreq * (isHeavy808 ? 1.05 : 0.85), t);
        o.frequency.exponentialRampToValueAtTime(36, t + glideDur);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.28 * hitStrength, t + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t + glideDur + 0.04);
        o.connect(g).connect(master);
        if (analyserNode) g.connect(analyserNode);
        if (subFilterNode) g.connect(subFilterNode);
        o.start(t);
        o.stop(t + glideDur + 0.05);
      }
    }
    if (isSnare) {
      beatEnergy = Math.max(beatEnergy, 0.72);
      if (!currentAudioEl && synth) softBrush(1100, 0.045, 0.08);
    }
    if (isHat) {
      highHatEnergy = 0.85;
      if (!currentAudioEl && synth) softBrush(4200, 0.015, 0.03);
    }
    if (!currentAudioEl && synth && audioCtx && master && !muted && (step % 4 === 0 || step % 16 === 14)) {
      const ratio = scale[(step / 2) % scale.length | 0];
      const t = audioCtx.currentTime;
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = "triangle";
      o.frequency.setValueAtTime(rootFreq * 2 * ratio, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.055, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
      o.connect(g).connect(master);
      o.start(t);
      o.stop(t + 0.26);
    }
    step = (step + 1) % 16;
  };
  tickStep();
  beatTimer = window.setInterval(tickStep, stepMs);
}

let lastHover = 0;
let lastPress = 0;
let lastTick = 0;

export const sfx = {
  hover() {
    const n = performance.now();
    if (n - lastHover < 45) return;
    lastHover = n;
    softBrush(680, 0.006, 0.045);
  },
  press() {
    const n = performance.now();
    if (n - lastPress < 25) return;
    lastPress = n;
    hapticPulse(92, 30, 0.011, 0.24, 0.085);
  },
  release() {
    hapticPulse(112, 46, 0.007, 0.13, 0.04);
  },
  tap() {
    const n = performance.now();
    if (n - lastPress < 35) return;
    hapticPulse(86, 34, 0.009, 0.2, 0.07);
  },
  tick() {
    const n = performance.now();
    if (n - lastTick < 22) return;
    lastTick = n;
    hapticPulse(105, 48, 0.005, 0.11, 0.045);
  },
  nav() {
    hapticPulse(80, 30, 0.012, 0.24, 0.08);
    setTimeout(() => {
      hapticPulse(108, 44, 0.007, 0.14, 0.04);
    }, 22);
  },
  open() {
    hapticPulse(72, 28, 0.014, 0.25, 0.08);
    setTimeout(() => {
      hapticPulse(98, 42, 0.008, 0.15, 0.045);
    }, 28);
  },
  close() {
    hapticPulse(64, 24, 0.013, 0.2, 0.06);
  },
  drop() {
    hapticPulse(76, 26, 0.016, 0.28, 0.1);
    setTimeout(() => {
      hapticPulse(104, 40, 0.009, 0.18, 0.05);
    }, 32);
  },
  /**
   * "Pup" suave para el pull-to-refresh (ear candy, tipo Twitter pero bajito):
   * burbuja de seno con caída de tono + un brillo arriba, ataque corto y cola de ~0,2 s.
   */
  pop() {
    if (muted) return;
    const c = ac();
    if (!c) return;
    const t = c.currentTime + 0.005;
    const out = c.createGain();
    out.gain.value = 0.16;
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 3200;
    out.connect(lp);
    lp.connect(c.destination);

    const voice = (f0: number, f1: number, peak: number, dur: number, delay = 0) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(f0, t + delay);
      o.frequency.exponentialRampToValueAtTime(f1, t + delay + dur * 0.45);
      g.gain.setValueAtTime(0.0001, t + delay);
      g.gain.exponentialRampToValueAtTime(peak, t + delay + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur);
      o.connect(g);
      g.connect(out);
      o.start(t + delay);
      o.stop(t + delay + dur + 0.02);
    };
    // cuerpo de la burbuja ("p-u")
    voice(620, 1180, 0.9, 0.16);
    // brillo cristalino un toque después ("p")
    voice(1560, 2340, 0.22, 0.12, 0.045);
  },
  play() {
    hapticPulse(88, 34, 0.012, 0.24, 0.08);
  },
  pause() {
    hapticPulse(66, 26, 0.011, 0.2, 0.06);
  },
  setMuted(m: boolean) {
    muted = m;
    if (currentAudioEl) currentAudioEl.muted = m;
    if (master && ctx) {
      master.gain.setValueAtTime(m ? 0 : volume * 0.35, ctx.currentTime);
    }
    if (!m) hapticPulse(84, 34, 0.01, 0.22, 0.07);
  },
  isMuted() {
    return muted;
  },
  setVolume(v: number) {
    volume = Math.max(0, Math.min(1, v));
    if (volume > 0 && muted) {
      muted = false;
      if (currentAudioEl) currentAudioEl.muted = false;
    }
    if (currentAudioEl) {
      currentAudioEl.volume = volume;
    }
    if (master && ctx) {
      master.gain.setValueAtTime(muted ? 0 : volume * 0.35, ctx.currentTime);
    }
  },
  getVolume() {
    return muted ? 0 : volume;
  },
  setPlaybackRate(rate: number) {
    this.setTempoMultiplier(rate);
  },
  getPlaybackRate() {
    return currentTempoMultiplier;
  },
  setPitchSemitones(semitones: number) {
    currentPitchSemitones = Math.max(-12, Math.min(12, semitones));
    applyAudioPlaybackRateAndPitch();
    return currentPitchSemitones;
  },
  getPitchSemitones() {
    return currentPitchSemitones;
  },
  setTempoMultiplier(multiplier: number) {
    currentTempoMultiplier = Math.max(0.5, Math.min(2.0, multiplier));
    applyAudioPlaybackRateAndPitch();
    return currentTempoMultiplier;
  },
  getTempoMultiplier() {
    return currentTempoMultiplier;
  },
  initTrackModifiers(pitchShift = 0, tempoMultiplier = 1.0) {
    currentPitchSemitones = Math.max(-12, Math.min(12, pitchShift));
    currentTempoMultiplier = Math.max(0.5, Math.min(2.0, tempoMultiplier));
    applyAudioPlaybackRateAndPitch();
  },
  seek(sec: number) {
    const clamped = Math.max(0, Math.min(virtualDurationSec, sec));
    virtualCurrentSec = clamped;
    endedConsumed = false;
    lastProgressTick = performance.now();
    if (currentAudioEl && !Number.isNaN(currentAudioEl.duration)) {
      currentAudioEl.currentTime = Math.min(currentAudioEl.duration, clamped);
    }
  },
  seekGroove(sec: number) {
    return this.seek(sec);
  },
  setTrackDuration(durationSec: number) {
    virtualDurationSec = Math.max(15, durationSec || 174);
  },
  /**
   * Llamar SINCRÓNICAMENTE dentro del toque del usuario. iOS solo deja arrancar audio en el mismo
   * instante del gesto: si el play llega después (porque había que buscar la URL del audio), lo bloquea.
   * Acá se "desbloquea" el <audio> único con un silencio; después ese mismo elemento puede cambiar de
   * src y sonar sin gesto (igual que el siguiente track en segundo plano).
   */
  primeAudio() {
    if (typeof window === "undefined") return;
    holdSession();
    if (needsWebAudio) {
      try {
        ac();
      } catch {}
    }
    const el = ensureAudioEl();
    if (!el.paused) return; // ya está sonando: está desbloqueado
    if (!el.src || el.src === SILENT_WAV) el.src = SILENT_WAV;
    else {
      // quedó cargado el tema anterior: desbloquear en silencio (si no, se escucha un pedacito)
      primeMuted = true;
      el.muted = true;
    }
    const pr = el.play();
    if (pr && typeof pr.then === "function") pr.then(() => {}).catch(() => {});
  },
  /** La app se entera cuando el sistema pausa o reanuda el audio por su cuenta */
  setOnExternalState(cb: ((playing: boolean) => void) | null) {
    externalStateCb = cb;
  },
  /** ¿El tema que sigue ya arrancó solo al terminar el anterior? (se consulta una sola vez) */
  takeNativeAdvance() {
    const v = advancedNatively;
    advancedNatively = false;
    return v;
  },
  /** El siguiente ya está sonando (cambio en el mismo "ended"): solo acomodar el estado, sin tocar el audio */
  adoptNativeAdvance(bpm: number, durationSec = 174) {
    virtualDurationSec = Math.max(15, durationSec || 174);
    endedConsumed = false;
    virtualPlaying = true;
    lastProgressTick = performance.now();
    holdSession();
    const el = reusableAudioEl;
    if (el) {
      currentAudioEl = el;
      el.loop = false;
      el.muted = muted;
      el.volume = volume;
      applyAudioPlaybackRateAndPitch();
      if (el.paused && !el.ended) safePlay(el);
    }
    startBeat(bpm, 0, false);
  },
  /** ¿El <audio> está sonando de verdad? */
  isActuallyPlaying() {
    return Boolean(currentAudioEl && !currentAudioEl.paused && isRealSrc(currentAudioEl));
  },
  /** Callback cuando termina el track (evento nativo `ended`) */
  setOnEnded(cb: (() => void) | null) {
    endedCallback = cb;
  },
  getPlaybackState() {
    const now = performance.now();
    if (currentAudioEl && !Number.isNaN(currentAudioEl.duration) && currentAudioEl.duration > 0) {
      // ¿avanza? (si está cerca del final y lleva 1,2 s quieto sonando, el audio ya se terminó)
      const ct = currentAudioEl.currentTime;
      if (ct !== lastMoveTime) {
        lastMoveTime = ct;
        lastMoveAt = now;
      }
      const stuckAtEnd = virtualPlaying && !currentAudioEl.paused && nearEnd(currentAudioEl) && now - lastMoveAt > 1200;
      const rawEnded =
        currentAudioEl.ended ||
        stuckAtEnd ||
        (virtualPlaying &&
          currentAudioEl.duration > 1 &&
          currentAudioEl.currentTime >= currentAudioEl.duration - 0.08);
      const fireEnded = rawEnded && !endedConsumed;
      if (fireEnded) {
        endedConsumed = true;
        virtualPlaying = false;
        if (beatTimer !== null) {
          clearInterval(beatTimer);
          beatTimer = null;
        }
      }
      return {
        currentSec: currentAudioEl.currentTime,
        durationSec: currentAudioEl.duration,
        ended: fireEnded,
      };
    }
    if (virtualPlaying && lastProgressTick > 0) {
      const dt = (now - lastProgressTick) / 1000;
      virtualCurrentSec += dt * playbackRate;
      lastProgressTick = now;
    }
    const rawEnded = virtualPlaying && virtualCurrentSec >= virtualDurationSec;
    const fireEnded = rawEnded && !endedConsumed;
    if (fireEnded) {
      endedConsumed = true;
      virtualPlaying = false;
      virtualCurrentSec = 0;
      if (beatTimer !== null) {
        clearInterval(beatTimer);
        beatTimer = null;
      }
    }
    return {
      currentSec: Math.min(virtualDurationSec, virtualCurrentSec),
      durationSec: virtualDurationSec,
      ended: fireEnded,
    };
  },
  getGrooveProgress() {
    return this.getPlaybackState();
  },
  pauseGroove() {
    releaseSessionSoon(); // pausado: Spotify (u otra app) puede volver a sonar
    if (currentAudioEl && !Number.isNaN(currentAudioEl.currentTime)) {
      virtualCurrentSec = currentAudioEl.currentTime;
      currentAudioEl.pause();
    }
    virtualPlaying = false;
    lastProgressTick = 0;
    if (beatTimer !== null) {
      clearInterval(beatTimer);
      beatTimer = null;
    }
    return virtualCurrentSec;
  },
  resumeGroove(bpm: number, rootFreq: number, customObjectUrl?: string, durationSec = 174) {
    endedConsumed = false;
    return this.startGroove(bpm, rootFreq, customObjectUrl, durationSec, false);
  },
  startGroove(
    bpm: number,
    rootFreq: number,
    customObjectUrl?: string,
    durationSec = 174,
    resetTime = false
  ) {
    virtualDurationSec = Math.max(15, durationSec || 174);
    endedConsumed = false;
    advancedNatively = false;
    holdSession();
    if (resetTime) {
      virtualCurrentSec = 0;
    }

    if (beatTimer !== null) {
      clearInterval(beatTimer);
      beatTimer = null;
    }

    virtualPlaying = true;
    lastProgressTick = performance.now();

    const c = needsWebAudio ? ac() : null;

    const playNativeAudio = (audioUrl: string) => {
      let isSameSrc = false;
      if (currentAudioEl && typeof window !== "undefined") {
        try {
          const resolvedUrl = new URL(audioUrl, window.location.href).href;
          isSameSrc = currentAudioEl.src === resolvedUrl || currentAudioEl.src === audioUrl;
        } catch {
          isSameSrc = currentAudioEl.src === audioUrl;
        }
      }

      if (currentAudioEl && isSameSrc) {
        currentAudioEl.loop = false;
        primeMuted = false;
        currentAudioEl.muted = muted;
        currentAudioEl.volume = volume;
        applyAudioPlaybackRateAndPitch();
        if (resetTime || currentAudioEl.ended) {
          currentAudioEl.currentTime = 0;
        } else if (virtualCurrentSec > 0 && !Number.isNaN(virtualCurrentSec) && currentAudioEl.paused) {
          currentAudioEl.currentTime = virtualCurrentSec;
        }
        if (currentAudioEl.paused) {
          safePlay(currentAudioEl);
        }
      } else {
        if (currentAudioEl) {
          currentAudioEl.pause();
        }
        currentAudioEl = ensureAudioEl();
        retryCount = 0;
        currentAudioEl.src = audioUrl;
        currentAudioEl.loop = false;
        primeMuted = false;
        currentAudioEl.muted = muted;
        currentAudioEl.volume = volume;
        applyAudioPlaybackRateAndPitch();
        if (virtualCurrentSec > 0 && !resetTime) {
          currentAudioEl.currentTime = virtualCurrentSec;
        }
        // En iOS WebKit: NO pasar por createMediaElementSource para evitar que iOS mutee el audio al bloquear pantalla.
        // En desktop/Chrome: conectar para alimentar el analizador FFT de hardware.
        if (c && c.state === "suspended") c.resume().catch(() => {});
        if (!isIOS && !isSafariWebKit && c && analyserNode && !connectedElements.has(currentAudioEl)) {
          try {
            mediaSourceNode = c.createMediaElementSource(currentAudioEl);
            mediaSourceNode.connect(analyserNode);
            if (subFilterNode) {
              mediaSourceNode.connect(subFilterNode);
            }
            analyserNode.connect(c.destination);
            connectedElements.add(currentAudioEl);
          } catch {
            // Fallback si ya estaba conectado
          }
        }
        safePlay(currentAudioEl);
      }
    };

    if (customObjectUrl && typeof window !== "undefined") {
      playNativeAudio(customObjectUrl);
    } else if (typeof window !== "undefined") {
      // Para tracks demo sin archivo de audio subido, generar y reproducir WAV nativo procedural
      void getProceduralTrackAudioUrl(bpm, rootFreq).then((procUrl) => {
        if (procUrl && virtualPlaying) {
          playNativeAudio(procUrl);
        }
      });
    }

    startBeat(bpm, rootFreq, !customObjectUrl);
  },
  stopGroove(reset = true) {
    releaseSessionSoon();
    if (currentAudioEl && !Number.isNaN(currentAudioEl.currentTime)) {
      virtualCurrentSec = currentAudioEl.currentTime;
    }
    virtualPlaying = false;
    lastProgressTick = 0;
    if (beatTimer !== null) {
      clearInterval(beatTimer);
      beatTimer = null;
    }
    if (currentAudioEl) {
      currentAudioEl.pause();
      if (reset) {
        currentAudioEl = null;
      }
    }
    if (reset) {
      virtualCurrentSec = 0;
    }
  },
  sampleReactiveLevels() {
    // Detección de 808 real aislada por filtro pasa-bajos de hardware (< 88Hz) + FFT sub-grave
    if (analyserNode && freqData && currentAudioEl && !currentAudioEl.paused) {
      analyserNode.getByteFrequencyData(freqData);
      const volNorm = Math.max(0.22, muted ? 0.5 : volume);

      // Con fftSize 2048 (~23.4Hz por bin): bins 1, 2, 3 y 4 cubren ~23Hz a ~94Hz (808 puro)
      const b1 = freqData[1] || 0;
      const b2 = freqData[2] || 0;
      const b3 = freqData[3] || 0;
      const b4 = freqData[4] || 0;
      const fftSub = (b1 * 1.15 + b2 * 1.35 + b3 * 1.2 + b4 * 0.7) / (4.4 * 255);

      // Medición de amplitud real en dominio del tiempo después del filtro pasa-bajos de 88Hz
      let subPeak = 0;
      let subRms = 0;
      if (subAnalyserNode && subTimeData) {
        subAnalyserNode.getFloatTimeDomainData(subTimeData);
        let sumSq = 0;
        for (let i = 0; i < subTimeData.length; i++) {
          const s = Math.abs(subTimeData[i]) / volNorm;
          if (s > subPeak) subPeak = s;
          sumSq += s * s;
        }
        subRms = Math.sqrt(sumSq / subTimeData.length);
      }

      // Energía combinada del 808 (pico sub-grave filtrado + energía FFT < 94Hz)
      const combinedSub = Math.max(subPeak * 1.45, subRms * 2.4, fftSub);

      // Piso dinámico lento para detectar tanto el golpe (kick/attack del 808) como el sustain profundo del 808
      subFloor = subFloor * 0.965 + combinedSub * 0.035;
      const transientDelta = Math.max(0, combinedSub - subFloor * 1.04);
      const absoluteBoom = Math.max(0, combinedSub - 0.22);

      const raw808 = Math.min(
        1.25,
        transientDelta * 2.8 + Math.pow(absoluteBoom, 1.35) * 1.35
      );

      eightOhEightEnergy =
        raw808 > eightOhEightEnergy
          ? eightOhEightEnergy * 0.3 + raw808 * 0.7
          : eightOhEightEnergy * 0.82;

      subBassEnergy = Math.max(subBassEnergy * 0.84, Math.min(1, combinedSub));

      const midBin = ((freqData[12] || 0) + (freqData[18] || 0)) * 0.5;
      beatEnergy = Math.max(beatEnergy * 0.86, midBin / 255);
    } else {
      beatEnergy *= 0.88;
      subBassEnergy *= 0.84;
      eightOhEightEnergy *= 0.82;
      highHatEnergy *= 0.85;
    }

    return {
      beat: beatEnergy,
      bass: subBassEnergy,
      hat: highHatEnergy,
      eightOhEight: eightOhEightEnergy,
    };
  },
};
