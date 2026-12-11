/// <reference lib="webworker" />
// Conversión a MP3 fuera del hilo de la pantalla: no traba la interfaz y no se frena
// cuando la pestaña queda en segundo plano (los timers de la página sí se frenan).
import { Mp3Encoder } from "@breezystack/lamejs";

type Job = { left: Int16Array; right?: Int16Array; rate: number; kbps: number };

self.onmessage = (e: MessageEvent<Job>) => {
  try {
    const { left, right, rate, kbps } = e.data;
    const enc = new Mp3Encoder(right ? 2 : 1, rate, kbps);
    const total = left.length;
    const BLOCK = 1152 * 40;
    const parts: Uint8Array[] = [];
    let lastPost = 0;
    for (let i = 0; i < total; i += BLOCK) {
      const end = Math.min(total, i + BLOCK);
      const out = right ? enc.encodeBuffer(left.subarray(i, end), right.subarray(i, end)) : enc.encodeBuffer(left.subarray(i, end));
      if (out.length) parts.push(new Uint8Array(out));
      const now = Date.now();
      if (now - lastPost > 200) {
        lastPost = now;
        (self as unknown as Worker).postMessage({ progress: end / total });
      }
    }
    const tail = enc.flush();
    if (tail.length) parts.push(new Uint8Array(tail));
    let size = 0;
    for (const p of parts) size += p.length;
    const all = new Uint8Array(size);
    let o = 0;
    for (const p of parts) {
      all.set(p, o);
      o += p.length;
    }
    (self as unknown as Worker).postMessage({ done: all.buffer }, [all.buffer]);
  } catch (err) {
    (self as unknown as Worker).postMessage({ error: String((err as Error)?.message || err) });
  }
};
