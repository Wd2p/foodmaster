// Edge Function (Deno) — POST { qr_token, messages, cart }
// Segredos: ANTHROPIC_API_KEY (obrigatório), CLAUDE_MODEL (opcional).
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já existem em toda Edge Function.
import Anthropic from "npm:@anthropic-ai/sdk@1.19.0";
import { createClient } from "npm:@supabase/supabase-js@2";
import { converse, MODEL, type ChatInput, type MenuData, type TabData } from "./core.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const MAX_MESSAGES_PER_HOUR = 60;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  let body: { qr_token?: unknown; messages?: unknown; cart?: unknown };
  try { body = await req.json(); } catch { return json({ error: "json" }, 400); }

  const qr = typeof body.qr_token === "string" ? body.qr_token.slice(0, 64) : "";
  const history: ChatInput[] = (Array.isArray(body.messages) ? body.messages : [])
    .slice(-12)
    .filter((m): m is ChatInput => !!m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .map((m) => ({ role: m.role, content: m.content.slice(0, 1000) }));
  const cart = (Array.isArray(body.cart) ? body.cart : [])
    .slice(0, 50)
    .filter((l): l is { product_id: string; quantity: number } => !!l && typeof l.product_id === "string" && Number.isInteger(l.quantity))
    .map((l) => ({ product_id: l.product_id, quantity: Math.min(99, Math.max(1, l.quantity)) }));
  // a conversa precisa começar e terminar com o cliente
  while (history.length && history[0].role !== "user") history.shift();
  if (!qr || !history.length || history[history.length - 1].role !== "user") return json({ error: "entrada" }, 400);

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  const { data: menu, error: menuErr } = await sb.rpc("get_table_menu", { p_qr_token: qr });
  if (menuErr || !menu) return json({ error: "mesa" }, 404);
  const m = menu as MenuData & { restaurant: { id: string; ai_enabled: boolean }; table: { id: string } };
  if (!m.restaurant.ai_enabled) return json({ error: "desativado" }, 403);

  const since = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await sb.from("ai_usage").select("id", { count: "exact", head: true }).eq("table_id", m.table.id).gte("created_at", since);
  if ((count ?? 0) >= MAX_MESSAGES_PER_HOUR) {
    return json({ reply: "Já conversamos bastante por aqui! Se precisar, chame o garçom.", suggested_product_ids: [], split: null });
  }

  const { data: tab } = await sb.rpc("get_table_tab", { p_qr_token: qr });

  const client = new Anthropic(); // lê ANTHROPIC_API_KEY do ambiente
  try {
    const out = await converse(client, m, (tab ?? { subtotal_cents: 0, items: [] }) as TabData, cart, history, Deno.env.get("CLAUDE_MODEL") || MODEL);
    await sb.from("ai_usage").insert({ restaurant_id: m.restaurant.id, table_id: m.table.id, input_tokens: out.usage.input_tokens, output_tokens: out.usage.output_tokens });
    return json({ reply: out.reply, suggested_product_ids: out.suggested_product_ids, split: out.split });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json({ reply: "Estou com muitas conversas agora. Tenta de novo em instantes?", suggested_product_ids: [], split: null });
    if (e instanceof Anthropic.APIError) console.error("anthropic", e.status, e.message);
    else console.error("assistente", e);
    return json({ error: "falha" }, 502);
  }
});
