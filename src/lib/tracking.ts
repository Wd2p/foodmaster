// Tráfego pago: guarda UTM/fbclid da primeira visita e dispara eventos do Pixel da Meta.
// O evento Purchase usa o id do pedido como event_id para deduplicar com a API de Conversões.
import type { Tracking } from "@/data/types";

const KEY = "fm_tracking";
const TTL_MS = 7 * 86400000; // janela de atribuição de 7 dias

export function captureTracking(): void {
  const q = new URLSearchParams(location.search);
  const fields = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid"] as const;
  if (!fields.some((f) => q.get(f))) return;
  const data: Record<string, string | number> = { ts: Date.now() };
  fields.forEach((f) => q.get(f) && (data[f] = q.get(f)!.slice(0, 300)));
  localStorage.setItem(KEY, JSON.stringify(data));
}

function cookie(name: string) {
  return document.cookie.split("; ").find((c) => c.startsWith(name + "="))?.split("=")[1];
}

export function getTracking(): Tracking {
  let stored: Record<string, string> = {};
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    if (raw.ts && Date.now() - raw.ts < TTL_MS) stored = raw;
  } catch { /* ignora */ }
  const fbclid = stored.fbclid;
  return {
    utm_source: stored.utm_source,
    utm_medium: stored.utm_medium,
    utm_campaign: stored.utm_campaign,
    utm_content: stored.utm_content,
    utm_term: stored.utm_term,
    fbclid,
    fbp: cookie("_fbp"),
    fbc: cookie("_fbc") ?? (fbclid ? `fb.1.${stored.ts}.${fbclid}` : undefined),
    user_agent: navigator.userAgent,
  };
}

type Fbq = ((...args: unknown[]) => void) & { callMethod?: unknown; queue?: unknown[]; loaded?: boolean; version?: string; push?: unknown };
declare global {
  interface Window { fbq?: Fbq; _fbq?: Fbq }
}

let pixelReady = false;
export function initPixel(pixelId: string | null | undefined) {
  if (!pixelId || pixelReady || !/^\d{5,20}$/.test(pixelId)) return;
  pixelReady = true;
  // snippet oficial do Pixel da Meta
  const f = window;
  const n: Fbq = function (...args: unknown[]) {
    if (n.callMethod) (n.callMethod as (...a: unknown[]) => void)(...args);
    else n.queue!.push(args);
  } as Fbq;
  f.fbq = n;
  f._fbq = n;
  n.push = n;
  n.loaded = true;
  n.version = "2.0";
  n.queue = [];
  const s = document.createElement("script");
  s.async = true;
  s.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.appendChild(s);
  n("init", pixelId);
  n("track", "PageView");
}

export function track(event: "ViewContent" | "AddToCart" | "InitiateCheckout" | "Purchase", params: Record<string, unknown>, eventId?: string) {
  if (!pixelReady || !window.fbq) return;
  window.fbq("track", event, { currency: "BRL", ...params }, eventId ? { eventID: eventId } : undefined);
}
