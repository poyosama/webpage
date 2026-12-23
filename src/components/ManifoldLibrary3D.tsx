"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { type Project, projectArtistLabel } from "@/lib/mock";
import { sfx } from "@/lib/sfx";
import "./library-polish.css";
import { useProjectDrag, FolderCover, type FolderItem, type DropTarget } from "./libraryFolders";

export default function ManifoldLibrary3D({
  projects: allProjects,
  selectedProjectId: selectedProjectIdProp,
  viewMode = "list",
  onChangeViewMode,
  onSelectProject: onSelectProjectProp,
  onDiveIntoProject: onDiveIntoProjectProp,
  onOpenCreateProject,
  onDeleteProject,
  onUploadProjectVideo,
  onUploadProjectTrack,
  compact = false,
  hideSwitcher = false,
  savedCount,
  onOpenSaved,
  dropTargetProjectId = null,
  transferAnimation = null,
  folders = null,
  folderOf = {},
  meId,
  onFolderDrop,
  onRenameFolder,
  onUngroupFolder,
}: {
  projects: Project[];
  selectedProjectId: string;
  viewMode?: "list" | "manifold" | "disc-row";
  onChangeViewMode?: (mode: "list" | "manifold" | "disc-row") => void;
  onSelectProject: (p: Project) => void;
  onDiveIntoProject?: (p: Project) => void;
  onOpenCreateProject?: () => void;
  onDeleteProject?: (projectId: string) => void;
  onUploadProjectVideo?: (projectId: string, file: File) => void;
  onUploadProjectTrack?: (projectId: string, file: File) => void;
  compact?: boolean;
  hideSwitcher?: boolean;
  /** Proyectos ajenos guardados: botón "Guardados" en el switcher (si viene onOpenSaved) */
  savedCount?: number;
  onOpenSaved?: () => void;
  dropTargetProjectId?: string | null;
  transferAnimation?: { trackTitle: string; targetProjectId: string } | null;
  /** Carpetas (null = sin carpetas: falta la migración o no es la Biblioteca) */
  folders?: FolderItem[] | null;
  /** En qué carpeta tiene este usuario cada proyecto */
  folderOf?: Record<string, string>;
  meId?: string;
  onFolderDrop?: (projectId: string, target: DropTarget) => void;
  onRenameFolder?: (folderId: string, title: string) => void;
  onUngroupFolder?: (folderId: string) => void;
}) {
  // ---- Carpetas: estado compartido entre la vista de tapas y la rueda ----
  const [openFolderId, setOpenFolderId] = useState<string | null>(null);
  const [focusFolderKey, setFocusFolderKey] = useState<string | null>(null);
  const foldersOn = Array.isArray(folders) && !!onFolderDrop;
  const folderIds = new Set((folders || []).map((f) => f.id));
  const folderKey = (id: string) => `__folder__:${id}`;
  const isFolderKey = (id: string) => id.startsWith("__folder__:");
  const inFolder = (p: Project) => {
    const f = folderOf[p.id];
    return f && folderIds.has(f) ? f : null;
  };
  const openFolder = openFolderId ? (folders || []).find((f) => f.id === openFolderId) || null : null;
  const [modeForFolders, setModeForFolders] = useState<"wheel" | "grid">("grid");
  /** Lista que ve la rueda: carpetas como un vinilo más + proyectos sueltos (o los de la carpeta abierta) */
  const projects: Project[] = (() => {
    if (!foldersOn || modeForFolders !== "wheel") return allProjects;
    if (openFolder) return allProjects.filter((p) => inFolder(p) === openFolder.id);
    const folderVinyls: Project[] = (folders || [])
      .map((f) => {
        const inside = allProjects.filter((p) => inFolder(p) === f.id);
        if (!inside.length) return null;
        const first = inside[0];
        return {
          ...first,
          id: folderKey(f.id),
          title: f.title,
          artist: `Carpeta · ${inside.length} ${inside.length === 1 ? "proyecto" : "proyectos"}`,
          type: "Carpeta" as unknown as Project["type"],
          coverUrl: inside.find((x) => x.coverUrl)?.coverUrl,
          tracks: inside.flatMap((x) => x.tracks),
          videos: [],
          spotifyUrl: undefined,
        } as Project;
      })
      .filter(Boolean) as Project[];
    return [...folderVinyls, ...allProjects.filter((p) => !inFolder(p))];
  })();
  const selectedProjectId = focusFolderKey || selectedProjectIdProp;
  const onSelectProject = (p: Project) => {
    if (isFolderKey(p.id)) {
      setFocusFolderKey(p.id);
      return;
    }
    setFocusFolderKey(null);
    onSelectProjectProp(p);
  };
  const onDiveIntoProject = onDiveIntoProjectProp
    ? (p: Project) => {
        if (isFolderKey(p.id)) {
          setFocusFolderKey(null);
          setOpenFolderId(p.id.slice("__folder__:".length));
          return;
        }
        onDiveIntoProjectProp(p);
      }
    : undefined;

  const activeProject =
    projects.find((p) => p.id === selectedProjectId) || projects[0] || null;


  const selectedIndex = Math.max(
    0,
    projects.findIndex((p) => p.id === selectedProjectId)
  );
  const [arcOffset, setArcOffset] = useState<number>(selectedIndex);
  const [confirmDeleteProjectId, setConfirmDeleteProjectId] = useState<string | null>(null);
  // ---- Carpetas (vista de tapas) ----
  const [editingFolderTitle, setEditingFolderTitle] = useState<string | null>(null);
  const canFolder = (p: Project) => foldersOn && !!meId && !isFolderKey(p.id);
  const { drag, over, dragHandlers, suppressClick } = useProjectDrag((projectId, target) => {
    onFolderDrop?.(projectId, target);
  });
  useEffect(() => {
    if (openFolderId && !folderIds.has(openFolderId)) setOpenFolderId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folders, openFolderId]);
  const gridProjects = !foldersOn
    ? allProjects
    : openFolder
    ? allProjects.filter((p) => inFolder(p) === openFolder.id)
    : allProjects.filter((p) => !inFolder(p));
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(false);

  const modeOf = (v: "list" | "manifold" | "disc-row"): "list" | "grid" | "wheel" => (v === "manifold" ? "grid" : v === "disc-row" ? "wheel" : "list");
  const [activeMode, setActiveMode] = useState<"list" | "grid" | "wheel">(compact || hideSwitcher ? "grid" : modeOf(viewMode));
  const isList = activeMode === "list";
  // La lista de la rueda (con carpetas) depende de la vista
  useEffect(() => {
    setModeForFolders(activeMode === "wheel" ? "wheel" : "grid");
    setFocusFolderKey(null);
  }, [activeMode]);

  useEffect(() => {
    if (compact || hideSwitcher) {
      setActiveMode("grid");
      return;
    }
    setActiveMode(modeOf(viewMode));
  }, [viewMode, compact, hideSwitcher]);

  const activeCanvasClip = activeProject?.videos?.find((v) => Boolean(v.url)) || null;
  const isCanvasImage = Boolean(
    activeCanvasClip?.url &&
      (activeCanvasClip.mediaType === "image" ||
        /\.(gif|png|jpe?g|webp|avif)$/i.test(activeCanvasClip.url))
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const updateMobile = () => setIsMobileViewport(window.innerWidth <= 720);
    updateMobile();
    window.addEventListener("resize", updateMobile);
    return () => window.removeEventListener("resize", updateMobile);
  }, []);

  useEffect(() => {
    if (confirmDeleteProjectId) {
      const timer = setTimeout(() => setConfirmDeleteProjectId(null), 3500);
      return () => clearTimeout(timer);
    }
  }, [confirmDeleteProjectId]);

  const arcDragRef = useRef<{
    dragging: boolean;
    startY: number;
    startX: number;
    startOff: number;
    moved: boolean;
    justDragged: boolean;
  }>({
    dragging: false,
    startY: 0,
    startX: 0,
    startOff: 0,
    moved: false,
    justDragged: false,
  });

  // Arrastre de la rueda: el dedo manda 1:1. Mientras se arrastra no hay transición CSS (si no, cada
  // movimiento reinicia una animación y se siente trabado) y se dibuja como mucho una vez por cuadro.
  const wheelViewportRef = useRef<HTMLDivElement | null>(null);
  const arcOffsetRef = useRef<number>(selectedIndex);
  const arcRafRef = useRef<number>(0);
  const setWheelDragging = (on: boolean) => {
    wheelViewportRef.current?.classList.toggle("is-dragging", on);
  };
  /** Estilo de una tarjeta de la rueda según qué tan lejos está del centro (lo usan el render y el arrastre) */
  const wheelCardStyle = (delta: number, isFocused: boolean) => {
    const absDelta = Math.abs(delta);
    const angleDeg = delta * (isMobileViewport ? 14 : compact ? 15 : 15.5);
    const angleRad = (angleDeg * Math.PI) / 180;
    const radiusX = isMobileViewport ? 115 : compact ? 175 : 255;
    const radiusY = isMobileViewport ? 145 : compact ? 170 : 235;
    // el del centro sale un poquito hacia afuera (de forma gradual, sin salto)
    const focusPush = (isMobileViewport ? 14 : compact ? 16 : 24) * Math.max(0, 1 - absDelta / 0.5);
    const tx = (Math.cos(angleRad) - 1) * radiusX + focusPush;
    const ty = Math.sin(angleRad) * radiusY;
    const rotZ = angleDeg * 0.72;
    const scale = Math.max(0.74, 1 - absDelta * 0.075);
    // Opacidad: el del centro entero, el de al lado casi entero, el siguiente se va apagando, el resto invisible
    const opacity =
      absDelta <= 0.35
        ? 1
        : absDelta <= 1.25
        ? Math.max(0.85, 1 - (absDelta - 0.35) * 0.14)
        : absDelta <= 2.35
        ? Math.max(0.06, 0.85 - ((absDelta - 1.25) / 1.1) * 0.78)
        : 0;
    // En el celu sin blur/brillo: recalcular filtros en cada cuadro es lo que más traba al arrastrar
    const blurPx = absDelta <= 1.15 ? 0 : Math.min(4.5, (absDelta - 1.15) * 3.2);
    const brightnessVal = isFocused ? 1 : Math.max(0.68, 0.94 - absDelta * 0.12);
    return {
      transform: `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0px) rotate(${rotZ.toFixed(2)}deg) scale(${scale.toFixed(3)})`,
      zIndex: Math.round(35 - absDelta * 6),
      opacity,
      filter: isMobileViewport
        ? "none"
        : `${blurPx > 0 ? `blur(${blurPx.toFixed(1)}px) ` : ""}brightness(${brightnessVal.toFixed(2)})`,
      pointerEvents: (absDelta > 2.35 ? "none" : "auto") as "none" | "auto",
      // los que quedan lejos ni se pintan
      visibility: (absDelta > 3.2 ? "hidden" : "visible") as "hidden" | "visible",
    };
  };
  /** Mueve la rueda escribiendo directo en el DOM (sin pasar por React): es lo que corre en cada cuadro del arrastre */
  const applyWheel = (offset: number) => {
    const root = wheelViewportRef.current;
    if (!root) return;
    const focused = Math.round(offset);
    root.querySelectorAll<HTMLElement>("[data-wheel-idx]").forEach((el) => {
      const idx = Number(el.dataset.wheelIdx);
      const st = wheelCardStyle(idx - offset, idx === focused);
      el.style.transform = st.transform;
      el.style.zIndex = String(st.zIndex);
      el.style.opacity = String(st.opacity);
      el.style.filter = st.filter;
      el.style.pointerEvents = st.pointerEvents;
      el.style.visibility = st.visibility;
    });
    const slider = root.querySelector<HTMLInputElement>(".vinyl-arc-slider");
    if (slider) {
      if (document.activeElement !== slider || Math.abs(Number(slider.value) - offset) > 0.02) slider.value = String(offset);
      slider.style.setProperty("--fill", `${(offset / Math.max(1, Number(slider.max) || 1)) * 100}%`);
    }
  };
  const arcRoundedRef = useRef<number>(selectedIndex);
  const queueArcOffset = (value: number) => {
    arcOffsetRef.current = value;
    if (arcRafRef.current) return;
    arcRafRef.current = requestAnimationFrame(() => {
      arcRafRef.current = 0;
      const v = arcOffsetRef.current;
      applyWheel(v);
      // React solo se entera cuando cambia el vinilo del centro (contador, foco)
      if (Math.round(v) !== arcRoundedRef.current) {
        arcRoundedRef.current = Math.round(v);
        setArcOffset(v);
      }
    });
  };
  const commitArcOffset = (value: number) => {
    if (arcRafRef.current) {
      cancelAnimationFrame(arcRafRef.current);
      arcRafRef.current = 0;
    }
    arcOffsetRef.current = value;
    arcRoundedRef.current = Math.round(value);
    setWheelDragging(false);
    applyWheel(value);
    setArcOffset(value);
  };
  useEffect(() => () => cancelAnimationFrame(arcRafRef.current), []);
  useEffect(() => {
    if (arcRafRef.current || arcDragRef.current.moved && arcDragRef.current.dragging) return;
    arcOffsetRef.current = arcOffset;
    arcRoundedRef.current = Math.round(arcOffset);
    // por si el DOM quedó con lo último que escribió el arrastre
    if (!wheelViewportRef.current?.classList.contains("is-dragging")) applyWheel(arcOffset);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arcOffset, isMobileViewport, activeMode, projects.length]);

  // Centrar la rueda solo si cambia la selección o la lista real de proyectos (no en cada redibujo:
  // mientras suena un track la app se redibuja varias veces por segundo y te sacaba del vinilo "+ Crear")
  const projectIdsKey = projects.map((p) => p.id).join("|");
  useEffect(() => {
    const idx = projects.findIndex((p) => p.id === selectedProjectId);
    if (idx >= 0 && !arcDragRef.current.dragging) {
      setArcOffset(idx);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProjectId, projectIdsKey]);

  const hasCreateSlot = Boolean(onOpenCreateProject);
  const totalWheelItemsCount = projects.length + (hasCreateSlot ? 1 : 0);

  // Slider de la rueda (celu): mueve la rueda en continuo y al soltar encastra en un proyecto
  const sliderTickRef = useRef<number>(-1);
  const scrubVinylArc = (value: number) => {
    const rounded = Math.round(value);
    if (rounded !== sliderTickRef.current) {
      sliderTickRef.current = rounded;
      sfx.tick();
    }
    setWheelDragging(true);
    queueArcOffset(value);
  };
  const releaseVinylArc = (value: number) => {
    const maxIdx = Math.max(0, totalWheelItemsCount - 1);
    const snapped = Math.max(0, Math.min(maxIdx, Math.round(value)));
    commitArcOffset(snapped);
    if (snapped < projects.length) {
      const targetProj = projects[snapped];
      if (targetProj) onSelectProject(targetProj);
    }
  };

  const stepVinylArc = (dir: -1 | 1) => {
    if (totalWheelItemsCount === 0) return;
    const maxIdx = Math.max(0, totalWheelItemsCount - 1);
    const nextIdx = Math.max(
      0,
      Math.min(maxIdx, Math.round(arcOffset) + dir)
    );
    sfx.tick();
    setArcOffset(nextIdx);
    if (nextIdx < projects.length) {
      const targetProj = projects[nextIdx];
      if (targetProj) {
        onSelectProject(targetProj);
      }
    }
  };

  // "Subir track" / "Subir Canva" del proyecto activo. En compu van abajo de la rueda; en el celu, adentro de la
  // tarjeta del proyecto (abajo chocaban con el reproductor).
  const renderUploadActions = () =>
    activeProject ? (
      <>
          {onUploadProjectTrack && (
            <label className="apple-btn ghost library-action-btn" onMouseEnter={() => sfx.hover()}>
              <span>+ Subir track</span>
              <input
                type="file"
                accept=".wav,.mp3,.m4a,.flac,.aac,.ogg,.aiff,.alac,.opus,audio/wav,audio/x-wav,audio/wave,audio/mpeg,audio/mp3,audio/mp4,audio/x-m4a,audio/aac,audio/flac,application/octet-stream"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    sfx.drop();
                    onUploadProjectTrack(activeProject.id, file);
                    e.target.value = "";
                  }
                }}
              />
            </label>
          )}

          {onUploadProjectVideo && (
            <label
              className="apple-btn primary library-action-btn library-canvas-btn"
              onMouseEnter={() => sfx.hover()}
              title="Subir Canva (Video o Imagen)"
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
                <circle cx="9" cy="9" r="2" />
                <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
              </svg>
              <span>{activeCanvasClip ? "Cambiar Canva" : "Subir Canva"}</span>
              <input
                type="file"
                accept="video/mp4,video/webm,image/gif,image/*,video/*"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    sfx.drop();
                    // Si el usuario en iPhone seleccionó un audio en este botón, lo mandamos a track
                    if (
                      onUploadProjectTrack &&
                      (file.type.startsWith("audio/") || /\.(wav|mp3|m4a|flac|aac|ogg|aiff|alac)$/i.test(file.name))
                    ) {
                      onUploadProjectTrack(activeProject.id, file);
                    } else if (onUploadProjectVideo) {
                      onUploadProjectVideo(activeProject.id, file);
                    }
                    e.target.value = "";
                  }
                }}
              />
            </label>
          )}
      </>
    ) : null;

  return (
    <div
      className={`manifold-3d-wrapper ${compact ? "is-compact" : ""} ${activeCanvasClip ? "has-library-canva" : ""}`}
    >
      {/* ==================== CANVA DE FONDO AMBIENTAL SI EL PROYECTO TIENE UNO ==================== */}
      {activeCanvasClip?.url && (
        <div className="library-canva-backdrop" aria-hidden>
          {isCanvasImage ? (
            <img decoding="async"
              src={activeCanvasClip.url}
              alt=""
              className="library-canva-media"
            />
          ) : (
            <video
              key={activeCanvasClip.url}
              src={activeCanvasClip.url}
              autoPlay
              loop
              muted
              playsInline
              className="library-canva-media"
            />
          )}
          <div className="library-canva-vignette" />
        </div>
      )}

      {/* ==================== STAGE PRINCIPAL DE BIBLIOTECA ==================== */}
      <div
        className={`manifold-3d-canvas-stage ${
          activeMode === "wheel" ? "vinyl-arc-stage" : "catalog-grid-stage"
        } ${isList ? "catalog-list-stage" : ""}`}
      >
        {/* Rueda adentro de una carpeta: volver */}
        {activeMode === "wheel" && foldersOn && openFolder && (
          <button type="button" className="lib-wheel-folder-back" onClick={() => setOpenFolderId(null)}>
            ← 📁 {openFolder.title}
          </button>
        )}
        {/* Switcher permanente arriba a la izquierda: [ 💿 Rueda | ⊞ Tapas ] (oculto en perfil/celular) */}
        {!hideSwitcher && !(compact && isMobileViewport) && (
          <div className="library-top-left-switcher" role="group" aria-label="Cambiar modo de vista">
            <button
              type="button"
              className={`library-mode-btn ${activeMode === "list" ? "active" : ""}`}
              onClick={(e) => {
                e.stopPropagation();
                sfx.tap();
                setActiveMode("list");
                onChangeViewMode?.("list");
              }}
              title="Lista"
              aria-label="Lista"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" aria-hidden="true">
                <rect x="3.2" y="4" width="4.2" height="16" rx="1" />
                <rect x="9.6" y="4" width="4.2" height="16" rx="1" />
                <rect x="16.6" y="5.6" width="4.2" height="14.4" rx="1" transform="rotate(-13 18.7 20)" />
              </svg>
            </button>
            <button
              type="button"
              className={`library-mode-btn ${activeMode === "grid" ? "active" : ""}`}
              onClick={(e) => {
                e.stopPropagation();
                sfx.tap();
                setActiveMode("grid");
                onChangeViewMode?.("manifold");
              }}
              title="Tapas"
              aria-label="Tapas"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" aria-hidden="true">
                <rect x="3.5" y="3.5" width="7" height="7" rx="1.6" />
                <rect x="13.5" y="3.5" width="7" height="7" rx="1.6" />
                <rect x="3.5" y="13.5" width="7" height="7" rx="1.6" />
                <rect x="13.5" y="13.5" width="7" height="7" rx="1.6" />
              </svg>
            </button>
            <button
              type="button"
              className={`library-mode-btn ${activeMode === "wheel" ? "active" : ""}`}
              onClick={(e) => {
                e.stopPropagation();
                sfx.tap();
                setActiveMode("wheel");
                onChangeViewMode?.("disc-row");
              }}
              title="Rueda de vinilos"
              aria-label="Rueda de vinilos"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
                <rect x="2.8" y="5" width="12.4" height="14" rx="2" />
                <path d="M15.2 6.2a5.9 5.9 0 0 1 0 11.6" />
                <path d="M15.2 10.300a1.800 1.800 0 0 1 0 3.400" opacity="0.6" />
              </svg>
            </button>
            {onOpenSaved && (
              <button
                type="button"
                className="library-mode-btn library-saved-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  sfx.tap();
                  onOpenSaved();
                }}
                title="Guardados (proyectos de otros)"
                aria-label={`Guardados (${savedCount ?? 0})`}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" aria-hidden="true">
                  <path d="M6.5 3.5h11a1 1 0 0 1 1 1v16l-6.5-4.2-6.5 4.2v-16a1 1 0 0 1 1-1z" />
                </svg>
                <span>Guardados{savedCount ? ` ${savedCount}` : ""}</span>
              </button>
            )}
          </div>
        )}

        {activeMode !== "wheel" ? (
          <div className="untitled-catalog-viewport">
            {projects.length === 0 ? (
              <div
                className="manifold-empty-cluster-overlay"
                style={{
                  position: "relative",
                  inset: "auto",
                  transform: "none",
                  margin: "40px auto",
                  gridColumn: "1 / -1",
                  pointerEvents: "auto",
                  zIndex: 20,
                }}
              >
                <span className="mono-tag">0 PROYECTOS // 0 TAPAS</span>
                <h4>Todavía no cargaste ningún proyecto</h4>
                <p>
                  Tocá el botón <b>+</b> para crear tu primer proyecto.
                </p>
                {onOpenCreateProject && (
                  <button
                    type="button"
                    className="apple-btn primary"
                    style={{ pointerEvents: "auto", cursor: "pointer" }}
                    onClick={(e) => {
                      e.stopPropagation();
                      sfx.open();
                      onOpenCreateProject();
                    }}
                  >
                    + Crear mi primer Proyecto →
                  </button>
                )}
              </div>
            ) : (
              <div className={`untitled-catalog-grid ${isList ? "is-list" : ""} ${drag ? "is-dragging" : ""}`}>
                {/* Adentro de una carpeta: volver, nombre editable, desagrupar y zona para sacar */}
                {foldersOn && openFolder && (
                  <div className="lib-folder-head">
                    <button type="button" className="lib-folder-back" onClick={() => setOpenFolderId(null)}>
                      ← Biblioteca
                    </button>
                    {editingFolderTitle !== null ? (
                      <input
                        className="lib-folder-title-input"
                        autoFocus
                        value={editingFolderTitle}
                        onChange={(e) => setEditingFolderTitle(e.target.value)}
                        onBlur={() => {
                          if (editingFolderTitle.trim() && editingFolderTitle !== openFolder.title) onRenameFolder?.(openFolder.id, editingFolderTitle.trim());
                          setEditingFolderTitle(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                          if (e.key === "Escape") setEditingFolderTitle(null);
                        }}
                      />
                    ) : (
                      <button type="button" className="lib-folder-title" onClick={() => setEditingFolderTitle(openFolder.title)} title="Cambiar nombre">
                        📁 {openFolder.title} <span aria-hidden>✎</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="lib-folder-ungroup"
                      onClick={() => {
                        onUngroupFolder?.(openFolder.id);
                        setOpenFolderId(null);
                      }}
                    >
                      Desagrupar
                    </button>
                    <div className={`lib-folder-out ${drag ? "is-visible" : ""} ${over?.kind === "out" ? "is-over" : ""}`} data-drop-kind="out">
                      Soltá acá para sacarlo de la carpeta
                    </div>
                  </div>
                )}

                {/* Carpetas (solo en la vista principal) */}
                {foldersOn &&
                  !openFolder &&
                  (folders || []).map((f) => {
                    const inside = allProjects.filter((p) => inFolder(p) === f.id);
                    return (
                      <div
                        key={`folder-${f.id}`}
                        role="button"
                        tabIndex={0}
                        data-drop-kind="folder"
                        data-drop-id={f.id}
                        className={`untitled-catalog-card lib-folder-card ${over?.kind === "folder" && over.id === f.id ? "is-drop-over" : ""}`}
                        onClick={() => {
                          if (suppressClick.current) return;
                          sfx.open();
                          setOpenFolderId(f.id);
                        }}
                      >
                        <div className="untitled-catalog-cover lib-folder-cover">
                          <FolderCover projects={inside} />
                        </div>
                        <div className="untitled-catalog-info">
                          <h4 className="untitled-catalog-title">{f.title}</h4>
                          <span className="untitled-catalog-meta">
                            {isList ? "Carpeta •" : "CARPETA ·"} {inside.length} {inside.length === 1 ? "proyecto" : "proyectos"}
                          </span>
                        </div>
                      </div>
                    );
                  })}

                {gridProjects.map((p) => {
                  const isSelected = p.id === activeProject?.id;
                  const draggable = canFolder(p);
                  return (
                    <div
                      key={p.id}
                      data-project-id={p.id}
                      {...(draggable ? { "data-drop-kind": "project", "data-drop-id": p.id } : {})}
                      {...(draggable ? dragHandlers(p) : {})}
                      role="button"
                      tabIndex={0}
                      className={`untitled-catalog-card ${isSelected ? "is-selected" : ""} ${
                        dropTargetProjectId === p.id ? "is-drop-target" : ""
                      } ${drag?.id === p.id ? "is-drag-source" : ""} ${over?.kind === "project" && over.id === p.id ? "is-drop-over" : ""}`}
                      onClick={() => {
                        if (suppressClick.current) return;
                        sfx.tap();
                        onSelectProject(p);
                        if (onDiveIntoProject) {
                          sfx.open();
                          onDiveIntoProject(p);
                        }
                      }}
                    >
                      <div
                        className="untitled-catalog-cover"
                        style={{
                          background: p.coverUrl
                            ? `url(${p.coverUrl}) center / cover no-repeat`
                            : `linear-gradient(135deg, ${p.c1} 0%, ${p.c2} 100%)`,
                        }}
                      >
                        {transferAnimation?.targetProjectId === p.id && (
                          <div className="track-transfer-entry-portal">
                            <div className="track-sliding-in-right">
                              <span>🎵</span>
                              <b>{transferAnimation.trackTitle}</b>
                            </div>
                            <div className="track-drop-pop-tick">
                              <span className="pop-tick-icon">✓</span>
                              <span className="pop-tick-text">Tema agregado</span>
                            </div>
                          </div>
                        )}
                        {!p.coverUrl && (
                          <div className="untitled-catalog-placeholder-glyph">
                            <span>{p.tracks[0]?.glyph || "01"}</span>
                          </div>
                        )}
                        {onDeleteProject && !p.id.startsWith("__") && (
                          <button
                            type="button"
                            className="untitled-catalog-delete-btn"
                            title={`Eliminar ${p.title}`}
                            aria-label={`Eliminar ${p.title}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              sfx.tap();
                              if (confirmDeleteProjectId === p.id) {
                                onDeleteProject(p.id);
                                setConfirmDeleteProjectId(null);
                              } else {
                                setConfirmDeleteProjectId(p.id);
                              }
                            }}
                          >
                            {confirmDeleteProjectId === p.id ? "✕" : "🗑️"}
                          </button>
                        )}
                      </div>
                      <div className="untitled-catalog-info">
                        <h4 className="untitled-catalog-title">{p.title}</h4>
                        <span className="untitled-catalog-meta">
                          {isList ? (
                            <>
                              {p.id.startsWith("__") && <i className="lib-list-pin" aria-hidden />}
                              {p.id.startsWith("__") ? "Playlist" : p.type} • {projectArtistLabel(p) || "poyo"}
                            </>
                          ) : (
                            <>
                              {projectArtistLabel(p) || "poyo"} · {p.type.toUpperCase()} · {p.tracks.length}{" "}
                              {p.tracks.length === 1 ? "track" : "tracks"}
                            </>
                          )}
                        </span>
                      </div>
                    </div>
                  );
                })}

                {drag &&
                  typeof document !== "undefined" &&
                  createPortal(
                    <div className="lib-drag-ghost" style={{ left: drag.x, top: drag.y }} aria-hidden>
                      <span style={{ background: drag.cover ? `url(${drag.cover}) center / cover no-repeat` : "#333" }} />
                      <b>{over?.kind === "project" ? "Crear carpeta" : over?.kind === "folder" ? "Meter en la carpeta" : over?.kind === "out" ? "Sacar de la carpeta" : drag.title}</b>
                    </div>,
                    document.body
                  )}

                {onOpenCreateProject && !openFolder && (
                  <button
                    type="button"
                    className="untitled-catalog-card untitled-catalog-add-card"
                    onClick={() => {
                      sfx.open();
                      onOpenCreateProject();
                    }}
                  >
                    <div className="untitled-catalog-add-box">
                      <span className="untitled-catalog-add-plus">+</span>
                    </div>
                    <div className="untitled-catalog-info">
                      <h4 className="untitled-catalog-title">+ Crear Proyecto</h4>
                      <span className="untitled-catalog-meta">Nuevo álbum, EP o Mixtape</span>
                    </div>
                  </button>
                )}
              </div>
            )}
          </div>
        ) : projects.length === 0 ? (
          <div className="vinyl-fan-arc-viewport">
              <div
                className="manifold-empty-cluster-overlay"
                style={{
                  position: "relative",
                  inset: "auto",
                  transform: "none",
                  margin: "0 auto",
                  gridColumn: "1 / -1",
                  pointerEvents: "auto",
                  zIndex: 20,
                }}
              >
                <span className="mono-tag">0 PROYECTOS // 0 VINILOS</span>
                <h4>Todavía no cargaste ningún vinilo</h4>
                <p>
                  Tocá el botón <b>+</b> para crear tu primer proyecto.
                </p>
                {onOpenCreateProject && (
                  <button
                    type="button"
                    className="apple-btn primary"
                    style={{ pointerEvents: "auto", cursor: "pointer" }}
                    onClick={(e) => {
                      e.stopPropagation();
                      sfx.open();
                      onOpenCreateProject();
                    }}
                  >
                    + Crear mi primer Proyecto →
                  </button>
                )}
              </div>
            </div>
          ) : (
            (() => {
              type WheelItem =
                | { type: "project"; project: Project; key: string }
                | { type: "create"; key: string };

              const wheelItems: WheelItem[] = [
                ...projects.map((p) => ({
                  type: "project" as const,
                  project: p,
                  key: p.id,
                })),
                ...(hasCreateSlot
                  ? [{ type: "create" as const, key: "__create_vinyl_slot__" }]
                  : []),
              ];

              const maxWheelIndex = Math.max(0, wheelItems.length - 1);
              const isCreateSlotFocused =
                hasCreateSlot && Math.round(arcOffset) === projects.length;

              return (
                <div
                  ref={wheelViewportRef}
                  className="vinyl-fan-arc-viewport"
                  style={{ touchAction: "none" }}
                  onWheel={(e) => {
                    if (wheelItems.length <= 1) return;
                    if (Math.abs(e.deltaY) > 12) {
                      stepVinylArc(e.deltaY > 0 ? 1 : -1);
                    }
                  }}
                  onPointerDown={(e) => {
                    if (
                      e.clientY <= 220 ||
                      (e.target as HTMLElement).closest(
                        ".vinyl-fan-inspector-card, .vinyl-arc-step-controls, .ios-navbar"
                      )
                    ) {
                      return;
                    }
                    arcDragRef.current = {
                      dragging: true,
                      startY: e.clientY,
                      startX: e.clientX,
                      startOff: arcOffset,
                      moved: false,
                      justDragged: false,
                    };
                  }}
                  onPointerMove={(e) => {
                    if (!arcDragRef.current.dragging) return;
                    const dy = e.clientY - arcDragRef.current.startY;
                    const dx = e.clientX - arcDragRef.current.startX;
                    const primaryDelta = Math.abs(dy) >= Math.abs(dx) ? dy : dx;
                    const dragThreshold = isMobileViewport ? 18 : 8;
                    if (Math.abs(primaryDelta) > dragThreshold && !arcDragRef.current.moved) {
                      arcDragRef.current.moved = true;
                      arcDragRef.current.justDragged = true;
                      setWheelDragging(true);
                    }
                    if (arcDragRef.current.moved) {
                      const sensitivity = isMobileViewport ? 56 : 82;
                      const nextOff = Math.max(
                        0,
                        Math.min(
                          maxWheelIndex,
                          arcDragRef.current.startOff - primaryDelta / sensitivity
                        )
                      );
                      queueArcOffset(nextOff);
                    }
                  }}
                  onPointerUp={() => {
                    if (!arcDragRef.current.dragging) return;
                    const wasMoved = arcDragRef.current.moved;
                    arcDragRef.current.dragging = false;
                    if (wasMoved) {
                      const snapped = Math.max(0, Math.min(maxWheelIndex, Math.round(arcOffsetRef.current)));
                      commitArcOffset(snapped);
                      if (snapped < projects.length) {
                        const targetProj = projects[snapped];
                        if (targetProj) {
                          onSelectProject(targetProj);
                        }
                      }
                      window.setTimeout(() => {
                        arcDragRef.current.justDragged = false;
                      }, 100);
                    }
                  }}
                  onPointerCancel={() => {
                    if (!arcDragRef.current.dragging) return;
                    arcDragRef.current.dragging = false;
                    if (arcDragRef.current.moved) {
                      commitArcOffset(Math.max(0, Math.min(maxWheelIndex, Math.round(arcOffsetRef.current))));
                    }
                  }}
                  onPointerLeave={() => {
                    if (!arcDragRef.current.dragging) return;
                    arcDragRef.current.dragging = false;
                    if (arcDragRef.current.moved) {
                      commitArcOffset(Math.max(0, Math.min(maxWheelIndex, Math.round(arcOffsetRef.current))));
                    }
                  }}
                >
                  <div className="vinyl-arc-step-controls">
                    <button
                      type="button"
                      className="vinyl-step-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        stepVinylArc(-1);
                      }}
                      disabled={Math.round(arcOffset) <= 0}
                      title="Vinilo anterior"
                    >
                      ▲
                    </button>
                    <span className="vinyl-step-counter">
                      {isCreateSlotFocused
                        ? `+ / ${wheelItems.length}`
                        : `${Math.min(wheelItems.length, Math.max(1, Math.round(arcOffset) + 1))} / ${wheelItems.length}`}
                    </span>
                    <button
                      type="button"
                      className="vinyl-step-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        stepVinylArc(1);
                      }}
                      disabled={Math.round(arcOffset) >= maxWheelIndex}
                      title="Siguiente vinilo"
                    >
                      ▼
                    </button>
                    {wheelItems.length > 1 && (
                      <input
                        type="range"
                        className="vinyl-arc-slider"
                        aria-label="Deslizá para recorrer tus proyectos"
                        min={0}
                        max={maxWheelIndex}
                        step={0.01}
                        defaultValue={arcOffset}
                        onPointerDown={(e) => e.stopPropagation()}
                        onInput={(e) => scrubVinylArc(Number((e.target as HTMLInputElement).value))}
                        onPointerUp={(e) => releaseVinylArc(Number((e.target as HTMLInputElement).value))}
                        onTouchEnd={(e) => releaseVinylArc(Number((e.target as HTMLInputElement).value))}
                        onKeyUp={(e) => releaseVinylArc(Number((e.target as HTMLInputElement).value))}
                        onBlur={(e) => releaseVinylArc(Number(e.target.value))}
                      />
                    )}
                  </div>

                  <div className="vinyl-fan-arc-wheel">
                    {wheelItems.map((item, idx) => {
                      const delta = idx - arcOffset;
                      const absDelta = Math.abs(delta);
                      const isFocused = Math.round(arcOffset) === idx;
                      const cardStyle = { ...wheelCardStyle(delta, isFocused), touchAction: "none" as const };

                      if (item.type === "create") {
                        return (
                          <div
                            key={item.key}
                            data-wheel-idx={idx}
                            role="button"
                            tabIndex={0}
                            className={`vinyl-fan-sleeve-card is-create-slot ${
                              isFocused ? "is-focused" : ""
                            }`}
                            style={cardStyle}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (arcDragRef.current.justDragged) {
                                arcDragRef.current.justDragged = false;
                                return;
                              }
                              if (isMobileViewport) {
                                setArcOffset(idx);
                                if (onOpenCreateProject) {
                                  onOpenCreateProject();
                                }
                                return;
                              }
                              if (absDelta >= 0.35) {
                                setArcOffset(idx);
                                return;
                              }
                              if (onOpenCreateProject) {
                                onOpenCreateProject();
                              }
                            }}
                          >
                            <div className="vinyl-fan-record-disc is-create-disc">
                              <div className="vinyl-fan-record-label is-create-label">
                                <span className="vinyl-create-plus-icon">+</span>
                                <span className="vinyl-fan-record-hole" />
                              </div>
                            </div>

                            <div className="vinyl-fan-sleeve-body is-create-sleeve">
                              <div className="create-sleeve-dashed-border">
                                <div className="create-sleeve-content">
                                  <span className="create-sleeve-plus">+</span>
                                  <span className="create-sleeve-label">NUEVO PROYECTO</span>
                                  <small className="create-sleeve-hint">Álbum · EP · Mixtape</small>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      }

                      const p = item.project;
                      return (
                        <div
                          key={p.id}
                          data-project-id={p.id}
                          data-wheel-idx={idx}
                          role="button"
                          tabIndex={0}
                          className={`vinyl-fan-sleeve-card ${isFocused ? "is-focused" : ""} ${
                            dropTargetProjectId === p.id ? "is-drop-target" : ""
                          }`}
                          style={cardStyle}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (arcDragRef.current.justDragged) {
                              arcDragRef.current.justDragged = false;
                              return;
                            }
                            // En celular: 1 solo toque abre el proyecto de inmediato sin requerir 2 toques
                            if (isMobileViewport) {
                              setArcOffset(idx);
                              onSelectProject(p);
                              if (onDiveIntoProject) {
                                onDiveIntoProject(p);
                              }
                              return;
                            }
                            const alreadyCentered = absDelta < 0.65 || p.id === activeProject?.id;
                            if (!alreadyCentered) {
                              setArcOffset(idx);
                              onSelectProject(p);
                              return;
                            }
                            if (onDiveIntoProject) {
                              onDiveIntoProject(p);
                            }
                          }}
                        >
                          <div
                            className="vinyl-fan-record-disc"
                            style={{
                              borderColor: p.c2,
                            }}
                          >
                            <div
                              className="vinyl-fan-record-label"
                              style={{
                                background: p.coverUrl
                                  ? `url(${p.coverUrl}) center / cover no-repeat`
                                  : `radial-gradient(circle, ${p.c2} 0%, ${p.c1} 85%)`,
                              }}
                            >
                              <span className="vinyl-fan-record-hole" />
                            </div>
                          </div>

                          <div
                            className={`vinyl-fan-sleeve-body ${p.coverUrl ? "has-cover-art" : ""}`}
                            style={{
                              background: p.coverUrl
                                ? `url(${p.coverUrl}) center / cover no-repeat`
                                : `linear-gradient(135deg, ${p.c1} 0%, ${p.c2} 135%)`,
                            }}
                          >
                            {transferAnimation?.targetProjectId === p.id && (
                              <div className="track-transfer-entry-portal">
                                <div className="track-sliding-in-right">
                                  <span>🎵</span>
                                  <b>{transferAnimation.trackTitle}</b>
                                </div>
                                <div className="track-drop-pop-tick">
                                  <span className="pop-tick-icon">✓</span>
                                  <span className="pop-tick-text">Tema agregado</span>
                                </div>
                              </div>
                            )}
                            {!p.coverUrl && (
                              <div className="vinyl-fan-center-crest">
                                <div className="crest-ring">
                                  <strong>{p.tracks[0]?.glyph || "01"}</strong>
                                  <small>{p.type}</small>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {isCreateSlotFocused ? (
                    <div
                      className="vinyl-fan-inspector-card vinyl-fan-clean-title-card is-clickable-card is-create-inspector-card"
                      role="button"
                      tabIndex={0}
                      title="Crear un nuevo proyecto"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (onOpenCreateProject) {
                          sfx.open();
                          onOpenCreateProject();
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          if (onOpenCreateProject) {
                            sfx.open();
                            onOpenCreateProject();
                          }
                        }
                      }}
                    >
                      <div className="vinyl-right-info-stack">
                        <span
                          className="vinyl-right-meta-pill"
                          style={{ borderColor: "#f43f5e", color: "#f43f5e" }}
                        >
                          NUEVO // EL TABLERO
                        </span>
                        <h2 className="vinyl-active-title">+ Crear Proyecto</h2>
                        <p className="vinyl-right-artist-name">
                          Nuevo álbum, EP, mixtape o single con canvas
                        </p>
                        <div className="vinyl-right-action-row">
                          <span
                            className="vinyl-right-enter-chip"
                            style={{
                              background: "#f43f5e",
                              color: "#ffffff",
                              borderColor: "#f43f5e",
                            }}
                          >
                            Crear proyecto
                            <svg
                              width="12"
                              height="12"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.4"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden
                            >
                              <line x1="5" y1="12" x2="19" y2="12"></line>
                              <polyline points="12 5 19 12 12 19"></polyline>
                            </svg>
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : activeProject ? (
                    <div
                      className="vinyl-fan-inspector-card vinyl-fan-clean-title-card is-clickable-card"
                      role="button"
                      tabIndex={0}
                      title={`Abrir ${activeProject.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (onDiveIntoProject) {
                          sfx.open();
                          onDiveIntoProject(activeProject);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          if (onDiveIntoProject) {
                            sfx.open();
                            onDiveIntoProject(activeProject);
                          }
                        }
                      }}
                    >
                      <div className="vinyl-right-info-stack">
                        {/* Forcefield protector con micropartículas: anula el fondo de la tapa que está detrás */}
                        <div className="vinyl-title-forcefield" aria-hidden="true">
                          <div className="forcefield-core-glow" />
                          <div className="forcefield-particles">
                            <span className="ff-p ff-p1" />
                            <span className="ff-p ff-p2" />
                            <span className="ff-p ff-p3" />
                            <span className="ff-p ff-p4" />
                            <span className="ff-p ff-p5" />
                            <span className="ff-p ff-p6" />
                          </div>
                        </div>

                        <span className="vinyl-right-meta-pill">
                          {activeProject.type.toUpperCase()} · {activeProject.tracks.length}{" "}
                          {activeProject.tracks.length === 1 ? "TRACK" : "TRACKS"}
                        </span>
                        <h2 className="vinyl-active-title">{activeProject.title}</h2>
                        {activeProject.artist && (
                          <p className="vinyl-right-artist-name">{projectArtistLabel(activeProject)}</p>
                        )}
                        <div className="vinyl-right-action-row">
                          <span className="vinyl-right-enter-chip">
                            {activeProject && isFolderKey(activeProject.id) ? "Abrir carpeta" : "Abrir proyecto"}
                            <svg
                              width="12"
                              height="12"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.4"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden
                            >
                              <line x1="5" y1="12" x2="19" y2="12"></line>
                              <polyline points="12 5 19 12 12 19"></polyline>
                            </svg>
                          </span>
                        </div>
                        {!isFolderKey(activeProject.id) && !activeProject.id.startsWith("__") && (
                          <div
                            className="vinyl-card-uploads"
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => e.stopPropagation()}
                          >
                            {renderUploadActions()}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })()
          )}
      </div>

      {activeProject && activeMode === "wheel" && (
        <div className={`library-bottom-actions ${activeProject?.id?.startsWith("__") ? "is-hidden" : ""}`}>
          {renderUploadActions()}
        </div>
      )}
    </div>
  );
}
