import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Api } from "./api";
import type { CourierSession, DeliveryTracking, MyRestaurant, StaffOrder } from "./types";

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
    async requestPasswordReset(email) {
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/admin/nova-senha` });
      if (error) throw new Error(error.message);
    },
    async updatePassword(password) {
      const { error } = await sb.auth.updateUser({ password });
      if (error) throw new Error(error.message);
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
      must(await sb.from("restaurants").select("id, name, slug, logo_url, cover_url, meta_pixel_id, service_fee_pct, default_commission_pct, ai_enabled, lat, lng, address").eq("id", rid).single()),
    async saveSettings(rid, s) {
      const { id: _id, slug: _slug, ...rest } = s;
      must(await sb.from("restaurants").update(rest).eq("id", rid));
    },
    async setMetaCapiToken(rid, token, testCode) {
      await rpc("set_meta_capi_token", { p_restaurant: rid, p_token: token, p_test_code: testCode ?? null });
    },

    async submitLead(lead) {
      await rpc("submit_lead", { p: lead });
    },
    getDeliveryTracking: (token) => rpc<DeliveryTracking>("get_delivery_tracking", { p_public_token: token }).catch(() => null),
    async courierMe() {
      try { return await rpc<CourierSession>("courier_me", {}); }
      catch (e) { if (String((e as Error).message).includes("NAO_E_ENTREGADOR")) return null; throw e; }
    },
    async courierSetShift(on) {
      await rpc("courier_me_set_shift", { p_on: on });
    },
    courierPing: (p) =>
      rpc("courier_me_ping", { p_lat: p.lat, p_lng: p.lng, p_accuracy: p.accuracy ?? null, p_heading: p.heading ?? null, p_speed: p.speed ?? null }),
    async courierRespond(id, accept, reason) {
      await rpc("courier_me_respond", { p_delivery: id, p_accept: accept, p_reason: reason ?? null });
    },
    async courierPickup(id) {
      await rpc("courier_me_pickup", { p_delivery: id });
    },
    async courierDeliver(id, code) {
      await rpc("courier_me_deliver", { p_delivery: id, p_code: code.trim() });
      const s = await rpc<CourierSession>("courier_me", {});
      return !s.deliveries.some((d) => d.id === id);
    },
    deliveriesOverview: (rid) => rpc("deliveries_overview", { p_restaurant: rid }),
    subscribeDeliveries(rid, onChange) {
      const ch = sb
        .channel(`deliveries-${rid}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "couriers", filter: `restaurant_id=eq.${rid}` }, onChange)
        .on("postgres_changes", { event: "*", schema: "public", table: "deliveries", filter: `restaurant_id=eq.${rid}` }, onChange)
        .subscribe();
      const timer = setInterval(onChange, 20000); // rede de segurança se o realtime cair
      return () => {
        clearInterval(timer);
        void sb.removeChannel(ch);
      };
    },
    saveDelivery: (rid, d) => rpc("save_delivery", { p_restaurant: rid, p: d }),
    async assignDelivery(id, courierId) {
      await rpc("assign_delivery", { p_delivery: id, p_courier: courierId });
    },
    async setDeliveryStatus(id, status) {
      await rpc("set_delivery_status", { p_delivery: id, p_status: status });
    },
    async saveCourier(rid, c) {
      const row = { restaurant_id: rid, name: c.name, phone: c.phone ?? null, vehicle: c.vehicle ?? "moto", active: c.active ?? true };
      if (c.id) must(await sb.from("couriers").update(row).eq("id", c.id));
      else must(await sb.from("couriers").insert(row));
    },
    async inviteCourier(rid, courierId, email) {
      const { data, error } = await sb.functions.invoke("equipe-convite", {
        body: { restaurant_id: rid, email, courier_id: courierId, redirect_to: `${location.origin}/admin/nova-senha` },
      });
      if (error) {
        const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
        throw new Error(body?.error ?? error.message);
      }
      return { invited: !!data?.invited };
    },
    async unlinkCourierLogin(id) {
      await rpc("unlink_courier_login", { p_courier: id });
    },

    connectorStatus: (rid) => rpc("connector_status", { p_restaurant: rid }),
    async disconnectMeta(rid) {
      await rpc("disconnect_meta", { p_restaurant: rid });
    },
    listMembers: (rid) => rpc("list_members", { p_restaurant: rid }),
    async inviteMember(rid, email, role) {
      const { data, error } = await sb.functions.invoke("equipe-convite", {
        body: { restaurant_id: rid, email, role, redirect_to: `${location.origin}/admin/nova-senha` },
      });
      if (error) {
        const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
        throw new Error(body?.error ?? error.message);
      }
      return { invited: !!data?.invited };
    },
    async setMemberRole(rid, uid, role) {
      await rpc("set_member_role", { p_restaurant: rid, p_user: uid, p_role: role });
    },
    async removeMember(rid, uid) {
      await rpc("remove_member", { p_restaurant: rid, p_user: uid });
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
    staffPlaceOrder: (tableId, items, notes) => rpc("staff_place_order", { p_table_id: tableId, p_items: items, p_notes: notes }),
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
