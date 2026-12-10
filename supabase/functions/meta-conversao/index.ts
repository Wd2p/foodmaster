// Edge Function (Deno) — POST { public_token }
// Envia o evento Purchase do pedido para a API de Conversões da Meta (servidor → Meta).
// Usa o mesmo event_id do Pixel (id do pedido) para a Meta deduplicar.
// Segredo opcional: META_GRAPH_VERSION (padrão v26.0).
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const { public_token } = await req.json().catch(() => ({}));
  if (typeof public_token !== "string" || public_token.length > 64) return json({ error: "entrada" }, 400);

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  // trava: só envia uma vez por pedido
  const { data: order } = await sb.from("orders")
    .update({ capi_sent_at: new Date().toISOString() })
    .eq("public_token", public_token).is("capi_sent_at", null)
    .select("id, restaurant_id, subtotal_cents, created_at, fbp, fbc, client_user_agent, order_items(product_id, quantity)")
    .maybeSingle();
  if (!order) return json({ ok: true, skipped: "ja_enviado_ou_inexistente" });

  const [{ data: rest }, { data: secret }] = await Promise.all([
    sb.from("restaurants").select("meta_pixel_id").eq("id", order.restaurant_id).single(),
    sb.from("restaurant_secrets").select("meta_capi_token, meta_test_event_code").eq("restaurant_id", order.restaurant_id).maybeSingle(),
  ]);
  if (!rest?.meta_pixel_id || !secret?.meta_capi_token) return json({ ok: true, skipped: "sem_configuracao" });

  const items = (order.order_items ?? []) as { product_id: string | null; quantity: number }[];
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim();
  const event = {
    event_name: "Purchase",
    event_time: Math.floor(new Date(order.created_at).getTime() / 1000),
    event_id: order.id,
    action_source: "website",
    event_source_url: req.headers.get("referer") ?? undefined,
    user_data: { client_user_agent: order.client_user_agent ?? undefined, fbp: order.fbp ?? undefined, fbc: order.fbc ?? undefined, client_ip_address: ip },
    custom_data: {
      currency: "BRL",
      value: order.subtotal_cents / 100,
      content_type: "product",
      content_ids: items.map((i) => i.product_id).filter(Boolean),
      num_items: items.reduce((a, i) => a + i.quantity, 0),
    },
  };
  const version = Deno.env.get("META_GRAPH_VERSION") || "v26.0";
  const res = await fetch(`https://graph.facebook.com/${version}/${rest.meta_pixel_id}/events?access_token=${encodeURIComponent(secret.meta_capi_token)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ data: [event], ...(secret.meta_test_event_code ? { test_event_code: secret.meta_test_event_code } : {}) }),
  });
  if (!res.ok) {
    // libera para nova tentativa
    await sb.from("orders").update({ capi_sent_at: null }).eq("id", order.id);
    console.error("meta capi", res.status, await res.text());
    return json({ ok: false }, 502);
  }
  return json({ ok: true });
});
