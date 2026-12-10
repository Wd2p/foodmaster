// Modo demonstração: tudo roda no navegador (localStorage), sem servidor.
// Serve para apresentar o produto e testar a interface antes de ligar o Supabase.
import { splitEqually } from "../../supabase/functions/_shared/split";
import type { Api } from "./api";
import type {
  Member,
  Courier, CourierSession, Delivery, DeliveriesOverview, DeliveryTracking, LatLng,
  Category, ChannelDay, DiningTable, ExternalSale, OrderStatus, Printer, Product, StaffMember, StaffOrder, TablesOverview, TopProduct,
  WaiterCommission,
} from "./types";

const RID = "demo-restaurant";
const KEY = "foodmaster-demo-v4";
const USER_KEY = "fm_demo_user"; // e-mail usado no login do demo (para entrar como entregador)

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
  couriers?: (Omit<Courier, "trail" | "has_login"> & { real_until?: number })[];
  deliveries?: Delivery[];
  members?: Member[];
  capi?: boolean;
}

// ---------- Simulação de entregas (modo demo) ----------
// Restaurante fictício no centro de São Paulo. Entregadores "a caminho" andam pelas ruas (trajeto em L)
// conforme o tempo passa, para a demonstração ficar viva sem um celular real.
const HOME: LatLng = [-23.5587, -46.6608];
const SPEED_MS = { moto: 6.5, bike: 4, carro: 6, a_pe: 1.3 } as const;
const meters = (a: LatLng, b: LatLng) => {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (b[0] - a[0]) * r, dLng = (b[1] - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
function route(a: LatLng, b: LatLng): LatLng[] {
  // percurso em "L" com uma quebra no meio, parecido com quarteirões
  const mid1: LatLng = [a[0] + (b[0] - a[0]) * 0.45, a[1]];
  const mid2: LatLng = [mid1[0], a[1] + (b[1] - a[1]) * 0.6];
  const mid3: LatLng = [b[0], mid2[1]];
  return [a, mid1, mid2, mid3, b];
}
function along(path: LatLng[], frac: number): { pos: LatLng; trail: LatLng[]; heading: number } {
  const segs = path.slice(1).map((p, i) => meters(path[i], p));
  let left = Math.max(0, Math.min(1, frac)) * segs.reduce((a, b) => a + b, 0);
  const trail: LatLng[] = [path[0]];
  for (let i = 0; i < segs.length; i++) {
    const [p, q] = [path[i], path[i + 1]];
    const heading = (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI;
    if (left <= segs[i] || i === segs.length - 1) {
      const t = segs[i] ? Math.min(1, left / segs[i]) : 1;
      const pos: LatLng = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      trail.push(pos);
      return { pos, trail, heading };
    }
    left -= segs[i];
    trail.push(q);
  }
  return { pos: path[path.length - 1], trail, heading: 0 };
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
  // entregadores e entregas de hoje
  const mkC = (name: string, phone: string, vehicle: Courier["vehicle"], on: boolean) => ({
    id: uid(), name, phone, vehicle, active: true, on_shift: on, lat: on ? HOME[0] : null, lng: on ? HOME[1] : null,
    accuracy: on ? 8 : null, heading: null, speed: null, last_seen_at: on ? new Date(now).toISOString() : null,
    login_email: (name === "Lucas Prado" ? null : `${name.split(" ")[0].toLowerCase()}@entregas.demo`) as string | null,
  });
  const couriers = [mkC("Carlos Mendes", "11 98888-1001", "moto", true), mkC("Diego Rocha", "11 98888-1002", "bike", true),
    mkC("Rafael Alves", "11 98888-1003", "moto", true), mkC("Lucas Prado", "11 98888-1004", "moto", false)];
  let dn = 0;
  const mkD = (customer: string, address: string, dest: LatLng, total: number, channel: Delivery["channel"], status: Delivery["status"],
               courier: number | null, createdMin: number, pickedMin: number | null, deliveredMin: number | null, extra: Partial<Delivery> = {}): Delivery => ({
    id: uid(), public_token: uid().replace(/-/g, ""), short_code: "E" + String(++dn).padStart(3, "0"), channel, order_ref: null,
    customer_name: customer, customer_phone: "11 9" + String(70000000 + dn * 1234567).slice(0, 8), address, address_notes: null,
    dest_lat: dest[0], dest_lng: dest[1], total_cents: total, payment_note: null, courier_id: courier === null ? null : couriers[courier].id, status,
    created_at: new Date(now - createdMin * 60000).toISOString(), assigned_at: courier === null ? null : new Date(now - (createdMin - 2) * 60000).toISOString(),
    picked_up_at: pickedMin === null ? null : new Date(now - pickedMin * 60000).toISOString(),
    delivered_at: deliveredMin === null ? null : new Date(now - deliveredMin * 60000).toISOString(),
    accepted_at: pickedMin === null ? null : new Date(now - (createdMin - 3) * 60000).toISOString(),
    confirm_code: String(1000 + Math.floor(Math.random() * 9000)), last_refusal: null, ...extra,
  });
  const deliveries: Delivery[] = [
    mkD("Fernanda Lopes", "Rua Oscar Freire, 820 - ap 52", [-23.5651, -46.6702], 12400, "outro", "entregue", 0, 95, 80, 66),
    mkD("Paulo Henrique", "Al. Santos, 1200", [-23.5679, -46.6522], 8900, "ifood", "entregue", 1, 70, 60, 41),
    mkD("Juliana Costa", "Rua Teodoro Sampaio, 1020", [-23.5672, -46.6858], 15800, "ifood", "a_caminho", 0, 18, 5, null, { order_ref: "iFood 4821" }),
    mkD("Marcos Vinícius", "Rua Maranhão, 310 - casa 2", [-23.5452, -46.6534], 6400, "99food", "a_caminho", 1, 22, 8, null,
      { payment_note: "Cobrar R$ 64,00 no cartão (maquininha)", address_notes: "Portão verde, tocar interfone 2" }),
    mkD("Beatriz Nunes", "Rua Cardeal Arcoverde, 900", [-23.5560, -46.6802], 9300, "outro", "atribuida", 2, 6, null, null,
      { payment_note: "Dinheiro: troco para R$ 100" }),
    mkD("Rodrigo Teixeira", "Al. Lorena, 1400", [-23.5664, -46.6634], 7200, "ifood", "aguardando", null, 2, null, null, { order_ref: "iFood 4830" }),
  ];
  return { categories: c, products, staff, tables, orders, external, printers, tabs, closedTabs, couriers, deliveries };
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

  const dels = () => (db.deliveries ??= []);
  const place = () => {
    const x = restaurant as typeof restaurant & { lat?: number | null; lng?: number | null; address?: string | null };
    return { name: restaurant.name, lat: x.lat ?? HOME[0], lng: x.lng ?? HOME[1], address: x.address ?? "Rua Augusta, 1500 - Consolação, São Paulo" };
  };
  const demoUser = () => sessionStorage.getItem(USER_KEY) ?? "demo@foodmaster.app";
  const meCourier = () => db.couriers?.find((x) => x.login_email && x.login_email === demoUser() && x.active) ?? null;
  const courierMust = () => { const c = meCourier(); if (!c) throw new Error("NAO_E_ENTREGADOR"); return c; };
  const attempts = new Map<string, number>();
  const applyStatus = (x: Delivery, status: Delivery["status"]) => {
    const ok = (x.status === "atribuida" && status === "a_caminho") || (x.status === "a_caminho" && status === "entregue") ||
      (["aguardando", "atribuida", "a_caminho"].includes(x.status) && status === "cancelada");
    if (!ok) throw new Error("TRANSICAO_INVALIDA");
    x.status = status;
    if (status === "a_caminho") x.picked_up_at = new Date().toISOString();
    if (status === "entregue") x.delivered_at = new Date().toISOString();
  };
  // posição atual: GPS real (se o app do entregador estiver aberto) ou simulação pelo tempo desde a saída
  const liveCouriers = (): Courier[] => (db.couriers ?? []).filter((c) => c.active).map((c) => {
    const { real_until, ...rest } = c;
    const base: Courier = { ...rest, has_login: !!c.login_email, trail: [] };
    if (!c.on_shift) return base;
    if ((real_until ?? 0) > Date.now()) return base;
    const going = dels().find((d) => d.courier_id === c.id && d.status === "a_caminho" && d.dest_lat != null && d.dest_lng != null);
    if (!going) return { ...base, lat: HOME[0] + 0.0032, lng: HOME[1] - 0.0041, speed: 0, last_seen_at: new Date().toISOString() };
    const path = route(HOME, [going.dest_lat!, going.dest_lng!]);
    const total = path.slice(1).reduce((a, p, i) => a + meters(path[i], p), 0);
    const secs = (Date.now() - new Date(going.picked_up_at!).getTime()) / 1000;
    // anda devagar no começo (trânsito) e para a ~92% esperando o "Entreguei"
    const frac = Math.min(0.92, (secs * SPEED_MS[c.vehicle] * 0.35) / total);
    const { pos, trail, heading } = along(path, frac);
    return { ...base, lat: pos[0], lng: pos[1], heading, speed: frac < 0.92 ? SPEED_MS[c.vehicle] : 0, trail, last_seen_at: new Date().toISOString() };
  });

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
    async staffPlaceOrder(tableId, lines, notes) {
      const t = db.tables.find((x) => x.id === tableId);
      if (!t) throw new Error("MESA_INVALIDA");
      const r = await this.placeOrder(t.qr_token, lines, null, notes, {});
      // no demo, o garçom logado é a primeira garçom da equipe
      const o = db.orders.find((x) => x.id === r.order_id);
      const w = db.staff.find((x) => x.role === "waiter" && x.active);
      if (o && w) { o.waiter_id = w.id; save(); }
      return r;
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

    async signIn(email) { await wait(); sessionStorage.setItem(USER_KEY, email.trim().toLowerCase()); },
    async signOut() { sessionStorage.removeItem(USER_KEY); },
    async requestPasswordReset() { await wait(); },
    async updatePassword() { await wait(); },
    async currentUserEmail() { return demoUser(); },
    // entregador não é membro do restaurante (igual ao banco real)
    async myRestaurants() { return meCourier() ? [] : [{ id: RID, name: restaurant.name, slug: restaurant.slug, role: "owner" }]; },

    async getSettings() {
      return { id: RID, name: restaurant.name, slug: restaurant.slug, logo_url: restaurant.logo_url, cover_url: restaurant.cover_url,
        meta_pixel_id: restaurant.meta_pixel_id, service_fee_pct: restaurant.service_fee_pct, default_commission_pct: 8, ai_enabled: restaurant.ai_enabled,
        address: place().address, lat: place().lat, lng: place().lng };
    },
    async saveSettings(_rid, s) {
      Object.assign(restaurant, s);
    },
    async setMetaCapiToken(_rid, token) { await wait(); db.capi = !!token.trim(); save(); },
    async connectorStatus() {
      return { meta_pixel: !!restaurant.meta_pixel_id, meta_capi: !!db.capi, meta_test_mode: false, meta_updated_at: null,
        meta_last_event_at: null, print_agents: 1, print_agent_seen_at: new Date(Date.now() - 40000).toISOString() };
    },
    async disconnectMeta() { restaurant.meta_pixel_id = null; db.capi = false; save(); },
    async listMembers() {
      return (db.members ??= [
        { user_id: "u1", email: "demo@foodmaster.app", role: "owner", created_at: new Date().toISOString() },
        { user_id: "u2", email: "gerente@casabrasa.com.br", role: "manager", created_at: new Date().toISOString() },
        { user_id: "u3", email: "cozinha@casabrasa.com.br", role: "kitchen", created_at: new Date().toISOString() },
        { user_id: "u4", email: "caixa@casabrasa.com.br", role: "cashier", created_at: new Date().toISOString() },
      ]);
    },
    async inviteMember(rid, email, role) {
      await wait();
      const list = await this.listMembers(rid);
      const e = email.trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(e)) throw new Error("CONVITE_FALHOU");
      const found = list.find((m) => m.email === e);
      if (found) found.role = role;
      else list.push({ user_id: uid(), email: e, role, created_at: new Date().toISOString() });
      save();
      return { invited: !found };
    },
    async setMemberRole(rid, userId, role) {
      const m = (await this.listMembers(rid)).find((x) => x.user_id === userId);
      if (!m) throw new Error("MEMBRO_INVALIDO");
      if (m.email === "demo@foodmaster.app") throw new Error("NAO_ALTERA_PROPRIO_ACESSO");
      m.role = role;
      save();
    },
    async removeMember(rid, userId) {
      const list = await this.listMembers(rid);
      if (list.find((x) => x.user_id === userId)?.email === "demo@foodmaster.app") throw new Error("NAO_ALTERA_PROPRIO_ACESSO");
      db.members = list.filter((x) => x.user_id !== userId);
      save();
    },

    // ----- entregas -----
    async deliveriesOverview(): Promise<DeliveriesOverview> {
      await wait(120);
      return { restaurant: place(), couriers: liveCouriers(), deliveries: [...dels()].sort((a, b) => b.created_at.localeCompare(a.created_at)) };
    },
    subscribeDeliveries(_rid, cb) {
      listeners.add(cb);
      const t = setInterval(cb, 4000); // simulação: entregadores andam a cada poucos segundos
      return () => { listeners.delete(cb); clearInterval(t); };
    },
    async saveDelivery(_rid, d) {
      await wait();
      if (!d.customer_name?.trim() || (d.address?.trim().length ?? 0) < 3) throw new Error("DADOS_INVALIDOS");
      if (d.id) {
        const x = dels().find((y) => y.id === d.id);
        if (!x || !["aguardando", "atribuida"].includes(x.status)) throw new Error("ENTREGA_NAO_EDITAVEL");
        Object.assign(x, d);
        save();
        return x.id;
      }
      const today = localDay(new Date().toISOString());
      const n = dels().filter((x) => localDay(x.created_at) === today).length + 1;
      const x: Delivery = {
        id: uid(), public_token: uid().replace(/-/g, ""), short_code: "E" + String(n).padStart(3, "0"), channel: d.channel ?? "outro",
        order_ref: d.order_ref ?? null, customer_name: d.customer_name.trim(), customer_phone: d.customer_phone ?? null, address: d.address.trim(),
        address_notes: d.address_notes ?? null, dest_lat: d.dest_lat ?? null, dest_lng: d.dest_lng ?? null, total_cents: d.total_cents ?? 0,
        payment_note: d.payment_note ?? null, courier_id: null, status: "aguardando", created_at: new Date().toISOString(),
        assigned_at: null, picked_up_at: null, delivered_at: null,
      };
      dels().push(x);
      save();
      return x.id;
    },
    async assignDelivery(id, courierId) {
      const x = dels().find((y) => y.id === id);
      if (!x || !["aguardando", "atribuida"].includes(x.status)) throw new Error("ENTREGA_JA_SAIU");
      x.courier_id = courierId;
      x.status = courierId ? "atribuida" : "aguardando";
      x.assigned_at = courierId ? new Date().toISOString() : null;
      x.accepted_at = null;
      save();
    },
    async setDeliveryStatus(id, status) {
      const x = dels().find((y) => y.id === id);
      if (!x) throw new Error("ENTREGA_INVALIDA");
      applyStatus(x, status);
      save();
    },
    async saveCourier(_rid, c) {
      db.couriers ??= [];
      const x = c.id ? db.couriers.find((y) => y.id === c.id) : undefined;
      if (x) Object.assign(x, { name: c.name, phone: c.phone ?? null, vehicle: c.vehicle ?? x.vehicle, active: c.active ?? x.active });
      else db.couriers.push({ id: uid(), name: c.name, phone: c.phone ?? null, vehicle: c.vehicle ?? "moto", active: true, on_shift: false,
        lat: null, lng: null, accuracy: null, heading: null, speed: null, last_seen_at: null, login_email: null });
      save();
    },
    async inviteCourier(_rid, id, email) {
      await wait();
      const x = db.couriers?.find((y) => y.id === id);
      if (!x) throw new Error("ENTREGADOR_INVALIDO");
      const clean = email.trim().toLowerCase();
      if (db.couriers!.some((y) => y.id !== id && y.login_email === clean)) throw new Error("EMAIL_JA_USADO");
      x.login_email = clean;
      save();
      return { invited: true };
    },
    async unlinkCourierLogin(id) {
      const x = db.couriers?.find((y) => y.id === id);
      if (x) Object.assign(x, { login_email: null, on_shift: false, lat: null, lng: null, last_seen_at: null });
      save();
    },
    async courierMe(): Promise<CourierSession | null> {
      const c = meCourier();
      if (!c) return null;
      const today = localDay(new Date().toISOString());
      const done = dels().filter((d) => d.courier_id === c.id && d.status === "entregue" && d.delivered_at && localDay(d.delivered_at) === today);
      return {
        courier: { id: c.id, name: c.name, on_shift: c.on_shift, vehicle: c.vehicle },
        restaurant: place(),
        deliveries: dels().filter((d) => d.courier_id === c.id && ["atribuida", "a_caminho"].includes(d.status))
          .map((d) => ({ ...d, accepted_at: d.accepted_at ?? null,
            customer_phone: d.accepted_at ? d.customer_phone : null, address_notes: d.accepted_at ? d.address_notes : null })),
        today: { delivered: done.length, total_cents: done.reduce((a, d) => a + d.total_cents, 0) },
      };
    },
    async courierSetShift(on) {
      const c = courierMust();
      c.on_shift = on;
      if (!on) Object.assign(c, { lat: null, lng: null, last_seen_at: null, real_until: 0 });
      save();
    },
    async courierPing(p) {
      const c = courierMust();
      if (!c.on_shift) return false;
      Object.assign(c, { lat: p.lat, lng: p.lng, accuracy: p.accuracy ?? null, heading: p.heading ?? null, speed: p.speed ?? null,
        last_seen_at: new Date().toISOString(), real_until: Date.now() + 60000 });
      save();
      return true;
    },
    async courierRespond(id, accept, reason) {
      await wait(200);
      const c = courierMust();
      const x = dels().find((y) => y.id === id && y.courier_id === c.id);
      if (!x || x.status !== "atribuida" || x.accepted_at) throw new Error("TRANSICAO_INVALIDA");
      if (accept) x.accepted_at = new Date().toISOString();
      else Object.assign(x, { courier_id: null, status: "aguardando", assigned_at: null, accepted_at: null,
        last_refusal: { courier_name: c.name, reason: reason?.trim() || null, at: new Date().toISOString() } });
      save();
    },
    async courierPickup(id) {
      await wait(200);
      const c = courierMust();
      const x = dels().find((y) => y.id === id && y.courier_id === c.id);
      if (!x) throw new Error("ENTREGA_INVALIDA");
      if (!x.accepted_at) throw new Error("ACEITE_PENDENTE");
      applyStatus(x, "a_caminho");
      save();
    },
    async courierDeliver(id, code) {
      await wait(300);
      const c = courierMust();
      const x = dels().find((y) => y.id === id && y.courier_id === c.id);
      if (!x || x.status !== "a_caminho") throw new Error("TRANSICAO_INVALIDA");
      const n = attempts.get(id) ?? 0;
      if (n >= 5) throw new Error("CODIGO_BLOQUEADO");
      if (code.trim() !== x.confirm_code) { attempts.set(id, n + 1); return false; }
      applyStatus(x, "entregue");
      save();
      return true;
    },
    async submitLead(lead) {
      await wait(500);
      if (!lead.consent) throw new Error("SEM_CONSENTIMENTO");
      if (lead.whatsapp.replace(/\D/g, "").length < 10) throw new Error("WHATSAPP_INVALIDO");
    },
    async getDeliveryTracking(token): Promise<DeliveryTracking | null> {
      const d = dels().find((x) => x.public_token === token);
      if (!d) return null;
      const c = liveCouriers().find((x) => x.id === d.courier_id);
      const show = d.status === "a_caminho" && c?.lat != null;
      return {
        short_code: d.short_code, status: d.status, restaurant: restaurant.name, restaurant_lat: HOME[0], restaurant_lng: HOME[1],
        dest_lat: d.dest_lat, dest_lng: d.dest_lng, courier_name: c ? c.name.split(" ")[0] : null, vehicle: c?.vehicle ?? null,
        courier_lat: show ? c!.lat : null, courier_lng: show ? c!.lng : null, courier_seen_at: show ? c!.last_seen_at : null,
        confirm_code: ["aguardando", "atribuida", "a_caminho"].includes(d.status) ? d.confirm_code ?? null : null,
        created_at: d.created_at, picked_up_at: d.picked_up_at, delivered_at: d.delivered_at,
      };
    },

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
