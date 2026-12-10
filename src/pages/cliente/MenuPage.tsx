import { Clock, Minus, Play, Plus, Receipt, ShoppingBag, Sparkles, Users } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { LogoF } from "@/components/Logo";
import { ProductThumb } from "@/components/ProductMedia";
import { Sheet } from "@/components/Sheet";
import { Spinner } from "@/components/Spinner";
import { friendlyError } from "@/data/api";
import type { Product, TableMenu, TableTab } from "@/data/types";
import { api } from "@/lib/api";
import { useCart } from "@/lib/cart";
import { money } from "@/lib/format";
import { getTracking, initPixel, track } from "@/lib/tracking";
import { splitEqually } from "../../../supabase/functions/_shared/split";
import { AssistantSheet } from "./AssistantSheet";

export default function MenuPage() {
  const { qr = "" } = useParams();
  const nav = useNavigate();
  const [menu, setMenu] = useState<TableMenu | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeCat, setActiveCat] = useState<string | null>(null);
  const [open, setOpen] = useState<Product | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [tabOpen, setTabOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const cart = useCart(qr);
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const tabsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    sessionStorage.setItem("fm_last_qr", qr);
    api.getTableMenu(qr).then((m) => {
      setMenu(m);
      setActiveCat(m.categories[0]?.id ?? null);
      initPixel(m.restaurant.meta_pixel_id);
    }).catch((e) => setError(friendlyError(e)));
  }, [qr]);

  const byId = useMemo(() => new Map(menu?.products.map((p) => [p.id, p]) ?? []), [menu]);
  const featured = useMemo(() => menu?.products.filter((p) => p.featured && p.available) ?? [], [menu]);
  const cartTotal = cart.lines.reduce((a, l) => a + (byId.get(l.product_id)?.price_cents ?? 0) * l.quantity, 0);

  // destaca a aba da categoria visível na tela
  useEffect(() => {
    if (!menu) return;
    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (vis) setActiveCat(vis.target.getAttribute("data-cat"));
      },
      { rootMargin: "-130px 0px -60% 0px" },
    );
    Object.values(sectionRefs.current).forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, [menu]);

  useEffect(() => {
    tabsRef.current?.querySelector(`[data-tab="${activeCat}"]`)?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [activeCat]);

  const openProduct = useCallback((p: Product) => {
    setOpen(p);
    track("ViewContent", { content_ids: [p.id], content_name: p.name, content_type: "product", value: p.price_cents / 100 });
  }, []);

  const addToCart = useCallback((p: Product, qty: number, notes?: string) => {
    cart.add(p.id, qty, notes);
    track("AddToCart", { content_ids: [p.id], content_name: p.name, content_type: "product", value: (p.price_cents * qty) / 100 });
  }, [cart]);

  if (error) return <FullMessage title="Ops" text={error} />;
  if (!menu) return <Spinner label="Abrindo o cardápio" />;

  return (
    <div className="mx-auto min-h-dvh max-w-lg pb-36">
      {/* topo */}
      <header className="relative overflow-hidden px-5 pb-4 pt-7">
        {menu.restaurant.cover_url && <img src={menu.restaurant.cover_url} alt="" className="absolute inset-0 h-full w-full object-cover opacity-25" />}
        <div className="relative flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            {menu.restaurant.logo_url ? (
              <img src={menu.restaurant.logo_url} alt="" className="h-12 w-12 rounded-xl object-cover" />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent"><LogoF className="h-6 w-7" /></div>
            )}
            <div>
              <p className="kicker">{menu.table.label}</p>
              <h1 className="font-display text-2xl font-semibold leading-tight">{menu.restaurant.name}</h1>
            </div>
          </div>
          <button onClick={() => setTabOpen(true)} className="btn btn-ghost shrink-0 rounded-full px-3.5 py-2 text-xs">
            <Receipt size={16} /> Minha conta
          </button>
        </div>
      </header>

      {/* abas de categoria */}
      <nav ref={tabsRef} className="glass no-scrollbar sticky top-0 z-30 flex gap-1.5 overflow-x-auto border-b border-border px-4 py-2.5" aria-label="Categorias">
        {menu.categories.map((c) => (
          <button
            key={c.id}
            data-tab={c.id}
            onClick={() => sectionRefs.current[c.id]?.scrollIntoView({ behavior: "smooth", block: "start" })}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition ${
              activeCat === c.id ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"
            }`}
            aria-current={activeCat === c.id}
          >
            {c.name}
          </button>
        ))}
      </nav>

      {/* destaques */}
      {featured.length > 0 && (
        <section className="pt-5">
          <h2 className="px-5 font-display text-lg font-semibold">Mais pedidos</h2>
          <div className="no-scrollbar mt-3 flex gap-3 overflow-x-auto px-5 pb-1">
            {featured.map((p) => (
              <button key={p.id} onClick={() => openProduct(p)} className="w-40 shrink-0 text-left">
                <div className="relative">
                  <ProductThumb url={p.image_url} name={p.name} className="h-32 w-full rounded-2xl" />
                  {p.video_url && <span className="absolute right-2 top-2 rounded-full bg-black/60 p-1.5 text-white"><Play size={12} fill="currentColor" /></span>}
                </div>
                <div className="px-1 pt-2">
                  <p className="line-clamp-1 text-sm font-semibold">{p.name}</p>
                  <p className="mt-1 font-mono text-sm text-primary-ink">{money(p.price_cents)}</p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* produtos por categoria */}
      {menu.categories.map((c) => {
        const items = menu.products.filter((p) => p.category_id === c.id);
        if (!items.length) return null;
        return (
          <section key={c.id} ref={(el) => { sectionRefs.current[c.id] = el; }} data-cat={c.id} className="scroll-mt-16 px-5 pt-7">
            <h2 className="font-display text-xl font-semibold">{c.name}</h2>
            <ul className="mt-2 divide-y divide-border">
              {items.map((p) => (
                <li key={p.id}>
                  <button onClick={() => openProduct(p)} disabled={!p.available} className="flex w-full gap-4 py-4 text-left disabled:opacity-50">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{p.name}</p>
                      {p.description && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{p.description}</p>}
                      <div className="mt-2 flex items-center gap-3 text-xs text-muted-foreground">
                        <span className="font-mono text-sm font-semibold text-primary-ink">{money(p.price_cents)}</span>
                        {p.prep_time_min != null && <span className="flex items-center gap-1"><Clock size={12} />{p.prep_time_min} min</span>}
                        {p.serves > 1 && <span className="flex items-center gap-1"><Users size={12} />serve {p.serves}</span>}
                        {!p.available && <span className="text-destructive">Esgotado</span>}
                      </div>
                    </div>
                    <div className="relative shrink-0">
                      <ProductThumb url={p.image_url} name={p.name} className="h-24 w-24 rounded-2xl" />
                      {p.video_url && (
                        <span className="absolute bottom-1.5 right-1.5 flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-white">
                          <Play size={10} fill="currentColor" /> vídeo
                        </span>
                      )}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      {/* barra inferior */}
      <div className="fixed inset-x-0 bottom-0 z-40 mx-auto flex max-w-lg gap-2 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {menu.restaurant.ai_enabled && (
          <button onClick={() => setAiOpen(true)} className="btn h-14 rounded-2xl border border-border bg-surface px-4 shadow-lg shadow-black/5" aria-label="Assistente">
            <Sparkles size={20} className="text-primary-ink" />
            {cart.count === 0 && <span>Me ajuda a escolher</span>}
          </button>
        )}
        {cart.count > 0 && (
          <button onClick={() => { setCartOpen(true); track("InitiateCheckout", { value: cartTotal / 100, num_items: cart.count }); }} className="btn btn-primary shadow-brand h-14 flex-1 justify-between rounded-2xl px-5">
            <span className="flex items-center gap-2"><ShoppingBag size={20} /> Ver pedido · {cart.count}</span>
            <span className="font-mono">{money(cartTotal)}</span>
          </button>
        )}
      </div>

      <ProductSheet product={open} onClose={() => setOpen(null)} onAdd={addToCart} />
      <CartSheet
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        qr={qr}
        cart={cart}
        byId={byId}
        total={cartTotal}
        onPlaced={(token) => nav(`/pedido/${token}`)}
      />
      <TabSheet open={tabOpen} onClose={() => setTabOpen(false)} qr={qr} />
      {menu.restaurant.ai_enabled && (
        <AssistantSheet open={aiOpen} onClose={() => setAiOpen(false)} qr={qr} menu={menu} cart={cart.lines} onAdd={(p) => addToCart(p, 1)} onOpenProduct={openProduct} />
      )}
    </div>
  );
}

function ProductSheet({ product, onClose, onAdd }: { product: Product | null; onClose: () => void; onAdd: (p: Product, q: number, notes?: string) => void }) {
  const [qty, setQty] = useState(1);
  const [notes, setNotes] = useState("");
  useEffect(() => { setQty(1); setNotes(""); }, [product]);
  if (!product) return null;
  const p = product;
  return (
    <Sheet
      open
      onClose={onClose}
      title={p.name}
      footer={
        <div className="flex items-center gap-3">
          <div className="flex items-center rounded-xl bg-muted">
            <button className="p-3" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="Diminuir"><Minus size={18} /></button>
            <span className="w-6 text-center font-mono font-semibold" aria-live="polite">{qty}</span>
            <button className="p-3" onClick={() => setQty((q) => Math.min(99, q + 1))} aria-label="Aumentar"><Plus size={18} /></button>
          </div>
          <button className="btn btn-primary h-12 flex-1 justify-between" disabled={!p.available} onClick={() => { onAdd(p, qty, notes.trim() || undefined); onClose(); }}>
            <span>Adicionar</span><span className="font-mono">{money(p.price_cents * qty)}</span>
          </button>
        </div>
      }
    >
      <div className="-mx-5 overflow-hidden bg-black">
        {p.video_url ? (
          <video src={p.video_url} poster={p.image_url ?? undefined} autoPlay muted loop playsInline controls className="aspect-[4/5] max-h-[50dvh] w-full object-cover" />
        ) : (
          <ProductThumb url={p.image_url} name={p.name} className="aspect-[4/3] w-full" />
        )}
      </div>
      <div className="space-y-4 pt-4">
        {p.description && <p className="text-muted-foreground">{p.description}</p>}
        <div className="flex flex-wrap gap-2 text-xs">
          {p.prep_time_min != null && <span className="flex items-center gap-1 rounded-full bg-muted px-3 py-1.5"><Clock size={13} /> Fica pronto em ~{p.prep_time_min} min</span>}
          {p.serves > 1 && <span className="flex items-center gap-1 rounded-full bg-muted px-3 py-1.5"><Users size={13} /> Serve {p.serves}</span>}
          {p.tags.map((t) => <span key={t} className="rounded-full bg-accent px-3 py-1.5 text-primary-soft">{t}</span>)}
        </div>
        {p.ingredients.length > 0 && (
          <div>
            <p className="field-label">O que vai no prato</p>
            <p className="mt-1 text-sm">{p.ingredients.join(" · ")}</p>
          </div>
        )}
        {p.allergens.length > 0 && <p className="text-sm text-warning">Contém: {p.allergens.join(", ")}</p>}
        <label className="block">
          <span className="field-label">Alguma observação?</span>
          <input className="input mt-1" maxLength={200} placeholder="Ex.: sem cebola, ponto da carne" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
      </div>
    </Sheet>
  );
}

function CartSheet({ open, onClose, qr, cart, byId, total, onPlaced }: {
  open: boolean; onClose: () => void; qr: string; cart: ReturnType<typeof useCart>; byId: Map<string, Product>; total: number; onPlaced: (token: string) => void;
}) {
  const [name, setName] = useState(() => localStorage.getItem("fm_name") ?? "");
  const [notes, setNotes] = useState("");
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function send() {
    setSending(true);
    setErr(null);
    try {
      localStorage.setItem("fm_name", name.trim());
      const res = await api.placeOrder(qr, cart.lines, name.trim() || null, notes.trim() || null, getTracking());
      track("Purchase", { value: res.subtotal_cents / 100, content_ids: cart.lines.map((l) => l.product_id), content_type: "product", num_items: cart.count }, res.order_id);
      void api.sendConversion(res.public_token);
      cart.clear();
      onPlaced(res.public_token);
    } catch (e) {
      setErr(friendlyError(e));
    } finally {
      setSending(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Seu pedido"
      footer={
        <div className="space-y-2">
          {err && <p className="text-sm text-destructive" role="alert">{err}</p>}
          <button className="btn btn-primary h-12 w-full justify-between" disabled={sending || cart.count === 0} onClick={send}>
            <span>{sending ? "Enviando…" : "Enviar pedido para a cozinha"}</span><span className="font-mono">{money(total)}</span>
          </button>
          <p className="text-center text-xs text-muted-foreground">O pagamento é feito no caixa ou com o garçom.</p>
        </div>
      }
    >
      <ul className="divide-y divide-border">
        {cart.lines.map((l, i) => {
          const p = byId.get(l.product_id);
          if (!p) return null;
          return (
            <li key={i} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{p.name}</p>
                {l.notes && <p className="text-xs text-muted-foreground">Obs.: {l.notes}</p>}
                <p className="font-mono text-sm text-primary-ink">{money(p.price_cents * l.quantity)}</p>
              </div>
              <div className="flex items-center rounded-xl bg-muted">
                <button className="p-2.5" onClick={() => cart.setQty(i, l.quantity - 1)} aria-label="Diminuir"><Minus size={16} /></button>
                <span className="w-6 text-center font-mono">{l.quantity}</span>
                <button className="p-2.5" onClick={() => cart.setQty(i, l.quantity + 1)} aria-label="Aumentar"><Plus size={16} /></button>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="mt-4 space-y-3">
        <label className="block">
          <span className="field-label">Seu nome (opcional)</span>
          <input className="input mt-1" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Para o garçom te chamar" />
        </label>
        <label className="block">
          <span className="field-label">Observação geral</span>
          <input className="input mt-1" maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ex.: trazer as bebidas primeiro" />
        </label>
      </div>
    </Sheet>
  );
}

function TabSheet({ open, onClose, qr }: { open: boolean; onClose: () => void; qr: string }) {
  const [tab, setTab] = useState<TableTab | null>(null);
  const [people, setPeople] = useState(2);
  useEffect(() => {
    if (open) api.getTableTab(qr).then(setTab).catch(() => setTab(null));
  }, [open, qr]);
  const fee = tab?.service_fee_pct ?? 0;
  const split = tab && tab.subtotal_cents > 0 ? splitEqually(tab.subtotal_cents, people, fee) : null;
  return (
    <Sheet open={open} onClose={onClose} title="Conta da mesa">
      {!tab ? <Spinner /> : tab.items.length === 0 ? (
        <p className="py-6 text-center text-muted-foreground">Nenhum pedido nesta mesa ainda.</p>
      ) : (
        <div className="space-y-4">
          <ul className="divide-y divide-border text-sm">
            {tab.items.map((i, k) => (
              <li key={k} className="flex justify-between py-2">
                <span>{i.quantity}× {i.name}</span>
                <span className="font-mono">{money(i.unit_price_cents * i.quantity)}</span>
              </li>
            ))}
          </ul>
          <div className="space-y-1 border-t border-border pt-3 text-sm">
            <Row label="Subtotal" value={money(split!.subtotal_cents)} />
            {fee > 0 && <Row label={`Serviço (${fee}%)`} value={money(split!.service_fee_cents)} />}
            <Row label="Total" value={money(split!.total_cents)} strong />
          </div>
          <div className="panel p-4">
            <p className="field-label">Dividir igualmente</p>
            <div className="mt-2 flex items-center gap-3">
              <div className="flex items-center rounded-xl bg-muted">
                <button className="p-2.5" onClick={() => setPeople((n) => Math.max(1, n - 1))} aria-label="Menos pessoas"><Minus size={16} /></button>
                <span className="w-8 text-center font-mono">{people}</span>
                <button className="p-2.5" onClick={() => setPeople((n) => Math.min(30, n + 1))} aria-label="Mais pessoas"><Plus size={16} /></button>
              </div>
              <span className="text-sm text-muted-foreground">pessoas</span>
              <span className="ml-auto font-mono text-lg font-semibold text-primary-ink">{money(split!.people[0].total_cents)}</span>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Quer dividir pelo que cada um comeu? Peça ao assistente.</p>
          </div>
        </div>
      )}
    </Sheet>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between ${strong ? "text-base font-semibold" : "text-muted-foreground"}`}>
      <span>{label}</span><span className="font-mono">{value}</span>
    </div>
  );
}

export function FullMessage({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 p-8 text-center">
      <LogoF className="h-10 w-12" />
      <h1 className="font-display text-2xl font-semibold">{title}</h1>
      <p className="max-w-xs text-muted-foreground">{text}</p>
    </div>
  );
}
