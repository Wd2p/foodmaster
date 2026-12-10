import {
  ArrowLeft, BookOpen, Check, ChefHat, ClipboardList, LayoutGrid, LogOut, Minus, Plus, Search, Send, Sparkles, Users,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { Logo } from "@/components/Logo";
import { ProductThumb } from "@/components/ProductMedia";
import { Sheet } from "@/components/Sheet";
import { Spinner } from "@/components/Spinner";
import { friendlyError } from "@/data/api";
import type { CartLine, MyRestaurant, OrderStatus, Product, StaffOrder, TableMenu, TableOverview, TablesOverview } from "@/data/types";
import { api } from "@/lib/api";
import { money, STATUS_LABEL, timeAgo } from "@/lib/format";
import { AssistantSheet } from "@/pages/cliente/AssistantSheet";

// App do garçom (celular): só o que ele precisa no salão. Mesas, status dos pedidos e cardápio.
// Lança pedido na mesa do mesmo jeito que o cliente faz pelo QR: vai para a cozinha, imprime e o cliente vê o status.
type View = "mesas" | "pedidos" | "cardapio";

export default function WaiterPage() {
  const [session, setSession] = useState<{ email: string | null; r: MyRestaurant | null } | null>(null);
  useEffect(() => {
    void api.currentUserEmail().then(async (email) => {
      if (!email) return setSession({ email: null, r: null });
      const rs = await api.myRestaurants();
      const saved = localStorage.getItem("fm_restaurant");
      setSession({ email, r: rs.find((x) => x.id === saved) ?? rs[0] ?? null });
    });
  }, []);
  if (!session) return <Spinner />;
  if (!session.email) return <Navigate to="/admin/login?voltar=/garcom" replace />;
  if (!session.r) return <p className="p-10 text-center text-muted-foreground">Seu usuário não está vinculado a nenhum restaurante.</p>;
  if (session.r.role === "kitchen") return <Navigate to="/cozinha" replace />;
  return <App r={session.r} />;
}

function App({ r }: { r: MyRestaurant }) {
  const [view, setView] = useState<View>("mesas");
  const [ov, setOv] = useState<TablesOverview | null>(null);
  const [orders, setOrders] = useState<StaffOrder[]>([]);
  const [menu, setMenu] = useState<TableMenu | null>(null);
  const [qrById, setQrById] = useState<Map<string, string>>(new Map());
  const [openId, setOpenId] = useState<string | null>(null);
  const [aiTable, setAiTable] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [o, list] = await Promise.all([
        api.tablesOverview(r.id),
        api.listOrders(r.id, new Date(Date.now() - 12 * 3600000).toISOString()),
      ]);
      setOv(o);
      setOrders(list.filter((x) => x.channel === "salao"));
    } catch (e) { setErr(friendlyError(e)); }
  }, [r.id]);

  useEffect(() => {
    void load();
    void api.listTables(r.id).then(async (ts) => {
      const active = ts.filter((t) => t.active);
      setQrById(new Map(active.map((t) => [t.id, t.qr_token])));
      if (active[0]) setMenu(await api.getTableMenu(active[0].qr_token)); // cardápio é o mesmo para todas as mesas
    });
    const unsub = api.subscribeOrders(r.id, () => void load());
    const safety = setInterval(() => void load(), 20000);
    return () => { unsub(); clearInterval(safety); };
  }, [r.id, load]);

  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(null), 3500); };
  const ready = orders.filter((o) => o.status === "pronto");
  const open = ov?.tables.find((t) => t.id === openId) ?? null;
  const aiQr = aiTable ? qrById.get(aiTable) : null;

  async function served(o: StaffOrder) {
    setOrders((cur) => cur.map((x) => (x.id === o.id ? { ...x, status: "entregue" } : x)));
    try { await api.setOrderStatus(o.id, "entregue"); flash(`Pedido #${o.short_code} servido`); void load(); }
    catch (e) { setErr(friendlyError(e)); void load(); }
  }

  if (!ov) return <Spinner />;
  return (
    <div className="mx-auto min-h-dvh max-w-2xl bg-background pb-24">
      <header className="sticky top-0 z-30 border-b border-border bg-background/90 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <Logo compact />
          <div className="min-w-0 flex-1">
            <p className="kicker leading-none">Garçom</p>
            <p className="truncate font-display text-lg font-semibold leading-tight">{r.name}</p>
          </div>
          <button className="btn btn-outline h-10 px-3 text-sm" onClick={() => setAiTable(openId ?? ov.tables[0]?.id ?? null)} disabled={!menu || !ov.tables.length}>
            <Sparkles size={16} className="text-primary-ink" /> IA
          </button>
          <button className="btn btn-ghost h-10 px-2.5" aria-label="Sair" onClick={() => void api.signOut().then(() => (location.href = "/admin/login?voltar=/garcom"))}><LogOut size={18} /></button>
        </div>
      </header>

      {err && <p className="mx-4 mt-3 rounded-xl bg-muted px-4 py-2 text-sm text-destructive" role="alert">{err}</p>}

      {view === "mesas" && <TablesView ov={ov} onOpen={setOpenId} readyCount={ready.length} onReady={() => setView("pedidos")} />}
      {view === "pedidos" && <OrdersView orders={orders} onServed={served} />}
      {view === "cardapio" && <MenuView menu={menu} />}

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto grid max-w-2xl grid-cols-3">
          {([["mesas", "Mesas", LayoutGrid], ["pedidos", "Pedidos", ClipboardList], ["cardapio", "Cardápio", BookOpen]] as const).map(([v, l, Icon]) => (
            <button key={v} onClick={() => setView(v)} aria-current={view === v ? "page" : undefined}
              className={`relative flex flex-col items-center gap-1 py-2.5 text-xs font-medium ${view === v ? "text-foreground" : "text-muted-foreground"}`}>
              <Icon size={20} className={view === v ? "text-primary-ink" : ""} />{l}
              {v === "pedidos" && ready.length > 0 && (
                <span className="absolute right-[calc(50%-22px)] top-1.5 grid size-5 place-items-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">{ready.length}</span>
              )}
            </button>
          ))}
        </div>
      </nav>

      {open && (
        <TableSheet t={open} feePct={ov.service_fee_pct} menu={menu} onClose={() => setOpenId(null)}
          onAi={() => setAiTable(open.id)}
          onSent={(code) => { flash(`Pedido #${code} enviado para a cozinha`); void load(); }} />
      )}
      {aiQr && menu && (
        <AssistantSheet open qr={aiQr} menu={menu} cart={[]} onClose={() => setAiTable(null)}
          onAdd={() => { setOpenId(aiTable); setAiTable(null); }} onOpenProduct={() => { setOpenId(aiTable); setAiTable(null); }}
          intro={`Oi! Estou com o cardápio da ${menu.restaurant.name}. Pergunte o que vai em um prato, quanto tempo demora, o que indicar para a mesa ou peça para dividir a conta.`}
          quick={["O que indicar para quem não come carne?", "Qual prato sai mais rápido?", "Tem algo sem glúten?", "Divide a conta da mesa por 3 pessoas"]}
          subtitle={ov.tables.find((t) => t.id === aiTable)?.label} />
      )}
      {toast && (
        <div className="fixed inset-x-4 top-3 z-[60] mx-auto flex max-w-md items-center gap-2 rounded-2xl bg-foreground px-4 py-3 text-sm font-medium text-background shadow-lg" role="status">
          <Check size={18} className="text-primary" />{toast}
        </div>
      )}
    </div>
  );
}

// ---------------- Mesas ----------------
function TablesView({ ov, onOpen, readyCount, onReady }: { ov: TablesOverview; onOpen: (id: string) => void; readyCount: number; onReady: () => void }) {
  const [filter, setFilter] = useState<"todas" | "abertas" | "livres">("todas");
  const openCount = ov.tables.filter((t) => t.tab).length;
  const list = ov.tables.filter((t) => (filter === "abertas" ? t.tab : filter === "livres" ? !t.tab : true));
  return (
    <main className="px-4 pt-4">
      {readyCount > 0 && (
        <button onClick={onReady} className="mb-4 flex w-full items-center gap-3 rounded-2xl bg-foreground px-4 py-3 text-left text-background">
          <span className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground"><ChefHat size={18} /></span>
          <span className="flex-1 text-sm"><b>{readyCount} {readyCount === 1 ? "pedido pronto" : "pedidos prontos"}</b> para servir</span>
          <span className="text-sm text-background/70">Ver</span>
        </button>
      )}
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground"><b className="text-foreground">{openCount}</b> abertas · <b className="text-foreground">{ov.tables.length - openCount}</b> livres</p>
        <div className="flex rounded-xl bg-muted p-1" role="tablist" aria-label="Filtro">
          {(["todas", "abertas", "livres"] as const).map((f) => (
            <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium capitalize ${filter === f ? "bg-surface text-foreground shadow-sm" : "text-muted-foreground"}`}>{f}</button>
          ))}
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {list.map((t) => {
          const st = tableState(t);
          return (
            <button key={t.id} onClick={() => onOpen(t.id)}
              className={`rounded-2xl border p-4 text-left transition active:scale-[.98] ${t.tab ? "border-border-strong bg-surface" : "border-dashed border-border bg-transparent"}`}>
              <div className="flex items-start justify-between gap-2">
                <span className="font-display text-xl font-semibold">{t.label.replace(/^Mesa\s*/i, "") || t.label}</span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${st.tone}`}>{st.label}</span>
              </div>
              <p className="text-xs text-muted-foreground">{t.label}</p>
              {t.tab ? (
                <>
                  <p className="mt-3 font-mono text-base font-semibold">{money(t.tab.total_cents)}</p>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                    {t.tab.people_count ? <><Users size={12} />{t.tab.people_count} · </> : null}{timeAgo(t.tab.opened_at)}
                  </p>
                </>
              ) : (
                <p className="mt-3 text-xs text-muted-foreground">{t.seats} lugares · toque para lançar</p>
              )}
            </button>
          );
        })}
      </div>
    </main>
  );
}

function tableState(t: TableOverview) {
  if (!t.tab) return { label: "Livre", tone: "bg-muted text-muted-foreground" };
  const s = t.tab.orders.map((o) => o.status);
  if (s.includes("pronto")) return { label: "Servir", tone: "bg-primary text-primary-foreground" };
  if (s.includes("recebido") || s.includes("em_preparo")) return { label: "Na cozinha", tone: "bg-accent text-primary-ink" };
  return { label: "Aberta", tone: "bg-foreground text-background" };
}

function StatusPill({ status }: { status: OrderStatus }) {
  const tone = status === "pronto" ? "bg-primary text-primary-foreground" : status === "entregue" ? "bg-muted text-muted-foreground"
    : status === "cancelado" ? "bg-muted text-destructive" : "bg-accent text-primary-ink";
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${tone}`}>{STATUS_LABEL[status]}</span>;
}

// ---------------- Mesa: pedidos + lançar ----------------
function TableSheet({ t, feePct, menu, onClose, onAi, onSent }: {
  t: TableOverview; feePct: number; menu: TableMenu | null; onClose: () => void; onAi: () => void; onSent: (code: string) => void;
}) {
  const [step, setStep] = useState<"mesa" | "produtos" | "revisar">("mesa");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const byId = useMemo(() => new Map((menu?.products ?? []).map((p) => [p.id, p])), [menu]);
  const qty = (id: string) => cart.find((l) => l.product_id === id)?.quantity ?? 0;
  const setQty = (id: string, q: number) =>
    setCart((c) => (q <= 0 ? c.filter((l) => l.product_id !== id) : c.some((l) => l.product_id === id) ? c.map((l) => (l.product_id === id ? { ...l, quantity: Math.min(99, q) } : l)) : [...c, { product_id: id, quantity: 1 }]));
  const count = cart.reduce((a, l) => a + l.quantity, 0);
  const total = cart.reduce((a, l) => a + (byId.get(l.product_id)?.price_cents ?? 0) * l.quantity, 0);

  async function send() {
    setBusy(true); setErr(null);
    try {
      const r = await api.staffPlaceOrder(t.id, cart, notes.trim() || null);
      setCart([]); setNotes(""); setStep("mesa"); onSent(r.short_code);
    } catch (e) { setErr(friendlyError(e)); } finally { setBusy(false); }
  }

  const title = (
    <span className="flex items-center gap-2">
      {step !== "mesa" && <button aria-label="Voltar" className="-ml-1 rounded-full p-1 hover:bg-muted" onClick={() => setStep(step === "revisar" ? "produtos" : "mesa")}><ArrowLeft size={18} /></button>}
      {t.label}
      <span className="text-sm font-normal text-muted-foreground">
        {step === "mesa" ? (t.tab ? `· aberta há ${timeAgo(t.tab.opened_at)}` : "· livre") : step === "produtos" ? "· adicionar" : "· revisar pedido"}
      </span>
    </span>
  );

  const cartBar = count > 0 && (
    <button className="btn btn-primary h-12 w-full justify-between px-5 text-[15px]" onClick={() => setStep("revisar")}>
      <span>Revisar pedido · {count} {count === 1 ? "item" : "itens"}</span><span className="font-mono">{money(total)}</span>
    </button>
  );

  if (step === "produtos") {
    return (
      <Sheet open onClose={onClose} title={title} footer={cartBar || undefined}>
        {menu ? <ProductPicker menu={menu} qty={qty} setQty={setQty} /> : <Spinner />}
      </Sheet>
    );
  }

  if (step === "revisar") {
    return (
      <Sheet open onClose={onClose} title={title}
        footer={
          <div className="space-y-2">
            {err && <p className="text-sm text-destructive" role="alert">{err}</p>}
            <button className="btn btn-primary h-12 w-full text-[15px]" disabled={busy || count === 0} onClick={() => void send()}>
              <Send size={16} /> {busy ? "Enviando…" : `Enviar para a cozinha · ${money(total)}`}
            </button>
          </div>
        }>
        <ul className="divide-y divide-border">
          {cart.map((l) => {
            const p = byId.get(l.product_id);
            if (!p) return null;
            return (
              <li key={l.product_id} className="py-3">
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{p.name}</p>
                    <p className="font-mono text-xs text-primary-ink">{money(p.price_cents * l.quantity)}</p>
                  </div>
                  <Stepper value={l.quantity} onChange={(q) => setQty(p.id, q)} />
                </div>
                <input className="input mt-2 h-10 text-sm" placeholder="Observação (ex.: sem cebola, ao ponto)" maxLength={200} value={l.notes ?? ""}
                  onChange={(e) => setCart((c) => c.map((x) => (x.product_id === p.id ? { ...x, notes: e.target.value } : x)))} />
              </li>
            );
          })}
        </ul>
        <label className="mt-3 block"><span className="field-label">Observação do pedido</span>
          <textarea className="input mt-1.5 min-h-[72px] py-2 text-sm" maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ex.: servir as entradas primeiro" /></label>
        <button className="btn btn-ghost mt-3 w-full" onClick={() => setStep("produtos")}><Plus size={16} /> Adicionar mais</button>
      </Sheet>
    );
  }

  const tab = t.tab;
  return (
    <Sheet open onClose={onClose} title={title}
      footer={
        <div className="flex gap-2">
          <button className="btn btn-outline h-12 px-4" onClick={onAi} disabled={!menu}><Sparkles size={16} className="text-primary-ink" /> IA</button>
          <button className="btn btn-primary h-12 flex-1 text-[15px]" onClick={() => setStep("produtos")}><Plus size={18} /> Adicionar produtos{count ? ` (${count})` : ""}</button>
        </div>
      }>
      {!tab ? (
        <div className="py-10 text-center">
          <p className="font-medium">Mesa livre</p>
          <p className="mt-1 text-sm text-muted-foreground">Toque em <b>Adicionar produtos</b> para abrir a mesa com o primeiro pedido.</p>
        </div>
      ) : (
        <>
          {tab.notes && <p className="mb-3 rounded-xl bg-accent px-3 py-2 text-sm text-primary-ink">{tab.notes}</p>}
          <div className="space-y-3">
            {tab.orders.map((o) => (
              <div key={o.code} className="panel p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-mono text-sm font-semibold">#{o.code} <span className="font-sans text-xs font-normal text-muted-foreground">· {timeAgo(o.created_at)}</span></p>
                  <StatusPill status={o.status} />
                </div>
                <ul className="mt-2 space-y-1 text-sm">
                  {o.items.map((i, k) => (
                    <li key={k} className="flex justify-between gap-3">
                      <span><b className="font-mono">{i.quantity}×</b> {i.name}{i.notes && <span className="block text-xs text-primary-ink">{i.notes}</span>}</span>
                      <span className="shrink-0 font-mono text-muted-foreground">{money(i.unit_price_cents * i.quantity)}</span>
                    </li>
                  ))}
                </ul>
                {o.notes && <p className="mt-1.5 text-xs text-muted-foreground">Obs.: {o.notes}</p>}
              </div>
            ))}
          </div>
          <dl className="mt-4 space-y-1 text-sm">
            <div className="flex justify-between"><dt className="text-muted-foreground">Consumo</dt><dd className="font-mono">{money(tab.subtotal_cents)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Serviço ({feePct}%)</dt><dd className="font-mono">{money(tab.service_fee_cents)}</dd></div>
            <div className="flex justify-between border-t border-border pt-1.5 text-base font-semibold"><dt>Total</dt><dd className="font-mono">{money(tab.total_cents)}</dd></div>
          </dl>
        </>
      )}
    </Sheet>
  );
}

function Stepper({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center rounded-xl border border-border bg-surface">
      <button className="grid size-9 place-items-center" aria-label="Menos" onClick={() => onChange(value - 1)}><Minus size={16} /></button>
      <span className="w-6 text-center font-mono text-sm font-semibold">{value}</span>
      <button className="grid size-9 place-items-center" aria-label="Mais" onClick={() => onChange(value + 1)}><Plus size={16} /></button>
    </div>
  );
}

function useMenuFilter(menu: TableMenu) {
  const [cat, setCat] = useState<string>("todas");
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return menu.products.filter((p) => (cat === "todas" || p.category_id === cat) && (!s || p.name.toLowerCase().includes(s) || (p.description ?? "").toLowerCase().includes(s)));
  }, [menu, cat, q]);
  const bar = (
    <div className="sticky top-0 z-10 -mx-5 space-y-2 bg-surface-2 px-5 pb-2">
      <label className="relative block">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <input className="input h-10 pl-9 text-sm" placeholder="Buscar produto" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
        {[{ id: "todas", name: "Todos" }, ...menu.categories].map((c) => (
          <button key={c.id} onClick={() => setCat(c.id)}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium ${cat === c.id ? "bg-foreground text-background" : "bg-muted text-muted-foreground"}`}>{c.name}</button>
        ))}
      </div>
    </div>
  );
  return { list, bar };
}

function ProductPicker({ menu, qty, setQty }: { menu: TableMenu; qty: (id: string) => number; setQty: (id: string, q: number) => void }) {
  const { list, bar } = useMenuFilter(menu);
  return (
    <>
      {bar}
      <ul className="divide-y divide-border">
        {list.map((p) => {
          const n = qty(p.id);
          return (
            <li key={p.id} className={`flex items-center gap-3 py-3 ${p.available ? "" : "opacity-50"}`}>
              <ProductThumb url={p.image_url} name={p.name} className="h-12 w-12 shrink-0 rounded-lg" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{p.name}</p>
                <p className="font-mono text-xs text-primary-ink">{money(p.price_cents)}{p.prep_time_min ? <span className="text-muted-foreground"> · {p.prep_time_min} min</span> : null}</p>
              </div>
              {!p.available ? <span className="text-xs font-medium text-muted-foreground">Esgotado</span>
                : n === 0 ? <button className="btn btn-outline h-9 px-3 text-sm" onClick={() => setQty(p.id, 1)}><Plus size={16} /> Adicionar</button>
                : <Stepper value={n} onChange={(v) => setQty(p.id, v)} />}
            </li>
          );
        })}
        {list.length === 0 && <li className="py-8 text-center text-sm text-muted-foreground">Nenhum produto encontrado.</li>}
      </ul>
    </>
  );
}

// ---------------- Pedidos ----------------
function OrdersView({ orders, onServed }: { orders: StaffOrder[]; onServed: (o: StaffOrder) => void }) {
  const groups: { status: OrderStatus; title: string }[] = [
    { status: "pronto", title: "Prontos para servir" },
    { status: "em_preparo", title: "Em preparo" },
    { status: "recebido", title: "Aguardando a cozinha" },
  ];
  const any = groups.some((g) => orders.some((o) => o.status === g.status));
  return (
    <main className="space-y-6 px-4 pt-4">
      {!any && <p className="py-16 text-center text-sm text-muted-foreground">Nenhum pedido em andamento no salão.</p>}
      {groups.map((g) => {
        const list = orders.filter((o) => o.status === g.status).sort((a, b) => a.created_at.localeCompare(b.created_at));
        if (!list.length) return null;
        return (
          <section key={g.status}>
            <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">{g.title}<span className="rounded-full bg-muted px-2 text-xs">{list.length}</span></h2>
            <div className="space-y-2">
              {list.map((o) => (
                <div key={o.id} className={`rounded-2xl border p-3 ${o.status === "pronto" ? "border-primary bg-accent/50" : "border-border bg-surface"}`}>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm"><b className="font-display text-base">{o.table_label ?? "Balcão"}</b> <span className="font-mono text-muted-foreground">#{o.short_code}</span></p>
                    <span className="text-xs text-muted-foreground">{timeAgo(o.status_changed_at)}</span>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">{o.items.map((i) => `${i.quantity}× ${i.name_snapshot}`).join(" · ")}</p>
                  {o.status === "pronto" && (
                    <button className="btn btn-dark mt-3 h-10 w-full text-sm" onClick={() => onServed(o)}><Check size={16} /> Servido na mesa</button>
                  )}
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </main>
  );
}

// ---------------- Cardápio (consulta) ----------------
function MenuView({ menu }: { menu: TableMenu | null }) {
  const [sel, setSel] = useState<Product | null>(null);
  if (!menu) return <Spinner />;
  return (
    <main className="px-4 pt-4">
      <MenuList menu={menu} onPick={setSel} />
      {sel && (
        <Sheet open onClose={() => setSel(null)} title={sel.name}>
          <ProductThumb url={sel.image_url} name={sel.name} className="aspect-video w-full rounded-2xl" />
          <p className="mt-3 font-mono text-lg font-semibold text-primary-ink">{money(sel.price_cents)}</p>
          {sel.description && <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{sel.description}</p>}
          <dl className="mt-4 space-y-2 text-sm">
            {sel.ingredients.length > 0 && <div><dt className="field-label">Ingredientes</dt><dd>{sel.ingredients.join(", ")}</dd></div>}
            {sel.allergens.length > 0 && <div><dt className="field-label">Alergênicos</dt><dd className="text-primary-ink">{sel.allergens.join(", ")}</dd></div>}
            <div className="flex gap-6">
              {sel.prep_time_min ? <div><dt className="field-label">Preparo</dt><dd>{sel.prep_time_min} min</dd></div> : null}
              <div><dt className="field-label">Serve</dt><dd>{sel.serves} {sel.serves === 1 ? "pessoa" : "pessoas"}</dd></div>
              <div><dt className="field-label">Situação</dt><dd>{sel.available ? "Disponível" : "Esgotado"}</dd></div>
            </div>
          </dl>
        </Sheet>
      )}
    </main>
  );
}

function MenuList({ menu, onPick }: { menu: TableMenu; onPick: (p: Product) => void }) {
  const { list, bar } = useMenuFilter(menu);
  return (
    <div className="[&>div:first-child]:mx-0 [&>div:first-child]:bg-background [&>div:first-child]:px-0 [&>div:first-child]:pt-1">
      {bar}
      <ul className="mt-1 divide-y divide-border">
        {list.map((p) => (
          <li key={p.id}>
            <button className={`flex w-full items-center gap-3 py-3 text-left ${p.available ? "" : "opacity-50"}`} onClick={() => onPick(p)}>
              <ProductThumb url={p.image_url} name={p.name} className="h-14 w-14 shrink-0 rounded-xl" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{p.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{p.ingredients.slice(0, 4).join(", ")}</span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block font-mono text-sm text-primary-ink">{money(p.price_cents)}</span>
                <span className="block text-[11px] text-muted-foreground">{p.available ? (p.prep_time_min ? `${p.prep_time_min} min` : "") : "Esgotado"}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
