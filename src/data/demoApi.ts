// Modo demonstração: tudo roda no navegador (localStorage), sem servidor.
// Serve para apresentar o produto e testar a interface antes de ligar o Supabase.
import { splitEqually } from "../../supabase/functions/_shared/split";
import type { Api } from "./api";
import type {
  Category, ChannelDay, DiningTable, ExternalSale, OrderStatus, Printer, Product, StaffMember, StaffOrder, TablesOverview, TopProduct,
  WaiterCommission,
} from "./types";

const RID = "demo-restaurant";
const KEY = "foodmaster-demo-v2";

interface DemoOrder extends StaffOrder {
  public_token: string;
  table_id: string | null;
  tab_open: boolean;
  items: (StaffOrder["items"][number] & { product_id: string; unit_price_cents: number })[];
}
interface Store {
  categories: Category[];
  products: Product[];
  staff: StaffMember[];
  tables: DiningTable[];
  orders: DemoOrder[];
  external: (ExternalSale & { items: { name: string; quantity: number; total_cents: number; product_id: string | null }[] })[];
  printers: Printer[];
  tabs?: Record<string, { id: string; opened_at: string; notes: string | null; people_count: number | null }>;
  closedTabs?: { table_id: string; closed_at: string; total_cents: number }[];
}

const uid = () => crypto.randomUUID();
const tz = "America/Sao_Paulo";
const localDay = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: tz });

function rng(seed: number) {
  return () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
}

function seed(): Store {
  const cat = (name: string, position: number): Category => ({ id: uid(), name, icon: null, position, active: true });
  const c = [cat("Entradas", 1), cat("Pratos principais", 2), cat("Massas", 3), cat("Sobremesas", 4), cat("Bebidas", 5)];
  const p = (ci: number, name: string, description: string, price: number, prep: number, ingredients: string[], extra: Partial<Product> = {}): Product => ({
    id: uid(), category_id: c[ci].id, name, description, ingredients, allergens: [], tags: [], price_cents: price, serves: 1,
    prep_time_min: prep, image_url: null, video_url: null, featured: false, available: true, active: true, position: 0,
    print_sector: ci === 4 ? "bar" : "cozinha", ...extra,
  });
  const products = [
    p(0, "Bruschetta de tomate", "Pão italiano tostado, tomate confitado e manjericão fresco.", 3200, 10, ["pão italiano", "tomate", "manjericão", "azeite", "alho"], { allergens: ["glúten"], tags: ["vegetariano"] }),
    p(0, "Bolinho de costela", "6 unidades com maionese da casa.", 3900, 15, ["costela bovina", "mandioca", "maionese de alho"], { featured: true, serves: 2 }),
    p(0, "Carpaccio", "Lâminas finas de mignon, alcaparras e parmesão.", 4600, 8, ["filé mignon", "alcaparras", "parmesão", "rúcula", "molho de mostarda"], { allergens: ["lactose"] }),
    p(1, "Picanha na brasa", "300 g com farofa de bacon, vinagrete e arroz.", 8900, 30, ["picanha", "farofa de bacon", "vinagrete", "arroz"], { featured: true }),
    p(1, "Salmão grelhado", "Com purê de batata-doce e legumes na manteiga.", 7900, 25, ["salmão", "batata-doce", "abobrinha", "cenoura", "manteiga"], { allergens: ["peixe", "lactose"], tags: ["sem-gluten"] }),
    p(1, "Risoto de cogumelos", "Arbóreo cremoso com shiitake, paris e parmesão.", 6800, 25, ["arroz arbóreo", "shiitake", "cogumelo paris", "parmesão", "vinho branco"], { allergens: ["lactose"], tags: ["vegetariano", "sem-gluten"] }),
    p(2, "Fettuccine ao funghi", "Massa fresca, creme de funghi secchi.", 6200, 20, ["fettuccine", "funghi secchi", "creme de leite", "parmesão"], { allergens: ["glúten", "lactose"], tags: ["vegetariano"] }),
    p(2, "Spaghetti à carbonara", "Guanciale, gema curada e pecorino.", 6400, 18, ["spaghetti", "guanciale", "gema", "pecorino", "pimenta-do-reino"], { allergens: ["glúten", "ovo", "lactose"] }),
    p(3, "Petit gâteau", "Com sorvete de baunilha.", 2900, 12, ["chocolate meio amargo", "ovos", "manteiga", "sorvete de baunilha"], { allergens: ["glúten", "ovo", "lactose"], featured: true }),
    p(3, "Pudim da casa", "Receita tradicional, calda de caramelo.", 2200, 3, ["leite condensado", "ovos", "leite", "açúcar"], { allergens: ["ovo", "lactose"] }),
    p(4, "Limonada suíça", "Limão, leite condensado e gelo.", 1400, 5, ["limão", "leite condensado", "gelo"], { allergens: ["lactose"] }),
    p(4, "Caipirinha de limão", "Cachaça artesanal.", 2400, 5, ["cachaça", "limão", "açúcar", "gelo"], { tags: ["alcoolico"] }),
    p(4, "Água com gás", "500 ml.", 700, 1, ["água mineral com gás"]),
  ];
  products.forEach((x, i) => (x.position = i));

  const staff: StaffMember[] = [
    { id: uid(), name: "Ana Souza", role: "waiter", commission_pct: null, active: true },
    { id: uid(), name: "Bruno Lima", role: "waiter", commission_pct: null, active: true },
    { id: uid(), name: "Carla Dias", role: "waiter", commission_pct: null, active: true },
  ];
  const tables: DiningTable[] = Array.from({ length: 12 }, (_, i) => ({
    id: uid(), label: `Mesa ${i + 1}`, qr_token: i === 0 ? "demo" : `demo${i + 1}`, waiter_id: staff[i % 3].id, seats: 4, active: true,
  }));

  // 30 dias de histórico para o painel
  const r = rng(42);
  const orders: DemoOrder[] = [];
  const external: Store["external"] = [];
  const now = Date.now();
  for (let d = 30; d >= 1; d--) {
    const dayBase = now - d * 86400000 - 12 * 3600000; // histórico termina antes de hoje
    const weekend = [0, 5, 6].includes(new Date(dayBase).getDay());
    const nOrders = Math.round((weekend ? 34 : 20) * (0.8 + r() * 0.4));
    for (let k = 0; k < nOrders; k++) {
      const t = tables[Math.floor(r() * tables.length)];
      const lines = 1 + Math.floor(r() * 3);
      const items: DemoOrder["items"] = [];
      for (let l = 0; l < lines; l++) {
        const prod = products[Math.floor(Math.pow(r(), 1.6) * products.length)];
        items.push({ product_id: prod.id, name_snapshot: prod.name, quantity: 1 + Math.floor(r() * 2), notes: null, print_sector: prod.print_sector ?? "cozinha", unit_price_cents: prod.price_cents });
      }
      const created = new Date(dayBase + (11 + r() * 11) * 3600000).toISOString();
      orders.push({
        id: uid(), public_token: uid(), short_code: String(k + 1).padStart(3, "0"), status: "entregue", channel: "salao",
        table_id: t.id, table_label: t.label, waiter_id: t.waiter_id, customer_name: null, notes: null, tab_open: false,
        subtotal_cents: items.reduce((a, i) => a + i.unit_price_cents * i.quantity, 0), created_at: created, status_changed_at: created, items,
      });
    }
    for (const ch of ["ifood", "99food"] as const) {
      const count = Math.round((ch === "ifood" ? 18 : 7) * (0.7 + r() * 0.6));
      const items = products.slice(0, 9).map((p) => ({ name: p.name, product_id: p.id, quantity: Math.floor(r() * (count / 3)), total_cents: 0 }))
        .filter((i) => i.quantity > 0).map((i) => ({ ...i, total_cents: i.quantity * products.find((p) => p.id === i.product_id)!.price_cents }));
      const gross = items.reduce((a, i) => a + i.total_cents, 0);
      external.push({
        id: uid(), channel: ch, external_id: `${ch}-${d}`, ordered_at: new Date(dayBase + 20 * 3600000).toISOString(), gross_cents: gross,
        fees_cents: Math.round(gross * (ch === "ifood" ? 0.23 : 0.15)), orders_count: count, source: "manual", items,
      });
    }
  }
  // mesas abertas agora (para demonstrar o módulo Mesas)
  const tabs: Store["tabs"] = {};
  const openPlan: [number, [number, number, string | null][], OrderStatus[], string | null, number][] = [
    [1, [[3, 2, "uma mal passada"], [10, 2, null]], ["entregue", "em_preparo"], "Aniversário: trazer vela com a sobremesa", 4],
    [2, [[5, 1, null], [12, 1, "sem gelo"]], ["recebido"], null, 2],
    [4, [[1, 1, null], [6, 1, null], [7, 1, "sem cebola"], [11, 3, null]], ["entregue", "pronto"], "Cliente alérgico a camarão", 3],
    [6, [[0, 2, null], [10, 2, null]], ["entregue"], null, 2],
    [9, [[8, 2, null]], ["recebido"], "Pediu a conta dividida em 2", 2],
  ];
  openPlan.forEach(([ti, lines, statuses, note, people], k) => {
    const t = tables[ti];
    const opened = now - (95 - k * 17) * 60000;
    tabs[t.id] = { id: t.id, opened_at: new Date(opened).toISOString(), notes: note, people_count: people };
    statuses.forEach((st, oi) => {
      const chunk = oi === 0 ? lines.slice(0, Math.ceil(lines.length / statuses.length)) : lines.slice(Math.ceil(lines.length / statuses.length));
      const items = chunk.map(([pi, q, n]) => ({ product_id: products[pi].id, name_snapshot: products[pi].name, quantity: q, notes: n, print_sector: products[pi].print_sector ?? "cozinha" as const, unit_price_cents: products[pi].price_cents }));
      const created = new Date(opened + oi * 25 * 60000).toISOString();
      orders.push({ id: uid(), public_token: uid(), short_code: String(k * 2 + oi + 1).padStart(3, "0"), status: st, channel: "salao", table_id: t.id, table_label: t.label,
        waiter_id: t.waiter_id, customer_name: null, notes: null, tab_open: true, subtotal_cents: items.reduce((a, i) => a + i.unit_price_cents * i.quantity, 0),
        created_at: created, status_changed_at: created, items });
    });
  });
  const closedTabs = [{ table_id: tables[3].id, closed_at: new Date(now - 40 * 60000).toISOString(), total_cents: 23870 }, { table_id: tables[7].id, closed_at: new Date(now - 15 * 60000).toISOString(), total_cents: 15180 }];

  const printers: Printer[] = [
    { id: uid(), name: "Cozinha", sector: "cozinha", connection: "network", host: "192.168.0.50", port: 9100, paper_width_mm: 80, copies: 1, active: true },
    { id: uid(), name: "Bar", sector: "bar", connection: "network", host: "192.168.0.51", port: 9100, paper_width_mm: 58, copies: 1, active: true },
  ];
  return { categories: c, products, staff, tables, orders, external, printers, tabs, closedTabs };
}

function load(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* ignora */ }
  const s = seed();
  localStorage.setItem(KEY, JSON.stringify(s));
  return s;
}
let db = load();
const listeners = new Set<() => void>();
const save = () => {
  localStorage.setItem(KEY, JSON.stringify(db));
  listeners.forEach((l) => l());
};
window.addEventListener("storage", (e) => {
  if (e.key === KEY) {
    db = load();
    listeners.forEach((l) => l());
  }
});
const wait = (ms = 250) => new Promise((r) => setTimeout(r, ms));
const inRange = (iso: string, from: string, to: string) => {
  const d = localDay(iso);
  return d >= from && d <= to;
};

const restaurant = {
  id: RID, slug: "casa-demo", name: "Casa Brasa (demo)", logo_url: null, cover_url: null, primary_color: "#ff6608",
  meta_pixel_id: null, ai_enabled: true, service_fee_pct: 10,
};

export function resetDemo() {
  localStorage.removeItem(KEY);
  db = load();
  listeners.forEach((l) => l());
}

export function createDemoApi(): Api {
  const tableBy = (qr: string) => {
    const t = db.tables.find((x) => x.qr_token === qr && x.active);
    if (!t) throw new Error("MESA_INVALIDA");
    return t;
  };
  const tabOf = (qr: string) => {
    const t = tableBy(qr);
    const orders = db.orders.filter((o) => o.table_id === t.id && o.tab_open && o.status !== "cancelado");
    const items = orders.flatMap((o) => o.items.map((i) => ({ name: i.name_snapshot, quantity: i.quantity, unit_price_cents: i.unit_price_cents, order_code: o.short_code, status: o.status })));
    return { tab_id: orders.length ? t.id : null, service_fee_pct: restaurant.service_fee_pct, subtotal_cents: items.reduce((a, i) => a + i.unit_price_cents * i.quantity, 0), items };
  };

  return {
    mode: "demo",
    async getTableMenu(qr) {
      await wait(150);
      const t = tableBy(qr);
      return {
        restaurant,
        table: { id: t.id, label: t.label },
        categories: db.categories.filter((c) => c.active).sort((a, b) => (a.position ?? 0) - (b.position ?? 0)),
        products: db.products.filter((p) => p.active && db.categories.find((c) => c.id === p.category_id)?.active),
      };
    },
    async placeOrder(qr, lines, customerName, notes) {
      await wait();
      const t = tableBy(qr);
      if (!lines.length) throw new Error("PEDIDO_VAZIO");
      const items = lines.map((l) => {
        const p = db.products.find((x) => x.id === l.product_id && x.active && x.available);
        if (!p) throw new Error("PRODUTO_INDISPONIVEL");
        return { product_id: p.id, name_snapshot: p.name, quantity: l.quantity, notes: l.notes ?? null, print_sector: p.print_sector ?? "cozinha", unit_price_cents: p.price_cents };
      });
      const today = localDay(new Date().toISOString());
      const n = db.orders.filter((o) => localDay(o.created_at) === today).length + 1;
      const now = new Date().toISOString();
      const o: DemoOrder = {
        id: uid(), public_token: uid().replace(/-/g, ""), short_code: String(n).padStart(3, "0"), status: "recebido", channel: "salao",
        table_id: t.id, table_label: t.label, waiter_id: t.waiter_id, customer_name: customerName, notes, tab_open: true,
        subtotal_cents: items.reduce((a, i) => a + i.unit_price_cents * i.quantity, 0), created_at: now, status_changed_at: now, items,
      };
      db.orders.push(o);
      save();
      return { order_id: o.id, public_token: o.public_token, short_code: o.short_code, subtotal_cents: o.subtotal_cents, status: o.status };
    },
    async getOrderStatus(token) {
      const o = db.orders.find((x) => x.public_token === token);
      if (!o) return null;
      return {
        short_code: o.short_code, status: o.status, status_changed_at: o.status_changed_at, created_at: o.created_at,
        subtotal_cents: o.subtotal_cents, table: o.table_label, restaurant: restaurant.name,
        items: o.items.map((i) => ({ name: i.name_snapshot, quantity: i.quantity, unit_price_cents: i.unit_price_cents, notes: i.notes })),
        max_prep_time_min: Math.max(0, ...o.items.map((i) => db.products.find((p) => p.id === i.product_id)?.prep_time_min ?? 0)),
      };
    },
    subscribeOrder(_t, cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    async getTableTab(qr) {
      return tabOf(qr);
    },
    async askAssistant(qr, messages, cart) {
      await wait(600);
      const q = messages[messages.length - 1]?.content.toLowerCase() ?? "";
      const menu = db.products.filter((p) => p.active && p.available);
      const people = Number(q.match(/(\d+)\s*(pessoas|pessoa|amigos)/)?.[1] ?? q.match(/dividir.*?(\d+)/)?.[1]);
      if (q.includes("divid") || q.includes("conta")) {
        const tab = tabOf(qr);
        const cartTotal = cart.reduce((a, l) => a + (menu.find((p) => p.id === l.product_id)?.price_cents ?? 0) * l.quantity, 0);
        const subtotal = tab.subtotal_cents || cartTotal;
        if (!people) return { reply: "Claro! Para quantas pessoas eu divido a conta?", suggested_product_ids: [] };
        const split = splitEqually(subtotal, people, restaurant.service_fee_pct);
        return { reply: `Dividindo por ${people}, já com ${restaurant.service_fee_pct}% de serviço:`, suggested_product_ids: [], split };
      }
      const mentioned = menu.find((p) => q.includes(p.name.toLowerCase().split(" ")[0]));
      if (mentioned && /(vai|leva|ingrediente|demora|tempo|o que)/.test(q)) {
        return {
          reply: `${mentioned.name} leva ${mentioned.ingredients.join(", ")}. Fica pronto em cerca de ${mentioned.prep_time_min} min.${mentioned.allergens.length ? ` Atenção: contém ${mentioned.allergens.join(", ")}.` : ""}`,
          suggested_product_ids: [mentioned.id],
        };
      }
      const veg = /(vegetar|sem carne|vegano)/.test(q);
      const light = /(leve|light|saud)/.test(q);
      const picks = menu.filter((p) => (veg ? p.tags.includes("vegetariano") : light ? p.tags.includes("sem-gluten") || p.prep_time_min! < 15 : p.featured)).slice(0, 3);
      return {
        reply: veg ? "Para quem não come carne, estes são os mais pedidos:" : light ? "Opções mais leves que saem rápido:" : "Os queridinhos da casa hoje são estes. Me conta do que você gosta que eu refino a sugestão.",
        suggested_product_ids: picks.map((p) => p.id),
      };
    },
    async sendConversion() { /* sem pixel no demo */ },

    async signIn() { await wait(); },
    async signOut() { /* demo */ },
    async currentUserEmail() { return "demo@foodmaster.app"; },
    async myRestaurants() { return [{ id: RID, name: restaurant.name, slug: restaurant.slug, role: "owner" }]; },

    async getSettings() {
      return { id: RID, name: restaurant.name, slug: restaurant.slug, logo_url: restaurant.logo_url, cover_url: restaurant.cover_url,
        meta_pixel_id: restaurant.meta_pixel_id, service_fee_pct: restaurant.service_fee_pct, default_commission_pct: 8, ai_enabled: restaurant.ai_enabled };
    },
    async saveSettings(_rid, s) {
      Object.assign(restaurant, s);
    },
    async setMetaCapiToken() { await wait(); },

    async tablesOverview(): Promise<TablesOverview> {
      db.tabs ??= {};
      db.closedTabs ??= [];
      const fee = restaurant.service_fee_pct;
      const today = localDay(new Date().toISOString());
      const closed = db.closedTabs.filter((c) => localDay(c.closed_at) === today);
      return {
        service_fee_pct: fee,
        closed_today: closed.length,
        closed_today_total_cents: closed.reduce((a, c) => a + c.total_cents, 0),
        tables: db.tables.filter((t) => t.active).map((t) => {
          const orders = db.orders.filter((o) => o.table_id === t.id && o.tab_open).sort((a, b) => a.created_at.localeCompare(b.created_at));
          const meta = db.tabs![t.id];
          const valid = orders.filter((o) => o.status !== "cancelado");
          const subtotal = valid.reduce((a, o) => a + o.subtotal_cents, 0);
          const sfee = Math.round((subtotal * fee) / 100);
          return {
            id: t.id, label: t.label, seats: t.seats, waiter_name: db.staff.find((s) => s.id === t.waiter_id)?.name ?? null,
            tab: orders.length === 0 ? null : {
              id: t.id, opened_at: meta?.opened_at ?? orders[0].created_at, people_count: meta?.people_count ?? null, notes: meta?.notes ?? null,
              subtotal_cents: subtotal, service_fee_cents: sfee, total_cents: subtotal + sfee,
              pending_orders: valid.filter((o) => o.status !== "entregue").length,
              orders: orders.map((o) => ({ code: o.short_code, status: o.status, created_at: o.created_at, customer_name: o.customer_name, notes: o.notes,
                items: o.items.map((i) => ({ name: i.name_snapshot, quantity: i.quantity, unit_price_cents: i.unit_price_cents, notes: i.notes })) })),
            },
          };
        }),
      };
    },
    async setTabInfo(tableId, notes, people) {
      db.tabs ??= {};
      const cur = db.tabs[tableId] ?? { id: tableId, opened_at: new Date().toISOString(), notes: null, people_count: null };
      db.tabs[tableId] = { ...cur, notes, people_count: people };
      save();
    },
    async closeTab(tableId) {
      const orders = db.orders.filter((o) => o.table_id === tableId && o.tab_open);
      const subtotal = orders.filter((o) => o.status !== "cancelado").reduce((a, o) => a + o.subtotal_cents, 0);
      orders.forEach((o) => { o.tab_open = false; });
      db.closedTabs ??= [];
      db.closedTabs.push({ table_id: tableId, closed_at: new Date().toISOString(), total_cents: subtotal + Math.round((subtotal * restaurant.service_fee_pct) / 100) });
      if (db.tabs) delete db.tabs[tableId];
      save();
    },

    async listOrders(_rid, since) {
      return db.orders.filter((o) => o.created_at >= since).map(({ public_token: _p, table_id: _t, tab_open: _o, ...o }) => o);
    },
    subscribeOrders(_rid, cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    async setOrderStatus(id, status: OrderStatus) {
      const o = db.orders.find((x) => x.id === id);
      if (!o) throw new Error("PEDIDO_NAO_ENCONTRADO");
      o.status = status;
      o.status_changed_at = new Date().toISOString();
      save();
    },
    async reprintOrder() { await wait(); },

    async listCategories() { return [...db.categories].sort((a, b) => (a.position ?? 0) - (b.position ?? 0)); },
    async saveCategory(_rid, c) {
      const ex = c.id && db.categories.find((x) => x.id === c.id);
      if (ex) Object.assign(ex, c);
      else db.categories.push({ id: uid(), icon: null, position: db.categories.length + 1, active: true, ...c });
      save();
    },
    async deleteCategory(id) {
      if (db.products.some((p) => p.category_id === id && p.active)) throw new Error("Categoria possui produtos ativos.");
      db.categories = db.categories.filter((c) => c.id !== id);
      save();
    },
    async listProducts() { return db.products; },
    async saveProduct(_rid, p) {
      const ex = p.id && db.products.find((x) => x.id === p.id);
      if (ex) Object.assign(ex, p);
      else db.products.push({ id: uid(), description: null, ingredients: [], allergens: [], tags: [], serves: 1, prep_time_min: null, image_url: null, video_url: null, featured: false, available: true, active: true, position: db.products.length, print_sector: "cozinha", ...p });
      save();
    },
    async deleteProduct(id) {
      const p = db.products.find((x) => x.id === id);
      if (p) p.active = false;
      save();
    },
    async uploadMedia(_rid, file) {
      // no demo a mídia fica só nesta aba do navegador
      return URL.createObjectURL(file);
    },

    async listStaff() { return db.staff; },
    async saveStaff(_rid, s) {
      const ex = s.id && db.staff.find((x) => x.id === s.id);
      if (ex) Object.assign(ex, s);
      else db.staff.push({ id: uid(), role: "waiter", commission_pct: null, active: true, ...s });
      save();
    },
    async listTables() { return db.tables; },
    async saveTable(_rid, t) {
      const ex = t.id && db.tables.find((x) => x.id === t.id);
      if (ex) Object.assign(ex, t);
      else db.tables.push({ id: uid(), qr_token: uid().slice(0, 12), waiter_id: null, seats: 4, active: true, ...t });
      save();
    },

    async listExternalSales(_rid, from, to) {
      return db.external.filter((e) => inRange(e.ordered_at, from, to)).sort((a, b) => b.ordered_at.localeCompare(a.ordered_at));
    },
    async saveExternalSale(_rid, s) {
      db.external.push({ ...s, id: uid(), items: [] });
      save();
    },
    async deleteExternalSale(id) {
      db.external = db.external.filter((e) => e.id !== id);
      save();
    },

    async listPrinters() { return db.printers; },
    async savePrinter(_rid, p) {
      const ex = p.id && db.printers.find((x) => x.id === p.id);
      if (ex) Object.assign(ex, p);
      else db.printers.push({ id: uid(), connection: "network", host: null, port: 9100, paper_width_mm: 80, copies: 1, active: true, ...p });
      save();
    },
    async createPrintAgent() { return "fsp_demo_token_somente_ilustrativo"; },

    async reportDailyChannels(_rid, from, to) {
      const map = new Map<string, ChannelDay>();
      const add = (day: string, channel: ChannelDay["channel"], orders: number, rev: number) => {
        const k = `${day}|${channel}`;
        const cur = map.get(k) ?? { day, channel, orders: 0, revenue_cents: 0 };
        cur.orders += orders;
        cur.revenue_cents += rev;
        map.set(k, cur);
      };
      db.orders.filter((o) => o.status !== "cancelado" && inRange(o.created_at, from, to)).forEach((o) => add(localDay(o.created_at), o.channel, 1, o.subtotal_cents));
      db.external.filter((e) => inRange(e.ordered_at, from, to)).forEach((e) => add(localDay(e.ordered_at), e.channel, e.orders_count, e.gross_cents));
      return [...map.values()].sort((a, b) => a.day.localeCompare(b.day));
    },
    async reportWaiterCommission(_rid, from, to): Promise<WaiterCommission[]> {
      return db.staff.filter((s) => s.role === "waiter").map((s) => {
        const os = db.orders.filter((o) => o.waiter_id === s.id && o.channel === "salao" && o.status !== "cancelado" && inRange(o.created_at, from, to));
        const revenue = os.reduce((a, o) => a + o.subtotal_cents, 0);
        const pct = s.commission_pct ?? 8;
        return { waiter_id: s.id, waiter_name: s.name, orders: os.length, revenue_cents: revenue, commission_pct: pct, commission_cents: Math.round((revenue * pct) / 100) };
      }).sort((a, b) => b.revenue_cents - a.revenue_cents);
    },
    async reportTopProducts(_rid, from, to): Promise<TopProduct[]> {
      const map = new Map<string, TopProduct>();
      const add = (pid: string | null, name: string, q: number, v: number, src: "salao" | "delivery") => {
        const k = pid ?? name.toLowerCase();
        const cur = map.get(k) ?? { product_id: pid, name, quantity: 0, revenue_cents: 0, salao_qty: 0, delivery_qty: 0 };
        cur.quantity += q;
        cur.revenue_cents += v;
        if (src === "salao") cur.salao_qty += q;
        else cur.delivery_qty += q;
        map.set(k, cur);
      };
      db.orders.filter((o) => o.status !== "cancelado" && inRange(o.created_at, from, to))
        .forEach((o) => o.items.forEach((i) => add(i.product_id, i.name_snapshot, i.quantity, i.quantity * i.unit_price_cents, "salao")));
      db.external.filter((e) => inRange(e.ordered_at, from, to))
        .forEach((e) => e.items.forEach((i) => add(i.product_id, i.name, i.quantity, i.total_cents, "delivery")));
      return [...map.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 15);
    },
  };
}
