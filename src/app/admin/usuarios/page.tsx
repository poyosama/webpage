"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  agoEs,
  fetchAdminUserLibrary,
  fetchAdminUsers,
  fetchAdminUsersStats,
  isOnline,
  supabase,
  type AdminLibraryProject,
  type AdminLibraryTrack,
  type AdminUserRow,
  type AdminUserStats,
} from "@/lib/supabase";

type Filter = "todos" | "activos" | "escuchando" | "inactivos" | "con música";
type Sort = "actividad" | "tracks" | "escuchados" | "registro";
type NowPlaying = { track: AdminLibraryTrack; project: AdminLibraryProject; owner: string; queue: { track: AdminLibraryTrack; project: AdminLibraryProject }[] };

const fmtDur = (sec: number | null | undefined) => {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  return s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "—";
};
const VIS: Record<string, string> = { public: "Público", friends: "Amigos", private: "Privado", link: "Con link" };

/** Admin (@poyo): todos los registrados, quién está conectado, qué subió cada uno, sus números y para escucharlo */
export default function AdminUsuarios() {
  const [rows, setRows] = useState<AdminUserRow[] | null>(null);
  const [stats, setStats] = useState<Record<string, AdminUserStats>>({});
  const [statsMissing, setStatsMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("todos");
  const [sort, setSort] = useState<Sort>("actividad");
  const [q, setQ] = useState("");
  const [, setTick] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const [libs, setLibs] = useState<Record<string, { projects?: AdminLibraryProject[]; error?: string }>>({});
  const [now, setNow] = useState<NowPlaying | null>(null);
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
      setError("Iniciá sesión en El tablero con tu cuenta y volvé a esta página.");
      return;
    }
    const [r, st] = await Promise.all([fetchAdminUsers(), fetchAdminUsersStats()]);
    if (r.error) setError(/solo admin/.test(r.error) ? "Esta página es solo para el admin." : r.error);
    else {
      setError(null);
      setRows(r.rows);
    }
    setStatsMissing(Boolean(st.missing));
    if (!st.error) setStats(Object.fromEntries(st.rows.map((s) => [s.user_id, s])));
  }, []);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => document.visibilityState === "visible" && void load(), 20000);
    const t = window.setInterval(() => setTick((n) => n + 1), 15000);
    return () => {
      window.clearInterval(id);
      window.clearInterval(t);
    };
  }, [load]);

  const toggleUser = (userId: string) => {
    const next = openId === userId ? null : userId;
    setOpenId(next);
    if (next && !libs[next]?.projects) {
      void fetchAdminUserLibrary(next).then((r) => setLibs((prev) => ({ ...prev, [next]: r.error ? { error: r.error } : { projects: r.projects } })));
    }
  };

  const playTrack = (track: AdminLibraryTrack, project: AdminLibraryProject, owner: string, all: AdminLibraryProject[]) => {
    if (!track.audio_url) return;
    if (now?.track.id === track.id) {
      const el = audioRef.current;
      if (el) void (el.paused ? el.play().catch(() => {}) : el.pause());
      return;
    }
    // la fila: todo lo que se puede escuchar de esa persona, en orden
    const queue = all.flatMap((p) => p.tracks.filter((t) => t.audio_url).map((t) => ({ track: t, project: p })));
    setNow({ track, project, owner, queue });
  };
  const step = (dir: 1 | -1) => {
    if (!now) return;
    const i = now.queue.findIndex((e) => e.track.id === now.track.id);
    const n = now.queue[i + dir];
    if (n) setNow({ ...now, track: n.track, project: n.project });
    else if (dir === 1) setPlaying(false);
  };
  const stepRef = useRef(step);
  stepRef.current = step;

  // Cambió el track: cargarlo y darle play (el <audio> es uno solo)
  useEffect(() => {
    const el = audioRef.current;
    if (!el || !now?.track.audio_url) return;
    if (el.src !== now.track.audio_url) el.src = now.track.audio_url;
    void el.play().catch(() => {});
    if ("mediaSession" in navigator) {
      try {
        const art = now.track.cover_url || now.project.cover_url;
        navigator.mediaSession.metadata = new MediaMetadata({
          title: now.track.title,
          artist: now.track.artist || now.project.artist || now.owner,
          album: now.project.title,
          artwork: art ? [{ src: art.startsWith("/") ? window.location.origin + art : art, sizes: "512x512" }] : [],
        });
        navigator.mediaSession.setActionHandler("nexttrack", () => stepRef.current(1));
        navigator.mediaSession.setActionHandler("previoustrack", () => stepRef.current(-1));
      } catch {}
    }
  }, [now?.track.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const live = (r: AdminUserRow) => r.is_playing && isOnline(r.last_seen);
  const totals = useMemo(() => {
    const all = rows || [];
    // (sin filas no se lee el reloj: la página se arma primero en el servidor)
    const day = all.length ? Date.now() - 86400000 : 0;
    const st = Object.values(stats);
    return {
      total: all.length,
      online: all.filter((r) => isOnline(r.last_seen)).length,
      listening: all.filter(live).length,
      today: all.filter((r) => r.last_seen && new Date(r.last_seen).getTime() > day).length,
      projects: st.reduce((n, s) => n + s.projects, 0),
      tracks: st.reduce((n, s) => n + s.tracks, 0),
      plays: st.reduce((n, s) => n + s.plays_received, 0),
      uploaders: st.filter((s) => s.tracks > 0).length,
    };
  }, [rows, stats]);

  const list = (rows || [])
    .filter((r) => {
      if (filter === "activos" && !isOnline(r.last_seen)) return false;
      if (filter === "escuchando" && !live(r)) return false;
      if (filter === "inactivos" && isOnline(r.last_seen)) return false;
      if (filter === "con música" && !(stats[r.user_id]?.tracks > 0)) return false;
      if (q) {
        const hay = `${r.handle || ""} ${r.name || ""} ${r.email || ""}`.toLowerCase();
        if (!hay.includes(q.toLowerCase())) return false;
      }
      return true;
    })
    .map((r, i) => ({ r, i }))
    .sort((a, b) => {
      const sa = stats[a.r.user_id];
      const sb = stats[b.r.user_id];
      if (sort === "tracks") return (sb?.tracks || 0) - (sa?.tracks || 0) || a.i - b.i;
      if (sort === "escuchados") return (sb?.plays_received || 0) - (sa?.plays_received || 0) || a.i - b.i;
      if (sort === "registro") return new Date(b.r.registered_at).getTime() - new Date(a.r.registered_at).getTime();
      return a.i - b.i; // actividad: el orden en que llega del servidor
    })
    .map((x) => x.r);

  const hasStats = Object.keys(stats).length > 0;

  return (
    <main className={`au-page ${now ? "has-player" : ""}`}>
      <style>{`
        .au-page{min-height:100dvh;background:#09090b;color:#f4f4f5;font:14px/1.5 -apple-system,system-ui,sans-serif;padding:32px 16px 60px}
        .au-page.has-player{padding-bottom:150px}
        .au-wrap{max-width:1100px;margin:0 auto}
        .au-kicker{font:600 11px ui-monospace,monospace;letter-spacing:.14em;opacity:.55;margin:0}
        .au-page h1{margin:4px 0 18px;font-size:28px}
        .au-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:18px}
        .au-stat{background:#141418;border:1px solid #232329;border-radius:14px;padding:12px 14px}
        .au-stat b{display:block;font-size:26px;font-variant-numeric:tabular-nums}
        .au-stat span{font-size:12px;color:#a1a1aa}
        .au-tools{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;align-items:center}
        .au-tools button,.au-tools select{border:1px solid #2a2a31;background:#141418;color:#d4d4d8;border-radius:99px;padding:6px 12px;font:inherit;cursor:pointer}
        .au-tools button.on{background:#f4f4f5;color:#09090b;border-color:#f4f4f5}
        .au-tools input{flex:1;min-width:160px;background:#141418;border:1px solid #2a2a31;color:#f4f4f5;border-radius:10px;padding:8px 10px;font:inherit}
        .au-list{display:flex;flex-direction:column;gap:6px}
        .au-card{background:#111114;border:1px solid #1e1e24;border-radius:14px;overflow:hidden}
        .au-card.open{border-color:#3a3a44}
        .au-row{display:grid;grid-template-columns:44px minmax(0,1.3fr) minmax(0,1fr) minmax(0,1.6fr) 20px;gap:12px;align-items:center;padding:10px 12px;width:100%;text-align:left;background:none;border:0;color:inherit;font:inherit;cursor:pointer}
        .au-row:hover{background:#15151a}
        .au-chev{color:#6b6b73;transition:transform .18s ease}
        .au-card.open .au-chev{transform:rotate(90deg)}
        .au-av{position:relative;width:44px;height:44px;border-radius:50%;background:#232329;display:grid;place-items:center;font-weight:700}
        .au-av img{width:100%;height:100%;border-radius:50%;object-fit:cover}
        .au-av i{position:absolute;right:0;bottom:0;width:12px;height:12px;border-radius:50%;background:#22c55e;border:2px solid #111114}
        .au-who b{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .au-who small,.au-when small{display:block;color:#8b8b93;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .au-when b{font-weight:600}
        .au-when .on{color:#4ade80}
        .au-nums{display:flex;gap:6px;flex-wrap:wrap;margin-top:4px}
        .au-nums span{font-size:11.5px;background:#1b1b21;border:1px solid #26262d;border-radius:99px;padding:1px 8px;color:#c4c4cc;white-space:nowrap}
        .au-nums span b{display:inline;font-weight:700;color:#f4f4f5}
        .au-nums span.zero{opacity:.45}
        .au-now{display:flex;gap:10px;align-items:center;min-width:0}
        .au-now img{width:38px;height:38px;border-radius:7px;object-fit:cover;flex:none}
        .au-now div{min-width:0}
        .au-now b{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600}
        .au-now small{display:block;color:#8b8b93;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .au-live{color:#4ade80;font:600 10px ui-monospace,monospace;letter-spacing:.12em}
        .au-err{background:#1c1416;border:1px solid #4c1d24;color:#fecaca;border-radius:12px;padding:12px 14px}
        .au-warn{background:#1c1a12;border:1px solid #4a3f14;color:#fde68a;border-radius:12px;padding:10px 14px;margin-bottom:12px;font-size:13px}
        .au-detail{border-top:1px solid #1e1e24;padding:14px 12px 16px;background:#0d0d10;animation:auIn .2s ease both}
        @keyframes auIn{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}
        .au-kpis{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px;margin-bottom:14px}
        .au-kpi{background:#141418;border:1px solid #232329;border-radius:12px;padding:8px 10px}
        .au-kpi b{display:block;font-size:20px;font-variant-numeric:tabular-nums}
        .au-kpi span{font-size:11.5px;color:#a1a1aa}
        .au-proj{border:1px solid #1e1e24;border-radius:12px;margin-top:8px;overflow:hidden;background:#111114}
        .au-proj-head{display:flex;gap:12px;align-items:center;padding:10px}
        .au-proj-head img,.au-proj-head .ph{width:52px;height:52px;border-radius:9px;object-fit:cover;flex:none;background:#232329}
        .au-proj-head b{display:block;font-size:15px}
        .au-proj-head small{color:#8b8b93;font-size:12px}
        .au-badge{display:inline-block;font:600 10px ui-monospace,monospace;letter-spacing:.06em;border-radius:99px;padding:1px 7px;border:1px solid #33333b;color:#c4c4cc;margin-left:6px;vertical-align:middle}
        .au-badge.public{border-color:#14532d;color:#86efac}
        .au-badge.private{border-color:#3f3f46;color:#a1a1aa}
        .au-badge.warn{border-color:#7f1d1d;color:#fca5a5}
        .au-track{display:grid;grid-template-columns:34px minmax(0,1fr) auto;gap:10px;align-items:center;padding:6px 10px;border-top:1px solid #19191e;width:100%;background:none;border-left:0;border-right:0;border-bottom:0;color:inherit;font:inherit;text-align:left;cursor:pointer}
        .au-track:hover{background:#16161b}
        .au-track:disabled{cursor:default;opacity:.5}
        .au-track.on{background:#172019}
        .au-track.on .au-tt b{color:#4ade80}
        .au-play{width:30px;height:30px;border-radius:50%;background:#1f1f26;display:grid;place-items:center;font-size:11px}
        .au-track.on .au-play{background:#4ade80;color:#052e16}
        .au-tt{min-width:0}
        .au-tt b{display:block;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .au-tt small{display:block;color:#8b8b93;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .au-tm{color:#8b8b93;font-size:12px;font-variant-numeric:tabular-nums;white-space:nowrap;text-align:right}
        .au-player{position:fixed;left:0;right:0;bottom:0;z-index:20;background:rgba(17,17,20,.96);backdrop-filter:blur(14px);border-top:1px solid #2a2a31;padding:10px 16px calc(10px + env(safe-area-inset-bottom))}
        .au-player-in{max-width:1100px;margin:0 auto;display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1.4fr) auto;gap:12px;align-items:center}
        .au-player-meta{display:flex;gap:10px;align-items:center;min-width:0}
        .au-player-meta img{width:42px;height:42px;border-radius:8px;object-fit:cover;flex:none}
        .au-player-meta b,.au-player-meta small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .au-player-meta small{color:#8b8b93;font-size:12px}
        .au-player button{border:1px solid #2a2a31;background:#141418;color:#f4f4f5;border-radius:99px;min-width:36px;height:36px;font:inherit;cursor:pointer}
        .au-player audio{width:100%;height:36px}
        @media (max-width:760px){
          .au-stats{grid-template-columns:repeat(2,1fr)}
          .au-row{grid-template-columns:44px minmax(0,1fr) 16px;row-gap:6px}
          .au-when,.au-now{grid-column:2}
          .au-chev{grid-column:3;grid-row:1}
          .au-kpis{grid-template-columns:repeat(3,minmax(0,1fr))}
          .au-player-in{grid-template-columns:minmax(0,1fr) auto}
          .au-player audio{grid-column:1 / -1;grid-row:2}
          .au-player .au-close{display:none}
          .au-page.has-player{padding-bottom:190px}
        }
      `}</style>
      <div className="au-wrap">
        <p className="au-kicker">EL TABLERO · ADMIN</p>
        <h1>Usuarios</h1>
        {error && <p className="au-err">{error}</p>}
        {!error && (
          <>
            {statsMissing && (
              <p className="au-warn">
                Para ver los proyectos y los números de cada usuario falta aplicar <code>supabase/migration_admin_library.sql</code> en la base.
              </p>
            )}
            <div className="au-stats">
              <div className="au-stat"><b>{totals.total}</b><span>registrados</span></div>
              <div className="au-stat"><b>{totals.online}</b><span>conectados ahora</span></div>
              <div className="au-stat"><b>{totals.listening}</b><span>escuchando ahora</span></div>
              <div className="au-stat"><b>{totals.today}</b><span>activos en 24 h</span></div>
              {hasStats && (
                <>
                  <div className="au-stat"><b>{totals.projects}</b><span>proyectos subidos</span></div>
                  <div className="au-stat"><b>{totals.tracks}</b><span>tracks subidos</span></div>
                  <div className="au-stat"><b>{totals.uploaders}</b><span>usuarios con música</span></div>
                  <div className="au-stat"><b>{totals.plays}</b><span>reproducciones</span></div>
                </>
              )}
            </div>
            <div className="au-tools">
              {(["todos", "activos", "escuchando", "inactivos", ...(hasStats ? ["con música"] : [])] as Filter[]).map((f) => (
                <button key={f} type="button" className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
                  {f[0].toUpperCase() + f.slice(1)}
                </button>
              ))}
              {hasStats && (
                <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Ordenar">
                  <option value="actividad">Orden: actividad</option>
                  <option value="tracks">Orden: más tracks</option>
                  <option value="escuchados">Orden: más escuchados</option>
                  <option value="registro">Orden: registro</option>
                </select>
              )}
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar @usuario, nombre o mail" />
            </div>
            {rows === null && <p>Cargando…</p>}
            <div className="au-list">
              {list.map((r) => {
                const handle = (r.handle || "").replace(/^@+/, "");
                const on = isOnline(r.last_seen);
                const isLive = live(r);
                const st = stats[r.user_id];
                const open = openId === r.user_id;
                const lib = libs[r.user_id];
                const who = handle ? `@${handle}` : r.name || r.email || "usuario";
                return (
                  <div key={r.user_id} className={`au-card ${open ? "open" : ""}`}>
                    <button type="button" className="au-row" onClick={() => toggleUser(r.user_id)} aria-expanded={open}>
                      <div className="au-av">
                        {r.avatar_url ? <img decoding="async" src={r.avatar_url} alt="" /> : (r.name || handle || r.email || "?").charAt(0).toUpperCase()}
                        {on && <i />}
                      </div>
                      <div className="au-who">
                        <b>{handle ? `@${handle}` : "(sin perfil)"} {r.name && <span style={{ fontWeight: 400, color: "#a1a1aa" }}>· {r.name}</span>}</b>
                        <small>{r.email}</small>
                        <small>
                          {r.account_type || "—"} · se registró {agoEs(r.registered_at)}
                        </small>
                        <small style={{ color: r.entry === "sin_pase" ? "#f87171" : "#8b8b93" }}>
                          {r.entry === "pase"
                            ? `Entró con el pase ${r.invite_code}${r.invited_by ? ` de ${r.invited_by}` : ""}`
                            : r.entry === "admin"
                              ? "Admin"
                              : r.entry === "anterior"
                                ? "Cuenta anterior a los pases"
                                : "Sin pase (se borra sola)"}
                        </small>
                        {st && (
                          <div className="au-nums">
                            <span className={st.projects ? "" : "zero"}><b>{st.projects}</b> {st.projects === 1 ? "proyecto" : "proyectos"}</span>
                            <span className={st.tracks ? "" : "zero"}><b>{st.tracks}</b> {st.tracks === 1 ? "track" : "tracks"}</span>
                            <span className={st.plays_received ? "" : "zero"}><b>{st.plays_received}</b> reprod.</span>
                          </div>
                        )}
                      </div>
                      <div className="au-when">
                        {on ? <b className="on">● Conectado</b> : <b>{r.last_seen ? `Visto ${agoEs(r.last_seen)}` : "Sin actividad registrada"}</b>}
                        <small>Último login: {agoEs(r.last_sign_in_at)}</small>
                        {r.device && <small>Dispositivo: {r.device}</small>}
                        {st?.last_upload && <small>Último track subido: {agoEs(st.last_upload)}</small>}
                      </div>
                      <div className="au-now">
                        {r.track_title ? (
                          <>
                            {r.cover_url && <img decoding="async" loading="lazy" src={r.cover_url} alt="" />}
                            <div>
                              {isLive ? <span className="au-live">▶ ESCUCHANDO AHORA</span> : <small>Lo último que escuchó</small>}
                              <b>{r.track_title}</b>
                              <small>{[r.artist, r.project_title].filter(Boolean).join(" · ")}</small>
                            </div>
                          </>
                        ) : (
                          <small style={{ color: "#6b6b73" }}>—</small>
                        )}
                      </div>
                      <span className="au-chev" aria-hidden>›</span>
                    </button>
                    {open && (
                      <div className="au-detail">
                        {st && (
                          <div className="au-kpis">
                            <div className="au-kpi"><b>{st.projects}</b><span>proyectos ({st.public_projects} públicos)</span></div>
                            <div className="au-kpi"><b>{st.tracks}</b><span>tracks ({st.tracks_lossless} con WAV)</span></div>
                            <div className="au-kpi"><b>{st.plays_received}</b><span>reprod. recibidas</span></div>
                            <div className="au-kpi"><b>{st.listeners}</b><span>personas que lo escucharon</span></div>
                            <div className="au-kpi"><b>{st.likes_received}</b><span>♥ recibidos · {st.followers} seguidores</span></div>
                            <div className="au-kpi"><b>{st.plays_made}</b><span>veces que escuchó a otros</span></div>
                          </div>
                        )}
                        {st && st.tracks > st.tracks_with_audio && (
                          <p className="au-warn" style={{ marginBottom: 8 }}>
                            {st.tracks - st.tracks_with_audio} {st.tracks - st.tracks_with_audio === 1 ? "track quedó" : "tracks quedaron"} sin audio (subida que no terminó).
                          </p>
                        )}
                        {!lib && <p style={{ color: "#8b8b93" }}>Cargando lo que subió…</p>}
                        {lib?.error && <p className="au-err">{/could not find|does not exist/i.test(lib.error) ? "Falta aplicar la migración del panel." : lib.error}</p>}
                        {lib?.projects && lib.projects.length === 0 && <p style={{ color: "#8b8b93" }}>No subió nada todavía.</p>}
                        {lib?.projects?.map((p) => (
                          <div key={p.id} className="au-proj">
                            <div className="au-proj-head">
                              {p.cover_url ? <img decoding="async" loading="lazy" src={p.cover_url} alt="" /> : <div className="ph" />}
                              <div style={{ minWidth: 0 }}>
                                <b>
                                  {p.title || "(sin título)"}
                                  <span className={`au-badge ${p.visibility === "public" ? "public" : "private"}`}>{VIS[p.visibility || ""] || p.visibility || "—"}</span>
                                </b>
                                <small>
                                  {[p.type, `${p.tracks.length} ${p.tracks.length === 1 ? "track" : "tracks"}`, `creado ${agoEs(p.created_at)}`].filter(Boolean).join(" · ")}
                                </small>
                              </div>
                            </div>
                            {p.tracks.map((t, i) => {
                              const isNow = now?.track.id === t.id;
                              return (
                                <button
                                  key={t.id}
                                  type="button"
                                  className={`au-track ${isNow ? "on" : ""}`}
                                  disabled={!t.audio_url}
                                  onClick={() => playTrack(t, p, who, lib.projects || [])}
                                >
                                  <span className="au-play">{isNow && playing ? "❚❚" : t.audio_url ? "▶" : i + 1}</span>
                                  <span className="au-tt">
                                    <b>
                                      {t.title || "(sin título)"}
                                      {t.original_audio_url && <span className="au-badge">WAV</span>}
                                      {!t.has_audio && <span className="au-badge warn">SIN AUDIO</span>}
                                      {t.has_audio && !t.audio_url && <span className="au-badge warn">AUDIO VIEJO</span>}
                                    </b>
                                    <small>{[t.artist, t.feat && `feat. ${t.feat}`, t.prod && `prod. ${t.prod}`].filter(Boolean).join(" · ") || "—"}</small>
                                  </span>
                                  <span className="au-tm">
                                    {fmtDur(t.duration_sec)}
                                    <br />
                                    {t.plays} ▶ · {t.likes} ♥
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <p style={{ color: "#6b6b73", fontSize: 12, marginTop: 16 }}>
              "Conectado" = la app abierta en los últimos 2 minutos. La actividad se empezó a registrar el 18/11/2026: los que no entraron desde entonces figuran sin actividad. Tocá un usuario para ver lo que subió y escucharlo (incluye sus proyectos privados; escuchar desde acá no suma reproducciones).
            </p>
          </>
        )}
      </div>
      <div className="au-player" hidden={!now}>
        <div className="au-player-in">
          <div className="au-player-meta">
            {(now?.track.cover_url || now?.project.cover_url) && <img decoding="async" src={now?.track.cover_url || now?.project.cover_url || ""} alt="" />}
            <div style={{ minWidth: 0 }}>
              <b>{now?.track.title}</b>
              <small>{[now?.owner, now?.project.title].filter(Boolean).join(" · ")}</small>
            </div>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button type="button" onClick={() => step(-1)} aria-label="Anterior">⏮</button>
            <button type="button" onClick={() => step(1)} aria-label="Siguiente">⏭</button>
          </div>
          <audio
            ref={audioRef}
            controls
            preload="auto"
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => stepRef.current(1)}
          />
          <button
            type="button"
            className="au-close"
            aria-label="Cerrar reproductor"
            onClick={() => {
              audioRef.current?.pause();
              setNow(null);
            }}
          >
            ✕
          </button>
        </div>
      </div>
    </main>
  );
}
