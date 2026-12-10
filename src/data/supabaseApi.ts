import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Api } from "./api";
import type { MyRestaurant, StaffOrder } from "./types";

function must<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

export function createSupabaseApi(url: string, anonKey: string): Api {
  const sb: SupabaseClient = createClient(url, anonKey);
  const rpc = async <T,>(fn: string, args: Record<string, unknown>) => must<T>(await sb.rpc(fn, args));

  return {
    mode: "supabase",

    // ----- cliente -----
    getTableMenu: (qr) => rpc("get_table_menu", { p_qr_token: qr }),
    placeOrder: (qr, items, customerName, notes, tracking) =>
      rpc("place_order", { p_qr_token: qr, p_items: items, p_customer_name: customerName, p_notes: notes, p_tracking: tracking }),
    getOrderStatus: (token) => rpc("get_order_status", { p_public_token: token }),
    subscribeOrder(token, onChange) {
      // broadcast enviado pelo banco (set_order_status) + polling de segurança
      const ch = sb.channel(`order:${token}`).on("broadcast", { event: "status" }, onChange).subscribe();
      const timer = setInterval(onChange, 15000);
      return () => {
        clearInterval(timer);
        void sb.removeChannel(ch);
      };
    },
    getTableTab: (qr) => rpc("get_table_tab", { p_qr_token: qr }),
    async askAssistant(qr, messages, cart) {
      const { data, error } = await sb.functions.invoke("assistente", { body: { qr_token: qr, messages, cart } });
      if (error) throw error;
      return data;
    },
    async sendConversion(token) {
      await sb.functions.invoke("meta-conversao", { body: { public_token: token } }).catch(() => undefined);
    },

    // ----- equipe -----
    async signIn(email, password) {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
    },
    async signOut() {
      await sb.auth.signOut();
    },
    async currentUserEmail() {
      const { data } = await sb.auth.getUser();
      return data.user?.email ?? null;
    },
    async myRestaurants() {
      const { data: u } = await sb.auth.getUser();
      if (!u.user) return [];
      const rows = must(
        await sb.from("restaurant_members").select("role, restaurants(id, name, slug)").eq("user_id", u.user.id),
      ) as unknown as { role: MyRestaurant["role"]; restaurants: { id: string; name: string; slug: string } }[];
      const list = rows.map((r) => ({ ...r.restaurants, role: r.role }));
      if (list.length === 0 && must(await sb.rpc("is_platform_admin", {}))) {
        const all = must(await sb.from("restaurants").select("id, name, slug").order("name"));
        return (all as { id: string; name: string; slug: string }[]).map((r) => ({ ...r, role: "owner" as const }));
      }
      return list;
    },

    getSettings: async (rid) =>
      must(await sb.from("restaurants").select("id, name, slug, logo_url, cover_url, meta_pixel_id, service_fee_pct, default_commission_pct, ai_enabled").eq("id", rid).single()),
    async saveSettings(rid, s) {
      const { id: _id, slug: _slug, ...rest } = s;
      must(await sb.from("restaurants").update(rest).eq("id", rid));
    },
    async setMetaCapiToken(rid, token, testCode) {
      await rpc("set_meta_capi_token", { p_restaurant: rid, p_token: token, p_test_code: testCode ?? null });
    },

    tablesOverview: (rid) => rpc("tables_overview", { p_restaurant: rid }),
    async setTabInfo(tabId, notes, people) {
      await rpc("set_tab_info", { p_tab_id: tabId, p_notes: notes, p_people: people });
    },
    async closeTab(tabId, paymentNote) {
      await rpc("close_tab", { p_tab_id: tabId, p_people: null, p_payment_note: paymentNote });
    },

    async listOrders(rid, since) {
      const rows = must(
        await sb
          .from("orders")
          .select("id, short_code, status, channel, waiter_id, customer_name, notes, subtotal_cents, created_at, status_changed_at, dining_tables(label), order_items(name_snapshot, quantity, notes, print_sector)")
          .eq("restaurant_id", rid)
          .gte("created_at", since)
          .order("created_at", { ascending: true }),
      ) as unknown as (Omit<StaffOrder, "table_label" | "items"> & { dining_tables: { label: string } | null; order_items: StaffOrder["items"] })[];
      return rows.map(({ dining_tables, order_items, ...o }) => ({ ...o, table_label: dining_tables?.label ?? null, items: order_items }));
    },
    subscribeOrders(rid, onChange) {
      const ch = sb
        .channel(`orders-${rid}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: `restaurant_id=eq.${rid}` }, onChange)
        .subscribe();
      return () => void sb.removeChannel(ch);
    },
    async setOrderStatus(id, status, reason) {
      await rpc("set_order_status", { p_order_id: id, p_status: status, p_reason: reason ?? null });
    },
    async reprintOrder(id) {
      await rpc("reprint_order", { p_order_id: id });
    },

    listCategories: async (rid) => must(await sb.from("categories").select("*").eq("restaurant_id", rid).order("position")),
    async saveCategory(rid, c) {
      must(await sb.from("categories").upsert({ ...c, restaurant_id: rid }));
    },
    async deleteCategory(id) {
      must(await sb.from("categories").delete().eq("id", id));
    },
    listProducts: async (rid) => must(await sb.from("products").select("*").eq("restaurant_id", rid).order("position")),
    async saveProduct(rid, p) {
      must(await sb.from("products").upsert({ ...p, restaurant_id: rid, updated_at: new Date().toISOString() }));
    },
    async deleteProduct(id) {
      // preserva histórico de vendas: desativa em vez de apagar
      must(await sb.from("products").update({ active: false }).eq("id", id));
    },
    async uploadMedia(rid, file) {
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "bin";
      const path = `${rid}/${crypto.randomUUID()}.${ext}`;
      must(await sb.storage.from("menu-media").upload(path, file, { cacheControl: "31536000", upsert: false }));
      return sb.storage.from("menu-media").getPublicUrl(path).data.publicUrl;
    },

    listStaff: async (rid) => must(await sb.from("staff").select("*").eq("restaurant_id", rid).order("name")),
    async saveStaff(rid, s) {
      must(await sb.from("staff").upsert({ ...s, restaurant_id: rid }));
    },
    listTables: async (rid) => must(await sb.from("dining_tables").select("*").eq("restaurant_id", rid).order("label")),
    async saveTable(rid, t) {
      must(await sb.from("dining_tables").upsert({ ...t, restaurant_id: rid }));
    },

    listExternalSales: async (rid, from, to) =>
      must(
        await sb.from("external_orders").select("*").eq("restaurant_id", rid)
          .gte("ordered_at", `${from}T00:00:00`).lte("ordered_at", `${to}T23:59:59`).order("ordered_at", { ascending: false }),
      ),
    async saveExternalSale(rid, s) {
      must(await sb.from("external_orders").insert({ ...s, restaurant_id: rid }));
    },
    async deleteExternalSale(id) {
      must(await sb.from("external_orders").delete().eq("id", id));
    },

    listPrinters: async (rid) => must(await sb.from("printers").select("*").eq("restaurant_id", rid).order("name")),
    async savePrinter(rid, p) {
      must(await sb.from("printers").upsert({ ...p, restaurant_id: rid }));
    },
    createPrintAgent: (rid, name) => rpc("create_print_agent", { p_restaurant: rid, p_name: name }),

    reportDailyChannels: (rid, from, to) => rpc("report_daily_channels", { p_restaurant: rid, p_from: from, p_to: to }),
    reportWaiterCommission: (rid, from, to) => rpc("report_waiter_commission", { p_restaurant: rid, p_from: from, p_to: to }),
    reportTopProducts: (rid, from, to) => rpc("report_top_products", { p_restaurant: rid, p_from: from, p_to: to, p_limit: 15 }),
  };
}
