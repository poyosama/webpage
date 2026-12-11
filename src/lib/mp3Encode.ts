"use client";

/**
 * Conversión a MP3 en el navegador para que los tracks se escuchen bien con mala señal.
 * Un WAV de 3 min pesa ~30 MB (1.411 kbps); el MP3 de 192 kbps ~4 MB.
 * El original se sigue guardando aparte para descargar.
 */

const LOSSLESS_EXT = /\.(wav|wave|aif|aiff|aifc|flac|alac|caf)$/i;
const LOSSLESS_MIME = /(wav|wave|aiff|flac|alac|x-caf)/i;
export const STREAM_KBPS = 320; // máxima calidad de MP3 (antes 192)

/** ¿Conviene convertir este archivo? (lossless, o cualquier audio muy pesado) */
export function shouldTranscodeAudio(file: Blob & { name?: string }): boolean {
  const name = file.name || "";
  if (LOSSLESS_EXT.test(name) || LOSSLESS_MIME.test(file.type || "")) return true;
  // MP3/M4A/OGG gigantes (más de ~320 kbps de promedio en temas normales)
  return file.size > 14 * 1024 * 1024;
}

const yieldToUi = () => new Promise<void>((r) => setTimeout(r, 0));
const RATES = [32000, 44100, 48000, 22050, 24000, 16000];

function floatTo16(src: Float32Array, from: number, to: number): Int16Array {
  const out = new Int16Array(to - from);
  for (let i = from, j = 0; i < to; i++, j++) {
    const s = Math.max(-1, Math.min(1, src[i]));
    out[j] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

/** Frecuencia de muestreo de un WAV (para no remuestrear de más); 44100 si no se sabe */
function wavSampleRate(raw: ArrayBuffer): number {
  try {
    const v = new DataView(raw);
    if (raw.byteLength > 28 && v.getUint32(0, false) === 0x52494646 && v.getUint32(8, false) === 0x57415645) {
      const r = v.getUint32(24, true);
      if (RATES.includes(r)) return r;
    }
  } catch {}
  return 44100;
}

/**
 * Decodifica sin abrir la placa de sonido (OfflineAudioContext): no corta la música que esté sonando
 * ni pelea con la sesión de audio del iPhone. Si el navegador no lo tiene, se usa un AudioContext común.
 */
async function decode(raw: ArrayBuffer): Promise<AudioBuffer | null> {
  const w = window as unknown as {
    OfflineAudioContext?: typeof OfflineAudioContext;
    webkitOfflineAudioContext?: typeof OfflineAudioContext;
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const run = (c: BaseAudioContext, buf: ArrayBuffer) =>
    new Promise<AudioBuffer>((resolve, reject) => {
      // Safari viejo solo tiene la versión con callbacks
      const p = c.decodeAudioData(buf, resolve, reject);
      if (p && typeof (p as Promise<AudioBuffer>).then === "function") (p as Promise<AudioBuffer>).then(resolve, reject);
    });
  const Off = w.OfflineAudioContext || w.webkitOfflineAudioContext;
  if (Off) {
    try {
      return await run(new Off(2, 1, wavSampleRate(raw)), raw.slice(0));
    } catch {
      /* probar con el común */
    }
  }
  const Ctx = w.AudioContext || w.webkitAudioContext;
  if (!Ctx) return null;
  const ctx = new Ctx();
  try {
    return await run(ctx, raw);
  } finally {
    try {
      void ctx.close();
    } catch {}
  }
}

/** Codifica en un Worker; null si el navegador no pudo crearlo (se cae al hilo principal) */
function encodeInWorker(
  left: Int16Array,
  right: Int16Array | undefined,
  rate: number,
  onProgress?: (p: number) => void
): Promise<ArrayBuffer | null> {
  return new Promise((resolve) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL("./mp3Worker.ts", import.meta.url), { type: "module" });
    } catch {
      resolve(null);
      return;
    }
    const finish = (r: ArrayBuffer | null) => {
      try {
        worker.terminate();
      } catch {}
      resolve(r);
    };
    worker.onmessage = (e: MessageEvent<{ progress?: number; done?: ArrayBuffer; error?: string }>) => {
      if (typeof e.data.progress === "number") onProgress?.(e.data.progress);
      else if (e.data.done) finish(e.data.done);
      else finish(null);
    };
    worker.onerror = () => finish(null);
    // se manda una copia: si el Worker falla, los originales siguen sirviendo para el plan B
    const l = left.slice();
    const r = right?.slice();
    worker.postMessage({ left: l, right: r, rate, kbps: STREAM_KBPS }, r ? [l.buffer, r.buffer] : [l.buffer]);
  });
}

async function encodeOnMainThread(left: Int16Array, right: Int16Array | undefined, rate: number, onProgress?: (p: number) => void) {
  const { Mp3Encoder } = await import("@breezystack/lamejs");
  const enc = new Mp3Encoder(right ? 2 : 1, rate, STREAM_KBPS);
  const total = left.length;
  const BLOCK = 1152 * 20; // ~0,5 s por vuelta
  const parts: BlobPart[] = [];
  let lastYield = performance.now();
  for (let i = 0; i < total; i += BLOCK) {
    const end = Math.min(total, i + BLOCK);
    const out = right ? enc.encodeBuffer(left.subarray(i, end), right.subarray(i, end)) : enc.encodeBuffer(left.subarray(i, end));
    if (out.length) parts.push(new Uint8Array(out));
    if (performance.now() - lastYield > 30) {
      onProgress?.(end / total);
      await yieldToUi(); // no congelar la pantalla
      lastYield = performance.now();
    }
  }
  const tail = enc.flush();
  if (tail.length) parts.push(new Uint8Array(tail));
  return parts;
}

/**
 * Devuelve un File .mp3 (320 kbps) o null si no se pudo (navegador sin soporte, archivo raro, etc.).
 * `onProgress` va de 0 a 1.
 */
export async function encodeAudioToMp3(
  file: Blob & { name?: string },
  onProgress?: (p: number) => void
): Promise<File | null> {
  if (typeof window === "undefined") return null;
  try {
    const audio = await decode(await file.arrayBuffer());
    if (!audio || audio.duration > 20 * 60) return null; // más de 20 min: no vale la pena en el teléfono
    const rate = audio.sampleRate;
    if (!RATES.includes(rate)) return null;
    const total = audio.length;
    const left = floatTo16(audio.getChannelData(0), 0, total);
    await yieldToUi();
    const right = audio.numberOfChannels > 1 ? floatTo16(audio.getChannelData(1), 0, total) : undefined;
    await yieldToUi();

    const base = (file.name || "track").replace(/\.[^/.]+$/, "");
    const fromWorker = await encodeInWorker(left, right, rate, onProgress);
    if (fromWorker && fromWorker.byteLength > 1000) {
      onProgress?.(1);
      return new File([fromWorker], `${base}.mp3`, { type: "audio/mpeg" });
    }
    const parts = await encodeOnMainThread(left, right, rate, onProgress);
    onProgress?.(1);
    return new File(parts, `${base}.mp3`, { type: "audio/mpeg" });
  } catch (err) {
    console.warn("No se pudo convertir a MP3 (se sube el original):", err);
    return null;
  }
}
