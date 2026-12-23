"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { type ArtistProfile, type Project, type Track, projectArtistLabel } from "@/lib/mock";
import "./global-search.css";

/**
 * Buscador de arriba del Inicio: proyectos (propios, compartidos, guardados y públicos), canciones
 * (primero las de Tus me gusta) y perfiles. Busca en lo que la app ya tiene cargado: no pide nada al servidor.
 */

const norm = (s: string) =>
  (s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

/** 0 = no coincide; más alto = mejor (empieza igual > palabra que empieza > contiene) */
function score(text: string, q: string) {
  const t = norm(text);
  if (!t || !q) return 0;
  if (t === q) return 4;
  if (t.startsWith(q)) return 3;
  if (t.split(/[\s@·\-_/()]+/).some((w) => w.startsWith(q))) return 2;
  return t.includes(q) ? 1 : 0;
}

type Props = {
  projects: Project[];
  likedTrackIds: string[];
  artists: ArtistProfile[];
  /** etiqueta corta de por qué lo ves: "Tuyo", "Guardado", "Compartido", "Público" */
  projectTag: (p: Project) => string;
  onOpenProject: (p: Project) => void;
  onPlayTrack: (t: Track, p: Project) => void;
  onOpenArtist: (a: ArtistProfile) => void;
};

export function GlobalSearch({ projects, likedTrackIds, artists, projectTag, onOpenProject, onPlayTrack, onOpenArtist }: Props) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const res = useMemo(() => {
    const nq = norm(q.trim());
    if (nq.length < 1) return null;
    const liked = new Set(likedTrackIds);

    const projs = projects
      .map((p) => ({ p, s: Math.max(score(p.title, nq), score(projectArtistLabel(p) || p.artist, nq) - 0.5) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 6)
      .map((x) => x.p);

    const seen = new Set<string>();
    const tracks: { t: Track; p: Project; liked: boolean; s: number }[] = [];
    for (const p of projects) {
      for (const t of p.tracks) {
        if (seen.has(t.id)) continue;
        const s = Math.max(score(t.title, nq), score(t.artist, nq) - 0.5, score(t.prod || "", nq) - 0.5);
        if (s <= 0) continue;
        seen.add(t.id);
        tracks.push({ t, p, liked: liked.has(t.id), s });
      }
    }
    tracks.sort((a, b) => Number(b.liked) - Number(a.liked) || b.s - a.s);

    const people = artists
      .map((a) => ({ a, s: Math.max(score(a.name, nq), score(a.handle, nq)) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 5)
      .map((x) => x.a);

    return { projs, tracks: tracks.slice(0, 8), people };
  }, [q, projects, likedTrackIds, artists]);

  const close = () => {
    setOpen(false);
    setQ("");
    inputRef.current?.blur();
  };
  const empty = res && !res.projs.length && !res.tracks.length && !res.people.length;

  return (
    <div className={`gsearch ${open && res ? "is-open" : ""}`} ref={rootRef}>
      <label className="gsearch-bar">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
          <circle cx="11" cy="11" r="7" />
          <line x1="20.5" y1="20.5" x2="16.2" y2="16.2" />
        </svg>
        <input
          ref={inputRef}
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          value={q}
          placeholder="¿Qué querés escuchar?"
          aria-label="Buscar proyectos, canciones y perfiles"
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") close();
          }}
        />
        {q && (
          <button type="button" className="gsearch-clear" aria-label="Borrar búsqueda" onClick={() => { setQ(""); inputRef.current?.focus(); }}>
            ✕
          </button>
        )}
      </label>

      {open && res && (
        <div className="gsearch-results" role="listbox">
          {empty && <p className="gsearch-empty">No encontré nada con “{q.trim()}”.</p>}

          {res.projs.length > 0 && <h5>Proyectos</h5>}
          {res.projs.map((p) => (
            <button type="button" key={`p-${p.id}`} className="gsearch-row" onClick={() => { close(); onOpenProject(p); }}>
              <span className="gsearch-cover" style={{ background: p.coverUrl ? `url(${p.coverUrl}) center / cover no-repeat` : `linear-gradient(135deg, ${p.c1}, ${p.c2})` }} />
              <span className="gsearch-text">
                <b>{p.title}</b>
                <small>{p.type} • {projectArtistLabel(p) || p.artist}</small>
              </span>
              <i className="gsearch-tag">{projectTag(p)}</i>
            </button>
          ))}

          {res.tracks.length > 0 && <h5>Canciones</h5>}
          {res.tracks.map(({ t, p, liked }) => (
            <button type="button" key={`t-${t.id}`} className="gsearch-row" onClick={() => { close(); onPlayTrack(t, p); }}>
              <span className="gsearch-cover" style={{ background: t.coverUrl || p.coverUrl ? `url(${t.coverUrl || p.coverUrl}) center / cover no-repeat` : `linear-gradient(135deg, ${p.c1}, ${p.c2})` }} />
              <span className="gsearch-text">
                <b>{t.title}</b>
                <small>Canción • {t.artist} • {p.title}</small>
              </span>
              {liked && <i className="gsearch-tag is-liked">♥ Me gusta</i>}
            </button>
          ))}

          {res.people.length > 0 && <h5>Perfiles</h5>}
          {res.people.map((a) => (
            <button type="button" key={`a-${a.id}`} className="gsearch-row" onClick={() => { close(); onOpenArtist(a); }}>
              <span className="gsearch-cover is-round" style={a.avatarUrl ? { background: `url(${a.avatarUrl}) center / cover no-repeat` } : { background: a.color || "#2c2c2e" }}>
                {!a.avatarUrl && (a.name || "?").charAt(0).toUpperCase()}
              </span>
              <span className="gsearch-text">
                <b>{a.name}</b>
                <small>Perfil • @{(a.handle || "").replace(/^@+/, "")}</small>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
