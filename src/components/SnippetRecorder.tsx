"use client";

/**
 * GRABADOR DE VIDEOS CON EL TEMA ("Grabarme")
 * Cámara del celu + fragmento del tema + visualizer encima → un MP4 vertical (1080×1920) para historias/reels.
 * Todo pasa en el dispositivo: la cámara y el visualizer se dibujan en un <canvas> que se graba con MediaRecorder,
 * y el audio sale directo del archivo del tema (no del micrófono), así queda limpio.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Track } from "@/lib/mock";
import { supabase } from "@/lib/supabase";
import { lockAudioSession } from "@/lib/sfx";
import "./snippet-recorder.css";

// Formato: vertical 1080×1920 (celu: historias/reels) u horizontal 1920×1080 (compu)
type Orient = "v" | "h";
const DIMS: Record<Orient, { W: number; H: number }> = { v: { W: 1080, H: 1920 }, h: { W: 1920, H: 1080 } };
/** ¿Celu/tablet? (pantalla táctil chica) → vertical; compu → horizontal */
function defaultOrient(): Orient {
  if (typeof window === "undefined") return "v";
  const coarse = window.matchMedia?.("(pointer: coarse)").matches;
  const small = Math.min(window.screen?.width || 9999, window.screen?.height || 9999) < 820;
  const ua = navigator.userAgent || "";
  const mobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  return (coarse && small) || mobileUa ? "v" : "h";
}
const MIN_LEN = 5;
const MAX_LEN = 60; // lo máximo de una historia de Instagram
const BINS = 140;

type Phase = "loading" | "error" | "setup" | "countdown" | "recording" | "rendering" | "review";
/** "corrido" = una sola toma · "clips" = 3–8 tomas cortas que se pegan en los golpes (808 / claps) */
type Mode = "corrido" | "clips";
/** Cada clip es una toma del fragmento entero. offset = segundo del clip en el que arranca el fragmento */
type Clip = { url: string; offset: number; mirror: boolean };
const MIN_CLIPS = 3;
const MAX_CLIPS = 8;
/** Ritmo de los cortes: cada cuántos segundos (aprox.) se cambia de toma */
type Pace = "lento" | "medio" | "rapido";
const PACE_SEC: Record<Pace, number> = { lento: 4, medio: 2.5, rapido: 1.5 };
const PACE_LABEL: Record<Pace, string> = { lento: "Lento", medio: "Medio", rapido: "Rápido" };
type Facing = "user" | "environment";
type Result = { url: string; blob: Blob; ext: string; type: string };

const fmt = (s: number) => {
  const t = Math.max(0, Math.round(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

/** Trae un archivo de nuestro almacenamiento: directo, y si el navegador no deja (CORS), por /api/media en partes */
async function fetchMedia(url: string): Promise<Blob> {
  if (url.startsWith("blob:") || url.startsWith("data:")) return (await fetch(url)).blob();
  try {
    const r = await fetch(url, { mode: "cors" });
    if (r.ok) return await r.blob();
  } catch {
    /* sigue con el pasamanos */
  }
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("login");
  const CHUNK = 3_900_000;
  const parts: BlobPart[] = [];
  let type = "";
  let from = 0;
  let total = Infinity;
  while (from < total) {
    const r = await fetch(`/api/media?u=${encodeURIComponent(url)}`, {
      headers: { authorization: `Bearer ${token}`, "x-range": `bytes=${from}-${from + CHUNK - 1}` },
    });
    if (!r.ok) throw new Error(`media ${r.status}`);
    type = type || r.headers.get("content-type") || "";
    const buf = await r.arrayBuffer();
    parts.push(buf);
    const m = /\/(\d+)$/.exec(r.headers.get("x-content-range") || "");
    total = m ? Number(m[1]) : from + buf.byteLength; // sin content-range: vino todo junto
    from += buf.byteLength;
    if (!buf.byteLength) break;
  }
  return new Blob(parts, { type });
}

/**
 * Dónde cortar: se filtra el fragmento en graves (808/bombo) y en la zona de los claps, se mide la energía
 * cada 10 ms y se buscan los golpes (subidas bruscas). Para cada corte ideal (partes iguales) se elige el
 * golpe más fuerte cerca, así cada clip arranca en un golpe.
 */
type Onsets = { a: number; env: Float32Array };
async function findCuts(buf: AudioBuffer, a: number, b: number, n: number, onEnv?: (o: Onsets) => void): Promise<number[]> {
  const len = b - a;
  const even = Array.from({ length: n + 1 }, (_, k) => a + (k * len) / n);
  try {
    const sr = 22050;
    const OAC = window.OfflineAudioContext || (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
    const off = new OAC(2, Math.max(1, Math.ceil(len * sr)), sr);
    const src = off.createBufferSource();
    src.buffer = buf;
    const low = off.createBiquadFilter();
    low.type = "lowpass";
    low.frequency.value = 140;
    const clap = off.createBiquadFilter();
    clap.type = "bandpass";
    clap.frequency.value = 2400;
    clap.Q.value = 0.8;
    const merge = off.createChannelMerger(2);
    src.connect(low);
    src.connect(clap);
    low.connect(merge, 0, 0);
    clap.connect(merge, 0, 1);
    merge.connect(off.destination);
    src.start(0, a, len);
    const out = await off.startRendering();
    const hop = Math.round(sr / 100);
    const frames = Math.floor(out.length / hop);
    const onsetOf = (ch: Float32Array) => {
      const e = new Float32Array(frames);
      let maxE = 1e-9;
      for (let f = 0; f < frames; f++) {
        let sum = 0;
        for (let j = f * hop; j < (f + 1) * hop; j++) sum += ch[j] * ch[j];
        e[f] = sum / hop;
        if (e[f] > maxE) maxE = e[f];
      }
      const o = new Float32Array(frames);
      let maxO = 1e-9;
      for (let f = 3; f < frames; f++) {
        const prev = (e[f - 1] + e[f - 2] + e[f - 3]) / 3;
        const rise = Math.log(e[f] + 1e-7) - Math.log(prev + 1e-7);
        o[f] = rise > 0 ? rise * Math.sqrt(e[f] / maxE) : 0; // golpes fuertes pesan más que ruiditos
        if (o[f] > maxO) maxO = o[f];
      }
      for (let f = 0; f < frames; f++) o[f] /= maxO;
      return o;
    };
    const lo = onsetOf(out.getChannelData(0));
    const hi = onsetOf(out.getChannelData(1));
    const comb = new Float32Array(frames);
    for (let f = 0; f < frames; f++) comb[f] = lo[f] + 0.85 * hi[f];
    onEnv?.({ a, env: comb });
    const seg = len / n;
    const cuts = [a];
    for (let k = 1; k < n; k++) {
      const ideal = k * seg;
      const win = seg * 0.32;
      let best = ideal;
      let bestScore = -1;
      const f0 = Math.max(0, Math.floor((ideal - win) * 100));
      const f1 = Math.min(frames - 1, Math.ceil((ideal + win) * 100));
      for (let f = f0; f <= f1; f++) {
        const t = f / 100;
        const score = comb[f] * (1 - (0.35 * Math.abs(t - ideal)) / win);
        if (score > bestScore) {
          bestScore = score;
          best = t;
        }
      }
      const prev = cuts[cuts.length - 1] - a;
      const t = bestScore > 0.08 ? Math.max(best, prev + 0.6) : ideal;
      cuts.push(a + Math.min(t, len - 0.6));
    }
    cuts.push(b);
    return cuts;
  } catch {
    return even;
  }
}

/** Formato para grabar solo la cámara (los clips), sin audio */
/** Orden de las tomas al azar: todas aparecen parejo y nunca la misma dos veces seguidas */
function shuffleAssign(segs: number, takes: number): number[] {
  const out: number[] = [];
  while (out.length < segs) {
    const block = Array.from({ length: takes }, (_, i) => i);
    for (let i = block.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [block[i], block[j]] = [block[j], block[i]];
    }
    if (out.length && block[0] === out[out.length - 1] && takes > 1) [block[0], block[1]] = [block[1], block[0]];
    out.push(...block);
  }
  return out.slice(0, segs);
}
/** Colores de cada toma (en la tira de cortes y en las fichas) */
const TAKE_COLORS = ["#ff453a", "#ffd60a", "#30d158", "#0a84ff", "#bf5af2", "#ff9f0a", "#64d2ff", "#ff375f"];

/** Formato para grabar solo la cámara (los clips), sin audio */
function pickVideoMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const safari = /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent);
  const list = [
    "video/mp4;codecs=avc1.640028",
    "video/mp4;codecs=avc1.42E01E",
    "video/mp4;codecs=avc1",
    ...(safari ? ["video/mp4"] : []),
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm",
  ];
  for (const t of list) {
    try {
      if (MediaRecorder.isTypeSupported(t)) return t;
    } catch {}
  }
  return "";
}

function pickMime(): { type: string; ext: string } {
  if (typeof MediaRecorder === "undefined") return { type: "", ext: "mp4" };
  // MP4 con H.264 + AAC (lo que Instagram y el iPhone aceptan sin vueltas). Un "video/mp4" sin códec
  // solo en Safari: Chrome sin H.264 mete VP9/Opus adentro de un .mp4 y eso Instagram no lo traga.
  const safari = /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent);
  const list = [
    "video/mp4;codecs=avc1.640028,mp4a.40.2",
    "video/mp4;codecs=avc1.4D401F,mp4a.40.2",
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/mp4;codecs=avc1,mp4a",
    ...(safari ? ["video/mp4"] : []),
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  for (const t of list) {
    try {
      if (MediaRecorder.isTypeSupported(t)) return { type: t, ext: t.includes("mp4") ? "mp4" : "webm" };
    } catch {}
  }
  return { type: "", ext: "mp4" };
}

/**
 * ¿En qué segundo del clip grabado arranca el fragmento? Se decodifica el audio del clip (el tema entra en la
 * grabación junto con la cámara) y se busca dónde calzan los golpes del tema. Así el video queda en sincro aunque
 * el celu tarde en arrancar a grabar (antes se suponía un valor fijo y en iPhone quedaba corrido).
 */
async function measureClipOffset(blob: Blob, song: AudioBuffer, segStart: number, ctx: BaseAudioContext): Promise<number | null> {
  try {
    const ab = await blob.arrayBuffer();
    const clip = await new Promise<AudioBuffer>((res, rej) => {
      const p = ctx.decodeAudioData(ab, res, rej);
      if (p && typeof (p as Promise<AudioBuffer>).then === "function") (p as Promise<AudioBuffer>).then(res, rej);
    });
    // golpes (subidas de energía) cada 10 ms
    const onsets = (b: AudioBuffer, from: number, secs: number) => {
      const sr = b.sampleRate;
      const hop = Math.round(sr / 100);
      const ch = b.getChannelData(0);
      const ch2 = b.numberOfChannels > 1 ? b.getChannelData(1) : null;
      const start = Math.floor(from * sr);
      const frames = Math.max(0, Math.min(Math.floor(secs * 100), Math.floor((ch.length - start) / hop)));
      const e = new Float32Array(frames);
      for (let f = 0; f < frames; f++) {
        let sum = 0;
        const j0 = start + f * hop;
        for (let j = j0; j < j0 + hop; j++) {
          const x = ch2 ? (ch[j] + ch2[j]) * 0.5 : ch[j];
          sum += x * x;
        }
        e[f] = Math.log(sum / hop + 1e-9);
      }
      const o = new Float32Array(frames);
      for (let f = 1; f < frames; f++) o[f] = Math.max(0, e[f] - e[f - 1]);
      return o;
    };
    const songLen = Math.min(5, song.duration - segStart);
    const a = onsets(song, segStart, songLen);
    const b = onsets(clip, 0, Math.min(clip.duration, songLen + 2.5));
    const maxLag = Math.min(250, b.length - Math.floor(a.length * 0.6));
    if (a.length < 100 || maxLag < 1) return null;
    const scores = new Float32Array(maxLag + 1);
    let best = 0;
    for (let lag = 0; lag <= maxLag; lag++) {
      let sc = 0;
      const n = Math.min(a.length, b.length - lag);
      for (let f = 0; f < n; f++) sc += a[f] * b[f + lag];
      scores[lag] = sc;
      if (sc > scores[best]) best = lag;
    }
    // que se destaque: el mejor tiene que ganarle claro al mejor de lejos (si no, no se confía)
    let other = 0;
    for (let lag = 0; lag <= maxLag; lag++) if (Math.abs(lag - best) > 6 && scores[lag] > other) other = scores[lag];
    if (!(scores[best] > 0) || scores[best] < other * 1.12) return null;
    return best / 100;
  } catch {
    return null;
  }
}

function ellipsize(ctx: CanvasRenderingContext2D, text: string, max: number) {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export default function SnippetRecorder({
  track,
  coverUrl,
  getAudioUrl,
  onClose,
}: {
  track: Track;
  coverUrl?: string | null;
  getAudioUrl: () => Promise<string | undefined>;
  onClose: () => void;
}) {
  const [orient, setOrient] = useState<Orient>("v");
  useEffect(() => setOrient(defaultOrient()), []);
  const { W, H } = DIMS[orient];
  const [phase, setPhase] = useState<Phase>("loading");
  const [errorMsg, setErrorMsg] = useState("");
  const [camError, setCamError] = useState("");
  const [facing, setFacing] = useState<Facing>("user");
  const [torchSupported, setTorchSupported] = useState(false);
  const [flash, setFlash] = useState(false);
  const [timerSec, setTimerSec] = useState<0 | 3 | 10>(3);
  const [micOn, setMicOn] = useState(false);
  const [count, setCount] = useState(0);
  const [duration, setDuration] = useState(0);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [range, setRange] = useState<[number, number]>([0, 15]);
  const [previewing, setPreviewing] = useState(false);
  const [playhead, setPlayhead] = useState<number | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [saved, setSaved] = useState(false);
  const [canShareFiles, setCanShareFiles] = useState(false);
  const [toast, setToast] = useState("");
  const [mode, setMode] = useState<Mode>("corrido");
  const [clipCount, setClipCount] = useState(4);
  const [pace, setPace] = useState<Pace>("medio");
  const [assign, setAssign] = useState<number[]>([]);
  const assignRef = useRef(assign);
  assignRef.current = assign;
  const [manualCuts, setManualCuts] = useState(false);
  const [autoNonce, setAutoNonce] = useState(0);
  const onsetsRef = useRef<Onsets | null>(null);
  const clipCountRef = useRef(clipCount);
  clipCountRef.current = clipCount;
  const [cuts, setCuts] = useState<number[]>([]);
  const [clips, setClips] = useState<(Clip | null)[]>([]);
  const [clipIdx, setClipIdx] = useState(0);
  const [renderPct, setRenderPct] = useState(0);
  const cutsRef = useRef(cuts);
  cutsRef.current = cuts;
  const clipsRef = useRef(clips);
  clipsRef.current = clips;
  const clipIdxRef = useRef(clipIdx);
  clipIdxRef.current = clipIdx;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  // mientras se arma el video, el canvas dibuja el clip que toca (en vez de la cámara en vivo)
  const srcVideoRef = useRef<{ el: HTMLVideoElement; mirror: boolean } | null>(null);
  const clipBoxRef = useRef<HTMLDivElement | null>(null);
  // alto del panel de abajo (en compu el video se achica para no quedar tapado)
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const [bottomH, setBottomH] = useState(132);
  useEffect(() => {
    const el = bottomRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setBottomH(Math.round(el.getBoundingClientRect().height)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const renderAbortRef = useRef<(() => void) | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const waveRef = useRef<HTMLDivElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const actxRef = useRef<AudioContext | null>(null);
  const bufferRef = useRef<AudioBuffer | null>(null);
  const masterRef = useRef<GainNode | null>(null);
  const recDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const srcRef = useRef<AudioBufferSourceNode | null>(null);
  const segRef = useRef<{ at: number; start: number; len: number } | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordingRef = useRef(false);
  const coverImgRef = useRef<HTMLImageElement | null>(null);
  // logo oficial (mismo origen: no "mancha" el canvas)
  const logoImgRef = useRef<HTMLImageElement | null>(null);
  useEffect(() => {
    const img = new Image();
    img.onload = () => (logoImgRef.current = img);
    img.src = "/brand/logo-el-tablero-white-alpha.png";
  }, []);
  const facingRef = useRef<Facing>("user");
  const barsRef = useRef<Float32Array>(new Float32Array(36));
  const rangeRef = useRef(range);
  rangeRef.current = range;
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const countTimer = useRef<number | null>(null);


  // ---------- audio: el ruteo (motor → parlantes + visualizer + grabación) ----------
  // cámara encendida desde que se armó el motor: en iPhone abrir la cámara puede dejar el motor "sonando mudo"
  const camGenRef = useRef(0);
  const ctxCamGenRef = useRef(-1);
  const buildAudioGraph = useCallback(() => {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const old = actxRef.current;
    const actx = new AC();
    actxRef.current = actx;
    const master = actx.createGain();
    const analyser = actx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.72;
    const recDest = actx.createMediaStreamDestination();
    master.connect(actx.destination);
    master.connect(analyser);
    master.connect(recDest);
    // fuente muda siempre prendida: si no, cuando termina un sonido la salida que se graba deja de mandar
    // datos (Chrome) y la toma nunca arranca
    try {
      const keep = actx.createConstantSource();
      keep.offset.value = 0;
      keep.connect(recDest);
      keep.start();
    } catch {}
    masterRef.current = master;
    analyserRef.current = analyser;
    recDestRef.current = recDest;
    ctxCamGenRef.current = camGenRef.current;
    // micrófono prendido: se vuelve a enchufar al motor nuevo
    const mic = micStreamRef.current;
    if (mic) {
      try {
        const node = actx.createMediaStreamSource(mic);
        node.connect(recDest);
        micNodeRef.current = node;
      } catch {}
    }
    if (old && old !== actx) {
      try {
        srcRef.current?.stop();
      } catch {}
      srcRef.current = null;
      segRef.current = null;
      void old.close().catch(() => {});
    }
    return actx;
  }, []);

  /**
   * Llamar AL TOQUE dentro del toque del usuario (play, grabar, armar). Si el motor de audio quedó parado,
   * "interrumpido" (llamada, otra app, Siri) o de antes de abrir la cámara, se arma uno nuevo en el mismo toque:
   * antes había que salir del grabador y volver a entrar para que se escuche el tema.
   */
  const ensureAudio = useCallback(() => {
    lockAudioSession(micStreamRef.current ? "play-and-record" : "playback");
    let actx = actxRef.current;
    if (!actx) return null;
    const st = actx.state as string;
    const stale = ctxCamGenRef.current !== camGenRef.current;
    const nothingPlaying = !srcRef.current && !recordingRef.current && phaseRef.current !== "rendering";
    if (st === "closed" || st === "interrupted" || (stale && nothingPlaying)) actx = buildAudioGraph();
    if (actx.state !== "running") void actx.resume().catch(() => {});
    return actx;
  }, [buildAudioGraph]);

  // ---------- audio: bajar el tema y decodificarlo ----------
  useEffect(() => {
    let dead = false;
    const actx = buildAudioGraph();
    lockAudioSession("playback");

    (async () => {
      try {
        const url = await getAudioUrl();
        if (!url) throw new Error("Este track no tiene audio cargado.");
        const blob = await fetchMedia(url);
        const ab = await blob.arrayBuffer();
        const buf = await new Promise<AudioBuffer>((res, rej) => {
          const p = actx.decodeAudioData(ab, res, rej);
          if (p && typeof (p as Promise<AudioBuffer>).then === "function") (p as Promise<AudioBuffer>).then(res, rej);
        });
        if (dead) return;
        bufferRef.current = buf;
        // forma de onda (para elegir el fragmento)
        const ch = buf.getChannelData(0);
        const step = Math.floor(ch.length / BINS) || 1;
        const pk: number[] = [];
        for (let i = 0; i < BINS; i++) {
          let m = 0;
          const end = Math.min(ch.length, (i + 1) * step);
          for (let j = i * step; j < end; j += 16) {
            const v = Math.abs(ch[j]);
            if (v > m) m = v;
          }
          pk.push(m);
        }
        const top = Math.max(...pk, 0.0001);
        const norm = pk.map((v) => v / top);
        setPeaks(norm);
        setDuration(buf.duration);
        // por defecto: los 15 s con más energía (suele caer en el estribillo)
        const len = Math.min(15, buf.duration);
        const winBins = Math.max(1, Math.round((len / buf.duration) * BINS));
        let best = 0;
        let bestSum = -1;
        for (let i = 0; i + winBins <= BINS; i++) {
          let s = 0;
          for (let j = i; j < i + winBins; j++) s += norm[j] * norm[j];
          if (s > bestSum) {
            bestSum = s;
            best = i;
          }
        }
        const start = Math.min(buf.duration - len, (best / BINS) * buf.duration);
        setRange([Math.max(0, start), Math.max(0, start) + len]);
        setPhase((p) => (p === "loading" ? "setup" : p));
      } catch (e) {
        if (dead) return;
        setErrorMsg(e instanceof Error && e.message && !/^media|login|Failed/.test(e.message) ? e.message : "No pude cargar el audio del tema. Probá de nuevo en un rato.");
        setPhase("error");
      }
    })();

    // si el sistema corta el motor (llamada, otra app), el próximo toque lo levanta
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      lockAudioSession(micStreamRef.current ? "play-and-record" : "playback");
      const c = actxRef.current;
      if (c && c.state !== "running" && c.state !== "closed") void c.resume().catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      dead = true;
      document.removeEventListener("visibilitychange", onVisible);
      try {
        srcRef.current?.stop();
      } catch {}
      void actxRef.current?.close().catch(() => {});
      void actx.close().catch(() => {});
      lockAudioSession(null);
    };
  }, [getAudioUrl, buildAudioGraph]);

  // ---------- tapa (como blob, así el canvas no queda "manchado" y se puede grabar) ----------
  useEffect(() => {
    if (!coverUrl) return;
    let objUrl = "";
    let dead = false;
    fetchMedia(coverUrl)
      .then((b) => {
        if (dead) return;
        objUrl = URL.createObjectURL(b);
        const img = new Image();
        img.onload = () => !dead && (coverImgRef.current = img);
        img.src = objUrl;
      })
      .catch(() => {});
    return () => {
      dead = true;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [coverUrl]);

  // ---------- cámara ----------
  const stopCamera = useCallback(() => {
    camStreamRef.current?.getTracks().forEach((t) => t.stop());
    camStreamRef.current = null;
  }, []);

  const startCamera = useCallback(
    async (f: Facing) => {
      stopCamera();
      setCamError("");
      setTorchSupported(false);
      if (!navigator.mediaDevices?.getUserMedia) {
        setCamError("Este navegador no deja usar la cámara. Abrí El tablero en Safari o Chrome.");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: f }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
          audio: false,
        });
        camStreamRef.current = stream;
        camGenRef.current += 1;
        facingRef.current = f;
        const v = videoRef.current;
        if (v) {
          v.srcObject = stream;
          await v.play().catch(() => {});
        }
        const vt = stream.getVideoTracks()[0];
        const caps = (vt?.getCapabilities?.() || {}) as { torch?: boolean };
        setTorchSupported(Boolean(caps.torch));
      } catch (e) {
        const name = (e as { name?: string })?.name;
        setCamError(
          name === "NotAllowedError" || name === "SecurityError"
            ? "No tengo permiso para la cámara. Habilitalo en los ajustes del navegador (en iPhone: Ajustes › Safari › Cámara) y volvé a abrir."
            : name === "NotFoundError" || name === "OverconstrainedError"
              ? "No encontré una cámara en este dispositivo."
              : "No pude abrir la cámara. Cerrá otras apps que la estén usando y probá de nuevo."
        );
      }
    },
    [stopCamera]
  );

  useEffect(() => {
    void startCamera("user");
    return () => stopCamera();
  }, [startCamera, stopCamera]);
  // después de armar un video la cámara queda apagada: se prende sola al volver a grabar
  useEffect(() => {
    if (phase === "setup" && !camStreamRef.current) void startCamera(facingRef.current);
  }, [phase, startCamera]);

  // flash: trasera = linterna (si el celu deja); frontal = luz de pantalla
  useEffect(() => {
    const vt = camStreamRef.current?.getVideoTracks()[0];
    if (!vt || facing !== "environment" || !torchSupported) return;
    vt.applyConstraints({ advanced: [{ torch: flash } as MediaTrackConstraintSet] }).catch(() => {});
  }, [flash, facing, torchSupported]);

  const flipCamera = () => {
    const next: Facing = facing === "user" ? "environment" : "user";
    setFacing(next);
    setFlash(false);
    void startCamera(next);
  };

  // ---------- micrófono (opcional: para rapear arriba) ----------
  const toggleMic = async () => {
    const actx = actxRef.current;
    if (!actx) return;
    if (micOn) {
      micNodeRef.current?.disconnect();
      micNodeRef.current = null;
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
      setMicOn(false);
      lockAudioSession("playback");
      return;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false },
      });
      micStreamRef.current = s;
      lockAudioSession("play-and-record");
      const node = (actxRef.current || actx).createMediaStreamSource(s);
      // solo a la grabación (no a los parlantes: si no, acopla)
      if (recDestRef.current) node.connect(recDestRef.current);
      micNodeRef.current = node;
      setMicOn(true);
      flashToast("Micrófono activado · con auriculares queda mejor");
    } catch {
      flashToast("No tengo permiso para el micrófono");
    }
  };

  const flashToast = (t: string) => {
    setToast(t);
    window.setTimeout(() => setToast((cur) => (cur === t ? "" : cur)), 2600);
  };

  // ---------- reproducir un fragmento ----------
  const stopSegment = useCallback(() => {
    const s = srcRef.current;
    srcRef.current = null;
    segRef.current = null;
    if (s) {
      s.onended = null;
      try {
        s.stop();
      } catch {}
    }
  }, []);

  const playSegment = useCallback(
    (start: number, len: number, onEnd?: () => void, atTime?: number) => {
      const actx = actxRef.current;
      const buf = bufferRef.current;
      const master = masterRef.current;
      if (!actx || !buf || !master) return;
      stopSegment();
      const s = actx.createBufferSource();
      s.buffer = buf;
      const g = actx.createGain();
      // fade cortito para que no haga "click" al principio y al final
      const at = atTime ?? actx.currentTime + 0.06;
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(1, at + 0.03);
      g.gain.setValueAtTime(1, at + Math.max(0.05, len - 0.08));
      g.gain.linearRampToValueAtTime(0, at + len);
      s.connect(g);
      g.connect(master);
      s.onended = () => {
        if (srcRef.current !== s) return;
        srcRef.current = null;
        segRef.current = null;
        onEnd?.();
      };
      s.start(at, start, len);
      srcRef.current = s;
      segRef.current = { at, start, len };
    },
    [stopSegment]
  );

  const togglePreview = async () => {
    if (previewing) {
      stopSegment();
      setPreviewing(false);
      return;
    }
    const actx = ensureAudio();
    if (!actx) return;
    await actx.resume().catch(() => {});
    const [a, b] = rangeRef.current;
    setPreviewing(true);
    playSegment(a, b - a, () => setPreviewing(false));
  };

  // ---------- dibujo (lo que se ve = lo que se graba) ----------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    const freq = new Uint8Array(256);
    const font = `-apple-system, "SF Pro Display", "Inter", "Helvetica Neue", Arial, sans-serif`;
    const mono = `"SF Mono", ui-monospace, Menlo, monospace`;

    const P = orient === "v";
    // medidas del diseño según el formato
    const L = P
      ? { pad: 64, brand: 46, tag: 24, brandY: 136, top: 300, grad: 760, barsBase: H - 440, barsH: 190, cy: H - 372, cs: 196, title: 62, artist: 38, prod: 28, prog: H - 108 }
      : { pad: 80, brand: 40, tag: 22, brandY: 118, top: 240, grad: 540, barsBase: H - 292, barsH: 120, cy: H - 250, cs: 150, title: 54, artist: 32, prod: 24, prog: H - 66 };
    barsRef.current = new Float32Array(P ? 36 : 64);

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const ov = srcVideoRef.current;
      const v = ov?.el || videoRef.current;
      const mirror = ov ? ov.mirror : facingRef.current === "user";
      const hasFrame = Boolean(v && v.readyState >= 2 && v.videoWidth);
      // armando: si la toma no tiene cuadro justo ahora, se deja el anterior (antes pintaba negro = parpadeo)
      if (ov && !hasFrame) return;
      ctx.fillStyle = "#050505";
      ctx.fillRect(0, 0, W, H);

      // cámara (cover)
      if (v && hasFrame) {
        const sc = Math.max(W / v.videoWidth, H / v.videoHeight);
        const dw = v.videoWidth * sc;
        const dh = v.videoHeight * sc;
        ctx.save();
        if (mirror) {
          ctx.translate(W, 0);
          ctx.scale(-1, 1); // como un espejo, igual que en la cámara del celu
        }
        ctx.drawImage(v, (W - dw) / 2, (H - dh) / 2, dw, dh);
        ctx.restore();
      }

      // sombras arriba y abajo para que se lea el texto
      let g = ctx.createLinearGradient(0, 0, 0, L.top);
      g.addColorStop(0, "rgba(0,0,0,0.55)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, L.top);
      g = ctx.createLinearGradient(0, H - L.grad, 0, H);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, "rgba(0,0,0,0.82)");
      ctx.fillStyle = g;
      ctx.fillRect(0, H - L.grad, W, L.grad);

      // marca: el logo oficial (SVG blanco), chico y semitransparente
      ctx.textBaseline = "alphabetic";
      const logo = logoImgRef.current;
      if (logo) {
        const lw = P ? 230 : 250;
        const lh = lw * (logo.naturalHeight / logo.naturalWidth || 0.205);
        ctx.globalAlpha = 0.55;
        ctx.drawImage(logo, L.pad, L.brandY - lh, lw, lh);
        ctx.globalAlpha = 1;
      }

      // visualizer: barras con la música (o respirando suave si no suena)
      const an = analyserRef.current;
      const seg = segRef.current;
      const sounding = Boolean(seg && actxRef.current && actxRef.current.currentTime >= seg.at);
      if (an && sounding) an.getByteFrequencyData(freq);
      const bars = barsRef.current;
      const N = bars.length;
      for (let i = 0; i < N; i++) {
        let target: number;
        if (sounding) {
          // escala logarítmica: más barras para graves/medios
          const a = Math.floor(Math.pow(i / N, 1.7) * 150) + 1;
          const b = Math.floor(Math.pow((i + 1) / N, 1.7) * 150) + 2;
          let m = 0;
          for (let k = a; k < b; k++) m = Math.max(m, freq[k]);
          target = Math.pow(m / 255, 1.6);
        } else {
          target = 0.05 + 0.04 * Math.sin(now / 520 + i * 0.5);
        }
        bars[i] += (target - bars[i]) * (target > bars[i] ? 0.55 : 0.18);
      }
      const vx = L.pad;
      const vw = W - L.pad * 2;
      const base = L.barsBase;
      const bw = vw / N;
      for (let i = 0; i < N; i++) {
        const h = 8 + bars[i] * L.barsH;
        ctx.fillStyle = `rgba(255,255,255,${0.55 + bars[i] * 0.45})`;
        roundRect(ctx, vx + i * bw + bw * 0.18, base - h, bw * 0.64, h, Math.min(8, bw * 0.3));
        ctx.fill();
      }

      // tapa + título + artista
      const cy = L.cy;
      const cs = L.cs;
      const cx = L.pad;
      ctx.save();
      roundRect(ctx, cx, cy, cs, cs, cs * 0.13);
      ctx.clip();
      const img = coverImgRef.current;
      if (img) {
        const s2 = Math.max(cs / img.width, cs / img.height);
        ctx.drawImage(img, cx + (cs - img.width * s2) / 2, cy + (cs - img.height * s2) / 2, img.width * s2, img.height * s2);
      } else {
        const cg = ctx.createLinearGradient(cx, cy, cx + cs, cy + cs);
        cg.addColorStop(0, track.c1 || "#333");
        cg.addColorStop(1, track.c2 || "#111");
        ctx.fillStyle = cg;
        ctx.fillRect(cx, cy, cs, cs);
        ctx.fillStyle = "rgba(255,255,255,0.9)";
        ctx.font = `700 ${Math.round(cs * 0.43)}px ${font}`;
        const gl = track.glyph || "♪";
        ctx.fillText(gl, cx + (cs - ctx.measureText(gl).width) / 2, cy + cs / 2 + cs * 0.15);
      }
      ctx.restore();
      const tx = cx + cs + Math.round(cs * 0.17);
      const tw = (P ? W : W * 0.62) - tx - L.pad;
      ctx.fillStyle = "#fff";
      ctx.font = `800 ${L.title}px ${font}`;
      ctx.fillText(ellipsize(ctx, track.title, tw), tx, cy + cs * 0.4);
      ctx.font = `500 ${L.artist}px ${font}`;
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      const who = [track.artist, track.feat].filter(Boolean).join(" feat. ");
      ctx.fillText(ellipsize(ctx, who, tw), tx, cy + cs * 0.67);
      if (track.prod) {
        ctx.font = `500 ${L.prod}px ${mono}`;
        ctx.fillStyle = "rgba(255,255,255,0.6)";
        ctx.fillText(ellipsize(ctx, `prod. ${track.prod}`, tw), tx, cy + cs * 0.92);
      }

      // barra de progreso del fragmento
      ctx.fillStyle = "rgba(255,255,255,0.25)";
      roundRect(ctx, L.pad, L.prog, W - L.pad * 2, 6, 3);
      ctx.fill();
      if (seg && actxRef.current) {
        const p = Math.min(1, Math.max(0, (actxRef.current.currentTime - seg.at) / seg.len));
        ctx.fillStyle = "#fff";
        roundRect(ctx, L.pad, L.prog, (W - L.pad * 2) * p, 6, 3);
        ctx.fill();
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [track, orient, W, H]);

  // cabezal en la forma de onda mientras suena
  useEffect(() => {
    if (!previewing && phase !== "recording") {
      setPlayhead(null);
      return;
    }
    const id = window.setInterval(() => {
      const seg = segRef.current;
      const actx = actxRef.current;
      if (!seg || !actx) return;
      setPlayhead(seg.start + Math.max(0, Math.min(seg.len, actx.currentTime - seg.at)));
    }, 80);
    return () => window.clearInterval(id);
  }, [previewing, phase]);

  // ---------- grabar ----------
  const finishTake = useCallback(() => {
    const rec = recorderRef.current;
    if (!rec || !recordingRef.current) return;
    recordingRef.current = false;
    stopSegment();
    // un instante más para que entre la cola del audio
    window.setTimeout(() => {
      try {
        if (rec.state !== "inactive") rec.stop();
      } catch {}
    }, 150);
  }, [stopSegment]);

  const beginRecording = useCallback(() => {
    const canvas = canvasRef.current;
    const recDest = recDestRef.current;
    if (!canvas || !recDest) return;
    const vStream = (canvas as HTMLCanvasElement & { captureStream: (fps?: number) => MediaStream }).captureStream(30);
    const stream = new MediaStream([...vStream.getVideoTracks(), ...recDest.stream.getAudioTracks()]);
    const mime = pickMime();
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(stream, {
        ...(mime.type ? { mimeType: mime.type } : {}),
        videoBitsPerSecond: 8_000_000,
        audioBitsPerSecond: 192_000,
      });
    } catch {
      try {
        rec = new MediaRecorder(stream);
      } catch {
        setErrorMsg("Este navegador no puede grabar video. Probá con Safari (iPhone) o Chrome (Android).");
        setPhase("error");
        return;
      }
    }
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data && e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      vStream.getTracks().forEach((t) => t.stop());
      const type = rec.mimeType || mime.type || "video/mp4";
      const blob = new Blob(chunks, { type: type.split(";")[0] });
      if (!blob.size) {
        flashToast("No se grabó nada, probá de nuevo");
        setPhase("setup");
        return;
      }
      const ext = type.includes("webm") ? "webm" : "mp4";
      setResult({ url: URL.createObjectURL(blob), blob, ext, type: type.split(";")[0] });
      setSaved(false);
      setPhase("review");
    };
    recorderRef.current = rec;
    recordingRef.current = true;
    rec.start(250);
    setPhase("recording");
    const [a, b] = rangeRef.current;
    playSegment(a, b - a, finishTake);
  }, [playSegment, finishTake]);

  // ---------- MODO CLIPS ----------
  // cortes: al toque partes iguales; después, los golpes reales (808 / claps)
  useEffect(() => {
    if (mode !== "clips" || !duration) return;
    const [a, b] = range;
    // partes: según el ritmo, y al menos una por toma (que todas aparezcan)
    const n = Math.max(clipCount, Math.round((b - a) / PACE_SEC[pace]));
    const even = Array.from({ length: n + 1 }, (_, k) => a + (k * (b - a)) / n);
    setCuts(even);
    setManualCuts(false);
    const buf = bufferRef.current;
    if (!buf) return;
    let dead = false;
    const t = window.setTimeout(() => {
      void findCuts(buf, a, b, n, (o) => (onsetsRef.current = o)).then((c) => !dead && setCuts(c));
    }, 220);
    return () => {
      dead = true;
      window.clearTimeout(t);
    };
  }, [mode, range, clipCount, pace, duration, autoNonce]);

  // orden de las tomas: se sortea cuando cambia la cantidad de partes o de tomas
  const segCount = Math.max(0, cuts.length - 1);
  useEffect(() => {
    if (mode !== "clips" || !segCount) return;
    setAssign(shuffleAssign(segCount, clipCount));
  }, [mode, segCount, clipCount]);

  const resetClips = useCallback(() => {
    clipsRef.current.forEach((c) => c && URL.revokeObjectURL(c.url));
    setClips([]);
    setClipIdx(0);
  }, []);
  /** Cambiar fragmento / cantidad / modo borra los clips grabados: se pregunta antes */
  const okToReset = () => {
    if (!clipsRef.current.some(Boolean)) return true;
    if (!window.confirm("Esto borra los clips que ya grabaste. ¿Seguir?")) return false;
    resetClips();
    return true;
  };

  const clipRecRef = useRef<{ rec: MediaRecorder; cancel: boolean } | null>(null);
  const beginClip = useCallback(
    (i: number) => {
      const cam = camStreamRef.current;
      const actx = actxRef.current;
      const c = cutsRef.current;
      if (!cam || !actx || c.length < 2) {
        flashToast("Necesito la cámara para grabar");
        setPhase("setup");
        return;
      }
      // La toma lleva también el tema (no se usa en el video final): sirve para medir dónde arrancó de verdad
      const recDest = recDestRef.current;
      const songTracks = recDest ? recDest.stream.getAudioTracks() : [];
      const tries: (() => MediaRecorder)[] = [];
      if (songTracks.length) {
        const both = pickMime().type;
        tries.push(() =>
          new MediaRecorder(new MediaStream([...cam.getVideoTracks(), ...songTracks]), {
            ...(both ? { mimeType: both } : {}),
            videoBitsPerSecond: 6_000_000,
            audioBitsPerSecond: 128_000,
          })
        );
      }
      const mime = pickVideoMime();
      tries.push(() => new MediaRecorder(new MediaStream(cam.getVideoTracks()), { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 6_000_000 }));
      tries.push(() => new MediaRecorder(new MediaStream(cam.getVideoTracks())));
      let rec: MediaRecorder | null = null;
      for (const make of tries) {
        try {
          rec = make();
          break;
        } catch {}
      }
      if (!rec) {
        setErrorMsg("Este navegador no puede grabar video. Probá con Safari (iPhone) o Chrome (Android).");
        setPhase("error");
        return;
      }
      const [segStart, segEnd] = rangeRef.current; // cada toma = el fragmento entero
      const lead = 0;
      const mirror = facingRef.current === "user";
      const job = { rec, cancel: false };
      clipRecRef.current = job;
      let offset = 0;
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => e.data && e.data.size && chunks.push(e.data);
      rec.onstart = () => {
        const t0 = actx.currentTime;
        const at = t0 + 0.12;
        offset = at - t0 + lead;
        // suena el fragmento entero y sigue un poquito después (colita para el armado)
        const tail = Math.min(0.35, Math.max(0, (bufferRef.current?.duration || segEnd) - segEnd));
        playSegment(segStart - lead, lead + (segEnd - segStart) + tail, () => {
          window.setTimeout(() => {
            try {
              if (rec.state !== "inactive") rec.stop();
            } catch {}
          }, 60);
        }, at);
      };
      rec.onstop = async () => {
        clipRecRef.current = null;
        if (job.cancel) {
          setPhase("setup");
          return;
        }
        const type = (rec.mimeType || mime || "video/mp4").split(";")[0];
        const blob = new Blob(chunks, { type });
        if (!blob.size) {
          flashToast("No se grabó el clip, probá de nuevo");
          setPhase("setup");
          return;
        }
        // dónde arrancó el tema en ESTA toma (medido), + lo que tarda el sonido en llegar a los oídos
        // (con auriculares bluetooth son ~0,2 s: la persona se mueve con lo que escucha)
        const song = bufferRef.current;
        const measured = song && actxRef.current ? await measureClipOffset(blob, song, segStart - lead, actxRef.current) : null;
        const ear = Math.min(0.4, Math.max(0, (actx as AudioContext & { outputLatency?: number }).outputLatency || 0));
        const finalOffset = measured != null ? measured + lead + ear : offset + ear;
        if (typeof window !== "undefined") (window as unknown as { __snrecOffsets?: unknown[] }).__snrecOffsets?.push({ i, measured, estimated: offset, ear });
        const next = [...clipsRef.current];
        while (next.length < clipCountRef.current) next.push(null);
        if (next[i]) URL.revokeObjectURL(next[i]!.url);
        next[i] = { url: URL.createObjectURL(blob), offset: finalOffset, mirror };
        setClips(next);
        clipsRef.current = next;
        const missing = next.findIndex((x) => !x);
        if (missing === -1) {
          void renderClips(next);
        } else {
          setClipIdx(missing);
          setPhase("setup");
        }
      };
      rec.start(250);
      setPhase("recording");
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [playSegment]
  );

  /** Cortar una toma a la mitad la descarta (si no, faltaría video para el final del fragmento) */
  const cancelClip = () => {
    const job = clipRecRef.current;
    if (!job) return;
    job.cancel = true;
    stopSegment();
    try {
      if (job.rec.state !== "inactive") job.rec.stop();
    } catch {}
    flashToast("Clip descartado");
  };

  /**
   * Armar: suena el fragmento entero y en cada corte se pasa a la toma siguiente (1 → 2 → 3 → 1…).
   * Cada toma se reproduce solo en sus partes: antes de su turno se la deja parada en el cuadro justo
   * y arranca en el golpe (así nunca hay más de 1–2 videos decodificando a la vez).
   */
  const renderClips = useCallback(
    async (list: (Clip | null)[]) => {
      const actx = actxRef.current;
      const canvas = canvasRef.current;
      const recDest = recDestRef.current;
      const box = clipBoxRef.current;
      const c = cutsRef.current;
      if (!actx || !canvas || !recDest || !box || list.some((x) => !x)) return;
      setPhase("rendering");
      setRenderPct(0);
      await actx.resume().catch(() => {});
      // la cámara no se usa mientras se arma: apagarla libera al celu para decodificar y grabar fluido
      stopCamera();
      box.innerHTML = "";
      const takes = list as Clip[];
      const vids = takes.map((cl) => {
        const v = document.createElement("video");
        v.muted = true;
        v.defaultMuted = true;
        v.playsInline = true;
        v.setAttribute("playsinline", "");
        v.setAttribute("muted", "");
        v.preload = "auto";
        v.src = cl.url;
        box.appendChild(v);
        return v;
      });
      const waitFor = (v: HTMLVideoElement, ev: string, ms: number) =>
        new Promise<void>((res) => {
          const done = () => {
            v.removeEventListener(ev, done);
            res();
          };
          v.addEventListener(ev, done);
          window.setTimeout(done, ms);
        });
      // iPhone no decodifica un video hasta que se le da play: se "despierta" cada toma (play → pausa)
      // y se la deja parada en el arranque del fragmento. Antes algunas tomas no cargaban y se congelaban.
      for (let i = 0; i < vids.length; i++) {
        const v = vids[i];
        if (v.readyState < 2) {
          v.load();
          await waitFor(v, "loadeddata", 5000);
        }
        try {
          await v.play();
        } catch {}
        v.pause();
        try {
          v.currentTime = Math.max(0, takes[i].offset);
        } catch {}
        await waitFor(v, "seeked", 1500);
        setRenderPct(-((i + 1) / vids.length)); // negativo = preparando
      }
      const [a, b] = rangeRef.current;
      const rel = c.map((x) => x - a);
      const vStream = (canvas as HTMLCanvasElement & { captureStream: (fps?: number) => MediaStream }).captureStream(30);
      const stream = new MediaStream([...vStream.getVideoTracks(), ...recDest.stream.getAudioTracks()]);
      const mime = pickMime();
      let rec: MediaRecorder;
      try {
        rec = new MediaRecorder(stream, { ...(mime.type ? { mimeType: mime.type } : {}), videoBitsPerSecond: 8_000_000, audioBitsPerSecond: 192_000 });
      } catch {
        rec = new MediaRecorder(stream);
      }
      const chunks: Blob[] = [];
      let aborted = false;
      let raf = 0;
      const cleanup = () => {
        cancelAnimationFrame(raf);
        srcVideoRef.current = null;
        vids.forEach((v) => {
          v.pause();
          v.removeAttribute("src");
          v.load();
        });
        box.innerHTML = "";
        vStream.getTracks().forEach((t) => t.stop());
        renderAbortRef.current = null;
      };
      rec.ondataavailable = (e) => e.data && e.data.size && chunks.push(e.data);
      rec.onstop = () => {
        cleanup();
        if (aborted) {
          setPhase("setup");
          return;
        }
        const type = rec.mimeType || mime.type || "video/mp4";
        const blob = new Blob(chunks, { type: type.split(";")[0] });
        if (!blob.size) {
          flashToast("No se pudo armar el video, probá de nuevo");
          setPhase("setup");
          return;
        }
        setResult({ url: URL.createObjectURL(blob), blob, ext: type.includes("webm") ? "webm" : "mp4", type: type.split(";")[0] });
        setSaved(false);
        setPhase("review");
      };
      const audioAt = actx.currentTime + 1.1;
      const segs = rel.length - 1;
      const saved = assignRef.current;
      const assign =
        saved.length === segs && saved.every((x) => x < takes.length) ? saved : shuffleAssign(segs, takes.length);
      srcVideoRef.current = { el: vids[assign[0] ?? 0], mirror: takes[assign[0] ?? 0].mirror };
      const stopRec = () =>
        window.setTimeout(() => {
          try {
            if (rec.state !== "inactive") rec.stop();
          } catch {}
        }, 150);
      playSegment(a, b - a, stopRec, audioAt);
      window.setTimeout(() => {
        if (!aborted && rec.state === "inactive") rec.start(250);
      }, Math.max(0, (audioAt - actx.currentTime) * 1000 - 15));
      /*
       * Todas las tomas son el fragmento entero, así que comparten la misma línea de tiempo: la toma j tiene que
       * estar en (posición del tema + su offset). Suenan (mudas) solo la que se ve y la que viene, y la que viene
       * arranca 0,6 s ANTES del corte, así en el corte ya está andando (antes arrancaba justo en el golpe y
       * se veía congelada). Si una se atrasa se la empuja un poquito más rápida en vez de saltar (cada salto
       * en iPhone era un congelamiento: el "talk talk talk").
       */
      const PREROLL = 0.6;
      const lastSeek = new Array(vids.length).fill(-10);
      let lastShown = assign[0] ?? 0;
      const tick = () => {
        raf = requestAnimationFrame(tick);
        const pos = actx.currentTime - audioAt;
        let k = 0;
        for (let i = 0; i < segs; i++) if (pos >= rel[i]) k = i;
        const want = new Set<number>([assign[k]]);
        if (k + 1 < segs && pos >= rel[k + 1] - PREROLL) want.add(assign[k + 1]);
        const cur = assign[k];
        const ready = (v: HTMLVideoElement) => v.readyState >= 2 && !v.seeking;
        // si la toma nueva todavía no está lista, se sigue mostrando (y andando) la anterior un instante
        const show = ready(vids[cur]) || !ready(vids[lastShown]) ? cur : lastShown;
        if (show !== cur) want.add(lastShown);
        else lastShown = cur;
        const now = performance.now() / 1000;
        for (let j = 0; j < vids.length; j++) {
          const v = vids[j];
          if (!want.has(j)) {
            if (!v.paused) v.pause();
            continue;
          }
          const target = Math.max(0, pos + takes[j].offset);
          if (pos < -PREROLL) continue; // todavía no arrancó el tema
          if (v.paused) {
            if (Math.abs(v.currentTime - target) > 0.12 && now - lastSeek[j] > 0.5) {
              try {
                v.currentTime = target + 0.08; // + lo que tarda en arrancar
              } catch {}
              lastSeek[j] = now;
            }
            if (pos >= -0.05) void v.play().catch(() => {});
            continue;
          }
          if (v.seeking) continue;
          const drift = v.currentTime - target;
          if (Math.abs(drift) > 0.45 && now - lastSeek[j] > 1.2) {
            try {
              v.currentTime = target + 0.05;
            } catch {}
            lastSeek[j] = now;
            v.playbackRate = 1;
          } else {
            const rate = Math.abs(drift) < 0.03 ? 1 : Math.max(0.85, Math.min(1.2, 1 - drift * 1.6));
            if (Math.abs(v.playbackRate - rate) > 0.01) v.playbackRate = rate;
          }
        }
        const sv = srcVideoRef.current;
        if (!sv || sv.el !== vids[show]) srcVideoRef.current = { el: vids[show], mirror: takes[show].mirror };
        setRenderPct(Math.max(0, Math.min(1, pos / (b - a))));
      };
      raf = requestAnimationFrame(tick);
      renderAbortRef.current = () => {
        aborted = true;
        stopSegment();
        try {
          if (rec.state !== "inactive") rec.stop();
          else {
            cleanup();
            setPhase("setup");
          }
        } catch {
          cleanup();
          setPhase("setup");
        }
      };
    },
    [playSegment, stopSegment, stopCamera]
  );

  const cancelCountdown = () => {
    if (countTimer.current) window.clearInterval(countTimer.current);
    countTimer.current = null;
    setPhase("setup");
  };

  const beep = (hi: boolean) => {
    const actx = actxRef.current;
    if (!actx) return;
    const o = actx.createOscillator();
    const g = actx.createGain();
    o.frequency.value = hi ? 1320 : 880;
    g.gain.setValueAtTime(0.0001, actx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.18, actx.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + 0.14);
    o.connect(g);
    g.connect(actx.destination); // directo a los parlantes: no entra en el video
    o.start();
    o.stop(actx.currentTime + 0.16);
  };

  const startTake = async () => {
    if (!bufferRef.current) return;
    const actx = ensureAudio();
    if (!actx) return;
    await actx.resume().catch(() => {});
    stopSegment();
    setPreviewing(false);
    const go = () => (modeRef.current === "clips" ? beginClip(clipIdxRef.current) : beginRecording());
    if (!timerSec) {
      go();
      return;
    }
    let n = timerSec;
    setCount(n);
    setPhase("countdown");
    beep(false);
    countTimer.current = window.setInterval(() => {
      n -= 1;
      if (n <= 0) {
        if (countTimer.current) window.clearInterval(countTimer.current);
        countTimer.current = null;
        go();
        return;
      }
      setCount(n);
      beep(n === 1);
    }, 1000);
  };

  // si la app se va a segundo plano grabando, se corta la toma (el navegador deja de dibujar)
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState !== "hidden") return;
      if (phaseRef.current === "rendering") {
        renderAbortRef.current?.();
        flashToast("Se cortó el armado: volvé a tocar Armar video");
      } else if (phaseRef.current === "recording") modeRef.current === "clips" ? cancelClip() : finishTake();
      else if (phaseRef.current === "countdown") cancelCountdown();
      else if (srcRef.current) {
        stopSegment();
        setPreviewing(false);
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [finishTake, stopSegment]);

  const retake = () => {
    if (result) URL.revokeObjectURL(result.url);
    setResult(null);
    if (modeRef.current === "clips") setClipIdx(0);
    setPhase("setup");
  };
  const startOver = () => {
    if (result) URL.revokeObjectURL(result.url);
    setResult(null);
    resetClips();
    setPhase("setup");
  };

  // limpieza final
  useEffect(
    () => () => {
      if (countTimer.current) window.clearInterval(countTimer.current);
      recordingRef.current = false;
      try {
        if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
      } catch {}
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      renderAbortRef.current?.();
      clipsRef.current.forEach((c) => c && URL.revokeObjectURL(c.url));
    },
    []
  );
  useEffect(() => () => void (result && URL.revokeObjectURL(result.url)), [result]);

  // ---------- guardar / compartir ----------
  const fileName = useMemo(() => {
    const base = `${track.artist ? `${track.artist} - ` : ""}${track.title}`.replace(/[<>:"/\\|?*]+/g, "").trim() || "video";
    return `${base} - El tablero`;
  }, [track.artist, track.title]);

  useEffect(() => {
    if (!result) return;
    try {
      const f = new File([result.blob], `${fileName}.${result.ext}`, { type: result.type });
      setCanShareFiles(Boolean(navigator.canShare?.({ files: [f] })));
    } catch {
      setCanShareFiles(false);
    }
  }, [result, fileName]);

  const download = () => {
    if (!result) return;
    const a = document.createElement("a");
    a.href = result.url;
    a.download = `${fileName}.${result.ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setSaved(true);
    flashToast("Video descargado");
  };

  const share = async () => {
    if (!result) return;
    const f = new File([result.blob], `${fileName}.${result.ext}`, { type: result.type });
    try {
      await navigator.share({ files: [f] });
      setSaved(true);
    } catch (e) {
      if ((e as { name?: string })?.name !== "AbortError") download();
    }
  };

  const close = () => {
    if (phase === "recording" || phase === "countdown" || phase === "rendering") {
      if (!window.confirm("¿Cortar la grabación y salir?")) return;
    } else if (phase === "setup" && clips.some(Boolean)) {
      if (!window.confirm("Tenés clips grabados sin armar. ¿Salir igual?")) return;
    } else if (phase === "review" && result && !saved) {
      if (!window.confirm("Todavía no guardaste el video. ¿Salir igual?")) return;
    }
    onClose();
  };

  // ---------- selector del fragmento (forma de onda) ----------
  const dragRef = useRef<{ mode: "l" | "r" | "move"; x0: number; a0: number; b0: number } | null>(null);
  const secAt = (clientX: number) => {
    const el = waveRef.current;
    if (!el || !duration) return 0;
    const r = el.getBoundingClientRect();
    return Math.min(duration, Math.max(0, ((clientX - r.left) / r.width) * duration));
  };
  const onWaveDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!duration || phase !== "setup") return;
    if (!okToReset()) return;
    if (previewing) {
      stopSegment();
      setPreviewing(false);
    }
    const t = (e.target as HTMLElement).closest("[data-h]")?.getAttribute("data-h") as "l" | "r" | null;
    const [a, b] = rangeRef.current;
    const s = secAt(e.clientX);
    let mode: "l" | "r" | "move" = t || "move";
    if (!t && (s < a || s > b)) {
      // tocar afuera: centra la ventana ahí
      const len = b - a;
      const na = Math.min(duration - len, Math.max(0, s - len / 2));
      setRange([na, na + len]);
      dragRef.current = { mode: "move", x0: e.clientX, a0: na, b0: na + len };
    } else {
      dragRef.current = { mode, x0: e.clientX, a0: a, b0: b };
    }
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onWaveMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    const el = waveRef.current;
    if (!d || !el || !duration) return;
    const ds = ((e.clientX - d.x0) / el.getBoundingClientRect().width) * duration;
    const maxLen = Math.min(MAX_LEN, duration);
    const minLen = Math.min(MIN_LEN, duration);
    if (d.mode === "move") {
      const len = d.b0 - d.a0;
      const na = Math.min(duration - len, Math.max(0, d.a0 + ds));
      setRange([na, na + len]);
    } else if (d.mode === "l") {
      const na = Math.min(d.b0 - minLen, Math.max(Math.max(0, d.b0 - maxLen), d.a0 + ds));
      setRange([na, d.b0]);
    } else {
      const nb = Math.max(d.a0 + minLen, Math.min(Math.min(duration, d.a0 + maxLen), d.b0 + ds));
      setRange([d.a0, nb]);
    }
  };
  const onWaveUp = () => {
    dragRef.current = null;
  };
  const setLen = (len: number) => {
    if (!duration || !okToReset()) return;
    const l = Math.min(len, duration);
    const a = Math.min(range[0], duration - l);
    setRange([Math.max(0, a), Math.max(0, a) + l]);
  };
  const nudge = (side: "a" | "b", d: number) => {
    if (!okToReset()) return;
    const [a, b] = range;
    const maxLen = Math.min(MAX_LEN, duration);
    const minLen = Math.min(MIN_LEN, duration);
    if (side === "a") setRange([Math.min(b - minLen, Math.max(Math.max(0, b - maxLen), a + d)), b]);
    else setRange([a, Math.max(a + minLen, Math.min(Math.min(duration, a + maxLen), b + d))]);
  };

  const switchMode = (m: Mode) => {
    if (m === mode || !okToReset()) return;
    if (m === "clips" && micOn) void toggleMic(); // en clips va solo el tema
    setMode(m);
    setClipIdx(0);
  };
  // tira con zoom del fragmento: forma de onda + tramos coloreados por toma + cortes que se arrastran
  const laneRef = useRef<HTMLDivElement | null>(null);
  const cutDragRef = useRef<number | null>(null);
  const fragPeaks = useMemo(() => {
    const buf = bufferRef.current;
    if (!buf || mode !== "clips") return [] as number[];
    const ch = buf.getChannelData(0);
    const sr = buf.sampleRate;
    const [a, b] = range;
    const N = 90;
    const out: number[] = [];
    for (let i = 0; i < N; i++) {
      const s0 = Math.floor((a + ((b - a) * i) / N) * sr);
      const s1 = Math.floor((a + ((b - a) * (i + 1)) / N) * sr);
      let m = 0;
      for (let j = s0; j < s1; j += 32) m = Math.max(m, Math.abs(ch[j] || 0));
      out.push(m);
    }
    const top = Math.max(...out, 0.0001);
    return out.map((v) => v / top);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, mode, duration]);
  const laneSec = (clientX: number) => {
    const el = laneRef.current;
    if (!el) return range[0];
    const r = el.getBoundingClientRect();
    return range[0] + Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * (range[1] - range[0]);
  };
  const onLaneDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (phase !== "setup") return;
    const idx = (e.target as HTMLElement).closest("[data-cut]")?.getAttribute("data-cut");
    if (idx == null) return;
    cutDragRef.current = Number(idx);
    if (previewing) {
      stopSegment();
      setPreviewing(false);
    }
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const MIN_SEG = 0.4;
  const onLaneMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const i = cutDragRef.current;
    if (i == null) return;
    const t = laneSec(e.clientX);
    setCuts((c) => {
      const n = [...c];
      n[i] = Math.min(n[i + 1] - MIN_SEG, Math.max(n[i - 1] + MIN_SEG, t));
      return n;
    });
    setManualCuts(true);
  };
  /** al soltar: si hay un golpe a menos de 0,15 s, el corte se pega ahí */
  const onLaneUp = () => {
    const i = cutDragRef.current;
    cutDragRef.current = null;
    const o = onsetsRef.current;
    if (i == null || !o) return;
    setCuts((c) => {
      const n = [...c];
      const t = n[i] - o.a;
      let best = -1;
      let bestV = 0.12;
      for (let f = Math.max(0, Math.floor((t - 0.15) * 100)); f <= Math.min(o.env.length - 1, Math.ceil((t + 0.15) * 100)); f++) {
        if (o.env[f] > bestV) {
          bestV = o.env[f];
          best = f;
        }
      }
      if (best >= 0) n[i] = Math.min(n[i + 1] - MIN_SEG, Math.max(n[i - 1] + MIN_SEG, o.a + best / 100));
      return n;
    });
  };

  const maxClips = MAX_CLIPS;
  /** Sumar o sacar tomas no borra las grabadas (cada una cubre el fragmento entero) */
  const changeCount = (d: number) => {
    const n = Math.max(MIN_CLIPS, Math.min(MAX_CLIPS, clipCount + d));
    if (n === clipCount) return;
    if (n < clipCount && clips[n]) {
      if (!window.confirm(`Se borra el clip ${n + 1} que ya grabaste. ¿Seguir?`)) return;
    }
    const next = clips.slice(0, n);
    clips.slice(n).forEach((c) => c && URL.revokeObjectURL(c.url));
    setClips(next);
    setClipCount(n);
    const missing = Array.from({ length: n }, (_, i) => i).find((i) => !next[i]);
    setClipIdx(missing ?? Math.min(clipIdx, n - 1));
  };
  const doneClips = clips.slice(0, clipCount).filter(Boolean).length;
  const allClips = mode === "clips" && cuts.length >= 2 && doneClips === clipCount;

  const len = range[1] - range[0];
  const recProgress = phase === "recording" && playhead != null ? (playhead - range[0]) / len : 0;
  const ringlight = flash && facing === "user" && phase !== "review";

  // (se carga solo en el navegador: next/dynamic con ssr:false; así el canvas y la cámara existen desde el primer efecto)
  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      className={`snrec is-${orient} ${ringlight ? "is-ringlight" : ""}`}
      style={{ ["--snrec-bh" as string]: `${bottomH}px` }} role="dialog" aria-label={`Grabar video con ${track.title}`}>
      {/* la cámara va a un <video> invisible; lo que se ve es el canvas (= lo que se graba) */}
      <video ref={videoRef} className="snrec-cam" playsInline muted autoPlay />
      <div ref={clipBoxRef} className="snrec-clipbox" aria-hidden />

      <div className="snrec-stage">
        <canvas ref={canvasRef} width={W} height={H} className={`snrec-canvas ${phase === "review" ? "is-hidden" : ""}`} />
        {phase === "review" && result && (
          <video className="snrec-canvas snrec-result" src={result.url} playsInline controls autoPlay loop />
        )}
        {phase === "rendering" && (
          <div className="snrec-building">
            <span>{renderPct < 0 ? "Preparando los clips…" : `Armando el video… ${Math.round(renderPct * 100)}%`}</span>
            <i style={{ width: `${Math.abs(renderPct) * 100}%` }} />
          </div>
        )}
        {phase === "countdown" && (
          <div className="snrec-count" key={count}>
            {count}
          </div>
        )}
        {(phase === "loading" || phase === "error" || camError) && phase !== "review" && (
          <div className="snrec-msg">
            {phase === "loading" && (
              <>
                <span className="snrec-spinner" />
                <p>Preparando el tema…</p>
              </>
            )}
            {phase === "error" && <p>{errorMsg}</p>}
            {phase !== "error" && camError && <p>{camError}</p>}
            {phase !== "error" && camError && (
              <button type="button" className="snrec-pill" onClick={() => void startCamera(facing)}>
                Reintentar cámara
              </button>
            )}
          </div>
        )}
      </div>

      {/* barra de arriba */}
      <div className="snrec-top">
        <button type="button" className="snrec-icon" onClick={close} aria-label="Cerrar">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
        {phase === "recording" && mode === "corrido" && (
          <div className="snrec-rec-badge">
            <span className="snrec-dot" /> {fmt(Math.max(0, (playhead ?? range[0]) - range[0]))} / {fmt(len)}
          </div>
        )}
        {phase === "recording" && mode === "clips" && (
          <div className="snrec-rec-badge">
            <span className="snrec-dot" /> Clip {clipIdx + 1} de {clipCount}
          </div>
        )}
        {phase !== "review" && phase !== "rendering" && (
          <div className="snrec-tools">
            <button type="button" className="snrec-icon" onClick={flipCamera} aria-label={facing === "user" ? "Cámara trasera" : "Cámara frontal"} title="Dar vuelta la cámara">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 7h-3l-2-3H9L7 7H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1z" /><path d="M9 13a3 3 0 0 1 5.2-2M15 13a3 3 0 0 1-5.2 2" /><path d="M14 9.5V11h-1.5M10 16.5V15h1.5" /></svg>
            </button>
            {(facing === "user" || torchSupported) && (
              <button
                type="button"
                className={`snrec-icon ${flash ? "is-on" : ""}`}
                onClick={() => setFlash((f) => !f)}
                aria-label={flash ? "Apagar flash" : "Prender flash"}
                aria-pressed={flash}
                title={facing === "user" ? "Luz de pantalla" : "Flash"}
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill={flash ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" /></svg>
              </button>
            )}
            {phase === "setup" && (
              <>
                <button
                  type="button"
                  className="snrec-icon snrec-timer"
                  onClick={() => setOrient((o) => (o === "v" ? "h" : "v"))}
                  aria-label={orient === "v" ? "Formato vertical (cambiar a horizontal)" : "Formato horizontal (cambiar a vertical)"}
                  title={orient === "v" ? "Vertical 9:16 (historias)" : "Horizontal 16:9"}
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
                    {orient === "v" ? <rect x="7" y="3" width="10" height="18" rx="2" /> : <rect x="3" y="7" width="18" height="10" rx="2" />}
                  </svg>
                  <span>{orient === "v" ? "9:16" : "16:9"}</span>
                </button>
                <button
                  type="button"
                  className={`snrec-icon snrec-timer ${timerSec ? "is-on" : ""}`}
                  onClick={() => setTimerSec((t) => (t === 3 ? 10 : t === 10 ? 0 : 3))}
                  aria-label={`Cuenta regresiva: ${timerSec ? `${timerSec} segundos` : "apagada"}`}
                  title="Cuenta regresiva"
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2M9 2h6" /></svg>
                  <span>{timerSec ? `${timerSec}s` : "off"}</span>
                </button>
                {mode === "corrido" && <button
                  type="button"
                  className={`snrec-icon ${micOn ? "is-on" : ""}`}
                  onClick={() => void toggleMic()}
                  aria-label={micOn ? "Apagar micrófono" : "Grabar también el micrófono"}
                  aria-pressed={micOn}
                  title={micOn ? "Micrófono: se graba tu voz" : "Micrófono apagado: solo el tema"}
                >
                  {micOn ? (
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v4" /></svg>
                  ) : (
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v4M3 3l18 18" /></svg>
                  )}
                </button>}
              </>
            )}
          </div>
        )}
      </div>

      {toast && <div className="snrec-toast">{toast}</div>}

      {/* panel de abajo */}
      <div className="snrec-bottom" ref={bottomRef}>
        {phase === "setup" && (
          <div className="snrec-moderow">
            <div className="snrec-mode" role="tablist" aria-label="Cómo grabar">
              <button type="button" role="tab" aria-selected={mode === "corrido"} className={mode === "corrido" ? "is-on" : ""} onClick={() => switchMode("corrido")}>
                De corrido
              </button>
              <button type="button" role="tab" aria-selected={mode === "clips"} className={mode === "clips" ? "is-on" : ""} onClick={() => switchMode("clips")}>
                Clips
              </button>
            </div>
            {mode === "clips" && (
              <div className="snrec-count-step" aria-label="Cantidad de clips">
                <button type="button" onClick={() => changeCount(-1)} disabled={clipCount <= MIN_CLIPS} aria-label="Menos clips">−</button>
                <span>{clipCount} clips</span>
                <button type="button" onClick={() => changeCount(1)} disabled={clipCount >= maxClips} aria-label="Más clips">+</button>
              </div>
            )}
            {mode === "clips" && (
              <div className="snrec-mode snrec-pace" role="radiogroup" aria-label="Ritmo de los cortes">
                {(Object.keys(PACE_SEC) as Pace[]).map((p) => (
                  <button key={p} type="button" role="radio" aria-checked={pace === p} className={pace === p ? "is-on" : ""} onClick={() => setPace(p)} title={`Corta cada ~${PACE_SEC[p]} s`}>
                    {PACE_LABEL[p]}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {phase === "setup" && (
          <div className="snrec-trim">
            <div className="snrec-trim-head">
              <button type="button" className="snrec-play" onClick={() => void togglePreview()} aria-label={previewing ? "Parar" : "Escuchar el fragmento"}>
                {previewing ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="14" height="14" rx="2" /></svg>
                ) : (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4v16l13-8z" /></svg>
                )}
              </button>
              <div className="snrec-times">
                <span className="snrec-time-edit">
                  <button type="button" onClick={() => nudge("a", -1)} aria-label="Empezar 1 segundo antes">‹</button>
                  {fmt(range[0])}
                  <button type="button" onClick={() => nudge("a", 1)} aria-label="Empezar 1 segundo después">›</button>
                </span>
                <span className="snrec-len">{Math.round(len)} s</span>
                <span className="snrec-time-edit">
                  <button type="button" onClick={() => nudge("b", -1)} aria-label="Terminar 1 segundo antes">‹</button>
                  {fmt(range[1])}
                  <button type="button" onClick={() => nudge("b", 1)} aria-label="Terminar 1 segundo después">›</button>
                </span>
              </div>
              <div className="snrec-presets">
                {[15, 30, 60].map((l) => (
                  <button
                    key={l}
                    type="button"
                    className={Math.round(len) === Math.min(l, Math.round(duration)) ? "is-on" : ""}
                    disabled={duration < l && l !== 15}
                    onClick={() => setLen(l)}
                  >
                    {l}s
                  </button>
                ))}
              </div>
            </div>
            <div
              ref={waveRef}
              className="snrec-wave"
              onPointerDown={onWaveDown}
              onPointerMove={onWaveMove}
              onPointerUp={onWaveUp}
              onPointerCancel={onWaveUp}
              aria-label="Elegí el fragmento: arrastrá la ventana o sus bordes"
            >
              {peaks.map((p, i) => {
                const t = ((i + 0.5) / BINS) * duration;
                return <span key={i} className={t >= range[0] && t <= range[1] ? "in" : ""} style={{ height: `${10 + p * 90}%` }} />;
              })}
              {duration > 0 && (
                <div className="snrec-win" style={{ left: `${(range[0] / duration) * 100}%`, width: `${(len / duration) * 100}%` }}>
                  <i data-h="l" className="snrec-h l" />
                  <i data-h="r" className="snrec-h r" />
                </div>
              )}
              {mode === "clips" &&
                duration > 0 &&
                cuts.slice(1, -1).map((c, i) => <em key={i} className="snrec-cut" style={{ left: `${(c / duration) * 100}%` }} />)}
              {playhead != null && duration > 0 && <b className="snrec-head" style={{ left: `${(playhead / duration) * 100}%` }} />}
            </div>
          </div>
        )}

        {mode === "clips" && phase === "setup" && cuts.length >= 2 && (
          <div className="snrec-lane-wrap">
            <div className="snrec-lane-head">
              <span>Cortes {manualCuts ? "· a mano" : "· en los golpes"}</span>
              <div>
                {manualCuts && (
                  <button type="button" onClick={() => setAutoNonce((x) => x + 1)} title="Volver a los cortes automáticos">
                    Auto
                  </button>
                )}
                <button type="button" onClick={() => setAssign(shuffleAssign(segCount, clipCount))} title="Sortear otro orden de tomas">
                  🔀 Mezclar
                </button>
              </div>
            </div>
            <div
              ref={laneRef}
              className="snrec-lane"
              onPointerDown={onLaneDown}
              onPointerMove={onLaneMove}
              onPointerUp={onLaneUp}
              onPointerCancel={onLaneUp}
              aria-label="Cortes del video: arrastrá las rayitas amarillas"
            >
              {cuts.slice(0, -1).map((c, k) => {
                const l = ((c - range[0]) / len) * 100;
                const w = ((cuts[k + 1] - c) / len) * 100;
                const take = assign[k] ?? k % clipCount;
                return (
                  <div key={k} className="snrec-seg" style={{ left: `${l}%`, width: `${w}%`, background: `${TAKE_COLORS[take % TAKE_COLORS.length]}33`, borderColor: TAKE_COLORS[take % TAKE_COLORS.length] }}>
                    <span>{take + 1}</span>
                  </div>
                );
              })}
              <div className="snrec-lane-wave">
                {fragPeaks.map((p, i) => (
                  <span key={i} style={{ height: `${12 + p * 80}%` }} />
                ))}
              </div>
              {cuts.slice(1, -1).map((c, i) => (
                <i key={i} data-cut={i + 1} className="snrec-cut-h" style={{ left: `${((c - range[0]) / len) * 100}%` }} aria-label={`Corte ${i + 1}`} />
              ))}
            </div>
          </div>
        )}

        {mode === "clips" && (phase === "setup" || phase === "countdown" || phase === "recording") && cuts.length >= 2 && (
          <div className="snrec-chips" role="list" aria-label="Clips">
            {Array.from({ length: clipCount }, (_, i) => {
              const done = Boolean(clips[i]);
              return (
                <button
                  key={i}
                  type="button"
                  role="listitem"
                  className={`snrec-chip ${done ? "is-done" : ""} ${i === clipIdx ? "is-cur" : ""}`}
                  disabled={phase !== "setup"}
                  onClick={() => setClipIdx(i)}
                  style={{ borderBottom: `3px solid ${TAKE_COLORS[i % TAKE_COLORS.length]}` }}
                  aria-label={`Clip ${i + 1}${done ? " (grabado, tocá para rehacerlo)" : ""}`}
                >
                  {done ? "✓" : i + 1}
                </button>
              );
            })}
          </div>
        )}

        {phase === "recording" && (
          <div className="snrec-recbar">
            <span style={{ width: `${Math.min(100, Math.max(0, recProgress * 100))}%` }} />
          </div>
        )}

        {phase === "setup" && allClips && (
          <div className="snrec-shutter-row">
            <button type="button" className="snrec-pill" onClick={() => {
                ensureAudio();
                void renderClips(clips);
              }}>
              Armar video
            </button>
            <p className="snrec-hint">Tocá un clip de arriba para rehacerlo</p>
          </div>
        )}
        {phase === "rendering" && (
          <div className="snrec-shutter-row">
            <button type="button" className="snrec-pill ghost" onClick={() => renderAbortRef.current?.()}>
              Cancelar
            </button>
          </div>
        )}
        {(phase === "setup" || phase === "countdown" || phase === "recording") && !(phase === "setup" && allClips) && (
          <div className="snrec-shutter-row">
            <button
              type="button"
              className={`snrec-shutter ${phase === "recording" ? "is-rec" : ""} ${phase === "countdown" ? "is-wait" : ""}`}
              disabled={phase === "setup" && (!bufferRef.current || Boolean(camError))}
              onClick={() =>
                phase === "setup" ? void startTake() : phase === "countdown" ? cancelCountdown() : mode === "clips" ? cancelClip() : finishTake()
              }
              aria-label={
                phase === "recording" ? (mode === "clips" ? "Descartar el clip" : "Terminar la toma") : phase === "countdown" ? "Cancelar" : mode === "clips" ? `Grabar clip ${clipIdx + 1}` : "Grabar"
              }
            >
              <span />
            </button>
            {phase === "setup" && mode === "corrido" && <p className="snrec-hint">Tocá para grabar · el video dura lo que el fragmento</p>}
            {phase === "setup" && mode === "clips" && (
              <p className="snrec-hint">
                Clip {clipIdx + 1} de {clipCount}: grabá los {Math.round(len)} s enteros · después se intercalan en los golpes
              </p>
            )}
            {phase === "recording" && mode === "corrido" && <p className="snrec-hint">Tocá para cortar antes</p>}
            {phase === "recording" && mode === "clips" && <p className="snrec-hint">Tocá para descartar este clip</p>}
          </div>
        )}

        {phase === "review" && result && (
          <div className="snrec-review">
            <button type="button" className="snrec-pill ghost" onClick={retake}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></svg>
              {mode === "clips" ? "Rehacer clips" : "Otra toma"}
            </button>
            {mode === "clips" && (
              <button type="button" className="snrec-pill ghost" onClick={startOver}>
                De cero
              </button>
            )}
            <button type="button" className="snrec-pill ghost" onClick={download}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 4v11" /><polyline points="7 10 12 15 17 10" /><path d="M5 19h14" /></svg>
              Descargar
            </button>
            {canShareFiles && (
              <button type="button" className="snrec-pill" onClick={() => void share()}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" /><polyline points="16 6 12 2 8 6" /><line x1="12" y1="2" x2="12" y2="15" /></svg>
                Compartir
              </button>
            )}
            <p className="snrec-hint">
              {canShareFiles
                ? "Para la historia: Compartir → Instagram → Historia. Para tu galería: Compartir → Guardar video."
                : result.ext === "webm"
                  ? "Este navegador graba en WebM: Instagram lo acepta desde la compu; en el celu usá Safari o Chrome actualizado para MP4."
                  : "Descargalo y subilo a tu historia desde Instagram."}
            </p>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
