import { SUPABASE_URL, r2Config, userFromRequest } from "@/lib/r2Server";

/**
 * Pasamanos para el grabador de videos: trae audio/tapas de NUESTRO almacenamiento (R2 o Supabase Storage)
 * cuando el navegador no los puede leer directo (CORS). Solo usuarios logueados y solo nuestros hosts.
 * Va por partes (Range) para no pasar el límite de tamaño de respuesta de Vercel.
 */
export async function GET(request: Request) {
  const user = await userFromRequest(request);
  if (!user) return new Response("login", { status: 401 });
  const raw = new URL(request.url).searchParams.get("u") || "";
  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return new Response("url", { status: 400 });
  }
  const allowed = new Set<string>([new URL(SUPABASE_URL).host]);
  const r2 = r2Config()?.publicUrl || process.env.NEXT_PUBLIC_R2_PUBLIC_URL;
  if (r2) {
    try {
      allowed.add(new URL(r2).host);
    } catch {}
  }
  if (target.protocol !== "https:" || !allowed.has(target.host)) return new Response("host", { status: 403 });

  const range = request.headers.get("x-range") || "bytes=0-3999999";
  if (!/^bytes=\d+-\d+$/.test(range)) return new Response("range", { status: 400 });
  const up = await fetch(target, { headers: { range } });
  if (!up.ok) return new Response("upstream", { status: up.status });
  const headers = new Headers({
    "content-type": up.headers.get("content-type") || "application/octet-stream",
    "cache-control": "private, max-age=3600",
  });
  const cr = up.headers.get("content-range");
  if (cr) headers.set("x-content-range", cr);
  return new Response(up.body, { status: 200, headers });
}
