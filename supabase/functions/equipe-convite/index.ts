// Edge Function (Deno) — POST { restaurant_id, email, role } ou { restaurant_id, email, courier_id }  (Authorization: Bearer <JWT do gerente>)
// Com courier_id: cria o login do ENTREGADOR (vincula couriers.user_id). Entregador não vira membro do restaurante.
// Dá acesso ao painel para um membro da equipe. Se o e-mail ainda não tem conta, envia o convite do Supabase Auth
// (o e-mail traz o link para criar a senha). Só dono/gerente do restaurante pode convidar; só o dono convida outro dono.
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const ROLES = ["owner", "manager", "cashier", "waiter", "kitchen"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const auth = req.headers.get("Authorization") ?? "";
  const { restaurant_id, email, role, redirect_to, courier_id } = await req.json().catch(() => ({}));
  const forCourier = typeof courier_id === "string" && courier_id.length > 0;
  if (typeof restaurant_id !== "string" || typeof email !== "string" || !/^[^@\s]{1,64}@[^@\s]{1,190}\.[a-z]{2,}$/i.test(email.trim()) || (!forCourier && !ROLES.includes(role))) {
    return json({ error: "DADOS_INVALIDOS" }, 400);
  }
  const url = Deno.env.get("SUPABASE_URL")!;
  const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  // permissão verificada com o token de quem chamou (mesmas regras do banco)
  const [{ data: isManager }, { data: isOwner }] = await Promise.all([
    asUser.rpc("is_manager", { p_restaurant: restaurant_id }),
    asUser.rpc("has_role", { p_restaurant: restaurant_id, p_roles: ["owner"] }),
  ]);
  if (!isManager) return json({ error: "SEM_PERMISSAO" }, 403);
  if (!forCourier && role === "owner" && !isOwner) return json({ error: "SO_DONO" }, 403);
  if (forCourier) {
    const { data: c } = await admin.from("couriers").select("id").eq("id", courier_id).eq("restaurant_id", restaurant_id).maybeSingle();
    if (!c) return json({ error: "ENTREGADOR_INVALIDO" }, 404);
  }

  const clean = email.trim().toLowerCase();
  let { data: userId } = await admin.rpc("_user_id_by_email", { p_email: clean });
  let invited = false;
  if (!userId) {
    const { data, error } = await admin.auth.admin.inviteUserByEmail(clean, {
      redirectTo: typeof redirect_to === "string" && redirect_to.startsWith("https://") ? redirect_to : undefined,
    });
    if (error || !data.user) return json({ error: "CONVITE_FALHOU" }, 502);
    userId = data.user.id;
    invited = true;
  }
  if (forCourier) {
    // o mesmo usuário não pode ser entregador de dois cadastros (couriers.user_id é único)
    const { data: other } = await admin.from("couriers").select("id").eq("user_id", userId).neq("id", courier_id).maybeSingle();
    if (other) return json({ error: "EMAIL_JA_USADO" }, 409);
    const { error } = await admin.from("couriers").update({ user_id: userId, login_email: clean }).eq("id", courier_id);
    if (error) return json({ error: "FALHA_AO_SALVAR" }, 500);
    return json({ ok: true, invited });
  }
  const { error } = await admin.from("restaurant_members")
    .upsert({ restaurant_id, user_id: userId, role }, { onConflict: "restaurant_id,user_id" });
  if (error) return json({ error: "FALHA_AO_SALVAR" }, 500);
  return json({ ok: true, invited });
});
