"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./cover-cropper.css";

/**
 * Recorte cuadrado de portadas: arrastrás para mover, pellizcás / rueda / barra para el zoom.
 * Devuelve un JPG cuadrado (máx. 1600 px) como blob: URL, que sigue el mismo camino de subida que antes.
 * Los GIF no pasan por acá (recortarlos los dejaría quietos).
 */

const MAX_OUT = 1600;
const fitView = () => (typeof window === "undefined" ? 320 : Math.round(Math.min(window.innerWidth - 48, window.innerHeight - 260, 440)));

type Props = {
  file: File;
  onDone: (url: string) => void;
  onCancel: () => void;
};

export function CoverCropper({ file, onDone, onCancel }: Props) {
  const [src] = useState(() => URL.createObjectURL(file));
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const [view, setView] = useState(fitView);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ x: number; y: number; px: number; py: number; dist: number; zoom: number } | null>(null);

  useEffect(() => () => URL.revokeObjectURL(src), [src]);

  // tamaño del cuadro según la pantalla
  const natRef = useRef(nat);
  useEffect(() => {
    natRef.current = nat;
  }, [nat]);
  /** foto centrada, sin zoom, en un cuadro de lado v */
  const reset = useCallback((n: { w: number; h: number }, v: number) => {
    const b = v / Math.min(n.w, n.h);
    setZoom(1);
    setPos({ x: (v - n.w * b) / 2, y: (v - n.h * b) / 2 });
  }, []);
  useEffect(() => {
    const fit = () => {
      const v = fitView();
      setView(v);
      if (natRef.current) reset(natRef.current, v);
    };
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [reset]);

  const base = nat ? view / Math.min(nat.w, nat.h) : 1;
  const dw = nat ? nat.w * base * zoom : view;
  const dh = nat ? nat.h * base * zoom : view;

  const clamp = useCallback(
    (x: number, y: number, z = zoom) => {
      if (!nat) return { x: 0, y: 0 };
      const w = nat.w * base * z;
      const h = nat.h * base * z;
      return { x: Math.min(0, Math.max(view - w, x)), y: Math.min(0, Math.max(view - h, y)) };
    },
    [nat, base, view, zoom]
  );


  /** zoom manteniendo fijo un punto del cuadro (cx, cy) */
  const zoomTo = useCallback(
    (z: number, cx = view / 2, cy = view / 2, from = { zoom, pos }) => {
      const nz = Math.min(5, Math.max(1, z));
      const k = nz / from.zoom;
      const nx = cx - (cx - from.pos.x) * k;
      const ny = cy - (cy - from.pos.y) * k;
      setZoom(nz);
      setPos(clamp(nx, ny, nz));
    },
    [view, zoom, pos, clamp]
  );

  const local = (e: { clientX: number; clientY: number }) => {
    const r = boxRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const startGesture = () => {
    const pts = [...pointers.current.values()];
    if (!pts.length) {
      gesture.current = null;
      return;
    }
    const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
    const cy = pts.reduce((a, p) => a + p.y, 0) / pts.length;
    const dist = pts.length > 1 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
    gesture.current = { x: cx, y: cy, px: pos.x, py: pos.y, dist, zoom };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, local(e));
    startGesture();
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, local(e));
    const g = gesture.current;
    if (!g) return;
    const pts = [...pointers.current.values()];
    const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
    const cy = pts.reduce((a, p) => a + p.y, 0) / pts.length;
    if (pts.length > 1 && g.dist > 0) {
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const nz = Math.min(5, Math.max(1, g.zoom * (d / g.dist)));
      const k = nz / g.zoom;
      // el punto que estaba bajo los dedos sigue bajo los dedos
      const nx = cx - (g.x - g.px) * k;
      const ny = cy - (g.y - g.py) * k;
      setZoom(nz);
      setPos(clamp(nx, ny, nz));
    } else {
      setPos(clamp(g.px + (cx - g.x), g.py + (cy - g.y)));
    }
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    startGesture();
  };

  // rueda del mouse / pellizco del trackpad (llega como wheel con ctrlKey)
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0025));
      zoomTo(zoom * f, e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoom, zoomTo]);

  const confirm = useCallback(async () => {
    const img = imgRef.current;
    if (!img || !nat || busy) return;
    setBusy(true);
    const s = base * zoom;
    const side = view / s; // lado del cuadrado en píxeles de la foto original
    const sx = Math.max(0, -pos.x / s);
    const sy = Math.max(0, -pos.y / s);
    const out = Math.max(1, Math.round(Math.min(MAX_OUT, side)));
    const c = document.createElement("canvas");
    c.width = out;
    c.height = out;
    const ctx = c.getContext("2d");
    if (!ctx) {
      setBusy(false);
      return;
    }
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, sx, sy, side, side, 0, 0, out, out);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.9));
    setBusy(false);
    if (blob) onDone(URL.createObjectURL(blob));
  }, [nat, busy, base, zoom, view, pos, onDone]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
      else if (e.key === "Enter") void confirm();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel, confirm]);

  return createPortal(
    <div className="cover-crop" role="dialog" aria-modal="true" aria-label="Ajustar portada" onClick={(e) => e.stopPropagation()}>
      <div className="cover-crop-card">
        <h3>Ajustá la portada</h3>
        <p>Arrastrá para moverla y hacé zoom con los dedos, la rueda o la barra.</p>
        <div
          ref={boxRef}
          className="cover-crop-box"
          style={{ width: view, height: view }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={imgRef}
            src={src}
            alt=""
            draggable={false}
            onLoad={(e) => {
              const n = { w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight };
              setNat(n);
              reset(n, view);
            }}
            style={{ width: dw, height: dh, transform: `translate3d(${pos.x}px, ${pos.y}px, 0)`, opacity: nat ? 1 : 0 }}
          />
          <div className="cover-crop-grid" aria-hidden="true" />
        </div>
        <input
          className="cover-crop-zoom"
          type="range"
          min={1}
          max={5}
          step={0.01}
          value={zoom}
          aria-label="Zoom"
          onChange={(e) => zoomTo(Number(e.target.value))}
        />
        <div className="cover-crop-actions">
          <button type="button" className="cover-crop-btn ghost" onClick={onCancel}>
            Cancelar
          </button>
          <button type="button" className="cover-crop-btn" onClick={() => void confirm()} disabled={!nat || busy}>
            {busy ? "Recortando…" : "Usar portada"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/**
 * Para los inputs de portada: `pick(file, cb)` abre el recorte (o pasa directo si es GIF o ya es cuadrada)
 * y `cropper` es el elemento a renderizar.
 */
export function useCoverCrop() {
  const [req, setReq] = useState<{ file: File; cb: (url: string) => void } | null>(null);
  const pick = useCallback((file: File, cb: (url: string) => void) => {
    if (file.type === "image/gif") {
      cb(URL.createObjectURL(file));
      return;
    }
    // ya cuadrada: no hace falta preguntar
    const probe = new Image();
    const u = URL.createObjectURL(file);
    probe.onload = () => {
      const square = Math.abs(probe.naturalWidth - probe.naturalHeight) <= Math.max(2, probe.naturalWidth * 0.01);
      if (square) cb(u);
      else {
        URL.revokeObjectURL(u);
        setReq({ file, cb });
      }
    };
    probe.onerror = () => {
      URL.revokeObjectURL(u);
      setReq({ file, cb });
    };
    probe.src = u;
  }, []);
  const cropper = req ? (
    <CoverCropper
      file={req.file}
      onCancel={() => setReq(null)}
      onDone={(url) => {
        const cb = req.cb;
        setReq(null);
        cb(url);
      }}
    />
  ) : null;
  return { pick, cropper };
}
