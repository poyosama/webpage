"use client";

import dynamic from "next/dynamic";

// La escena 3D del 404 se carga recién si hace falta. Antes three.js (~930 KB) viajaba en TODAS las
// páginas, porque la pantalla de "no encontrado" forma parte del layout.
const NotFoundScene = dynamic(() => import("@/components/NotFoundScene"), { ssr: false });

export default function NotFound() {
  return <NotFoundScene />;
}
