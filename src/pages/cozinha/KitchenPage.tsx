import { ArrowLeft, Check, ChefHat, Maximize, Printer, Undo2, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Navigate } from "react-router-dom";
import { Logo } from "@/components/Logo";
import { Spinner } from "@/components/Spinner";
import { friendlyError } from "@/data/api";
import type { MyRestaurant, OrderStatus, PrintSector, StaffOrder } from "@/data/types";
import { api } from "@/lib/api";
import { printTicket } from "@/lib/browserPrint";
import { CHANNEL_LABEL } from "@/lib/format";

// Tela da cozinha (KDS): esteira de produção para o computador/TV da cozinha.
// Cada toque muda o status do pedido, e é esse status que o cliente acompanha no celular.
const LANES: { status: OrderStatus; title: string; hint: string; next: OrderStatus; action: string; back?: OrderStatus }[] = [
  { status: "recebido", title: "Em aberto", hint: "Confirme para começar", next: "em_preparo", action: "Confirmar e preparar" },
  { status: "em_preparo", title: "Em produção", hint: "Marque quando sair do fogo", next: "pronto", action: "Pronto", back: "recebido" },
  { status: "pronto", title: "Prontos", hint: "Aguardando garçom / entregador", next: "entregue", action: "Retirado", back: "em_preparo" },
];

export default function KitchenPage() {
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
  if (!session.email) return <Navigate to="/admin/login?voltar=/cozinha" replace />;
  if (!session.r) return <p className="p-10 text-center text-muted-foreground">Seu usuário não está vinculado a nenhum restaurante.</p>;
  return <Board r={session.r} />;
}

function Board({ r }: { r: MyRestaurant }) {
  const [orders, setOrders] = useState<StaffOrder[] | null>(null);
  const [prep, setPrep] = useState<Map<string, number>>(new Map());
  const [sector, setSector] = useState<PrintSector | "todos">(() => (localStorage.getItem("fm_kds_sector") as PrintSector | null) ?? "cozinha");
  const [sound, setSound] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [flash, setFlash] = useState<Set<string>>(new Set());
  const known = useRef<Set<string> | null>(null);
  const soundRef = useRef(sound);
  soundRef.current = sound;

  const load = useCallback(async () => {
    const list = await api.listOrders(r.id, new Date(Date.now() - 12 * 3600000).toISOString());
    const fresh = known.current ? list.filter((o) => o.status === "recebido" && !known.current!.has(o.id)).map((o) => o.id) : [];
    if (fresh.length) {
      if (soundRef.current) chime();
      setFlash(new Set(fresh));
      setTimeout(() => setFlash(new Set()), 6000);
    }
    known.current = new Set(list.map((o) => o.id));
    setOrders(list);
  }, [r.id]);

  useEffect(() => {
    void load();
    void api.listProducts(r.id).then((ps) => setPrep(new Map(ps.map((p) => [p.name, p.prep_time_min ?? 0]))));
    const unsub = api.subscribeOrders(r.id, () => void load());
    const clock = setInterval(() => setNow(Date.now()), 1000);
    const safety = setInterval(() => void load(), 30000);
    return () => { unsub(); clearInterval(clock); clearInterval(safety); };
  }, [r.id, load]);
  useEffect(() => localStorage.setItem("fm_kds_sector", sector), [sector]);

  const lanes = useMemo(() => {
    const vis = (orders ?? [])
      .map((o) => ({ ...o, items: o.items.filter((i) => sector === "todos" || i.print_sector === sector) }))
      .filter((o) => o.items.length > 0);
    return LANES.map((l) => ({ ...l, list: vis.filter((o) => o.status === l.status).sort((a, b) => a.created_at.localeCompare(b.created_at)) }));
  }, [orders, sector]);

  async function move(o: StaffOrder, status: OrderStatus) {
    setErr(null);
    setOrders((cur) => cur?.map((x) => (x.id === o.id ? { ...x, status, status_changed_at: new Date().toISOString() } : x)) ?? cur); // resposta imediata
    try { await api.setOrderStatus(o.id, status); } catch (e) { setErr(friendlyError(e)); }
    await load();
  }

  if (!orders) return <Spinner />;
  const clock = new Date(now).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

  return (
    <div className="flex h-dvh flex-col bg-background">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-border px-5 py-3">
        <div className="flex items-center gap-3">
          <Logo compact />
          <div>
            <p className="font-display text-xl font-semibold leading-tight">Cozinha</p>
            <p className="text-xs text-muted-foreground">{r.name}</p>
          </div>
        </div>
        <div className="flex rounded-xl bg-muted p-1" role="tablist" aria-label="Setor">
          {(["cozinha", "bar", "todos"] as const).map((s) => (
            <button key={s} role="tab" aria-selected={sector === s} onClick={() => setSector(s)}
              className={`rounded-lg px-4 py-1.5 text-sm font-medium capitalize ${sector === s ? "bg-surface text-foreground shadow-sm" : "text-muted-foreground"}`}>{s === "todos" ? "Tudo" : s}</button>
          ))}
        </div>
        {err && <p className="text-sm text-destructive" role="alert">{err}</p>}
        <div className="ml-auto flex items-center gap-2">
          <span className="mr-2 font-mono text-2xl font-semibold tabular-nums">{clock}</span>
          <button className="btn btn-ghost px-3" onClick={() => setSound((x) => !x)} aria-label={sound ? "Desligar som" : "Ligar som"}>{sound ? <Volume2 size={18} /> : <VolumeX size={18} />}</button>
          <button className="btn btn-ghost px-3" onClick={() => void document.documentElement.requestFullscreen?.().catch(() => {})} aria-label="Tela cheia"><Maximize size={18} /></button>
          {r.role !== "kitchen" && <a className="btn btn-ghost px-3" href="/admin/pedidos" aria-label="Voltar ao painel"><ArrowLeft size={18} /></a>}
        </div>
      </header>

      <main className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 lg:grid-cols-3 lg:overflow-hidden">
        {lanes.map((lane) => (
          <section key={lane.status} className="flex min-h-0 flex-col rounded-2xl bg-muted/70">
            <header className="flex items-baseline justify-between px-4 pb-2 pt-4">
              <div>
                <h2 className="font-display text-2xl font-semibold">{lane.title}</h2>
                <p className="text-xs text-muted-foreground">{lane.hint}</p>
              </div>
              <span className={`grid min-w-10 place-items-center rounded-full px-3 py-1 font-mono text-lg font-semibold ${lane.status === "recebido" && lane.list.length ? "bg-primary text-primary-foreground" : "bg-surface"}`}>{lane.list.length}</span>
            </header>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 pb-3">
              {lane.list.map((o) => (
                <Ticket key={o.id} o={o} lane={lane} now={now} prep={prep} flash={flash.has(o.id)} onMove={move} />
              ))}
              {lane.list.length === 0 && (
                <div className="grid place-items-center gap-2 py-14 text-center text-muted-foreground">
                  {lane.status === "recebido" ? <ChefHat size={28} /> : <Check size={28} />}
                  <p className="text-sm">{lane.status === "recebido" ? "Nenhum pedido novo" : "Nada aqui"}</p>
                </div>
              )}
            </div>
          </section>
        ))}
      </main>
    </div>
  );
}

function Ticket({ o, lane, now, prep, flash, onMove }: {
  o: StaffOrder; lane: (typeof LANES)[number]; now: number; prep: Map<string, number>; flash: boolean; onMove: (o: StaffOrder, s: OrderStatus) => void;
}) {
  const since = lane.status === "recebido" ? o.created_at : o.status_changed_at;
  const secs = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
  const total = Math.max(0, Math.floor((now - new Date(o.created_at).getTime()) / 1000));
  const target = Math.max(5, ...o.items.map((i) => prep.get(i.name_snapshot) ?? 0)) * 60;
  // tempo de referência: aberto há > 3 min já pede atenção; em produção compara com o preparo previsto
  const level = lane.status === "recebido" ? (secs > 300 ? 2 : secs > 180 ? 1 : 0)
    : lane.status === "em_preparo" ? (secs > target + 600 ? 2 : secs > target ? 1 : 0) : (secs > 600 ? 1 : 0);
  const tone = ["border-border", "border-primary", "border-destructive"][level];
  const timer = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  const where = o.table_label ?? (o.channel === "salao" ? "Balcão" : CHANNEL_LABEL[o.channel]);

  return (
    <article className={`animate-in-up rounded-2xl border-2 bg-surface p-4 shadow-sm ${tone} ${flash ? "ring-4 ring-primary/40" : ""}`}>
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="font-display text-3xl font-semibold leading-none">#{o.short_code}</p>
          <p className="mt-1 text-base font-medium">{where}{o.customer_name ? <span className="font-normal text-muted-foreground"> · {o.customer_name}</span> : null}</p>
        </div>
        <div className="text-right">
          <p className={`font-mono text-2xl font-semibold tabular-nums ${level === 2 ? "text-destructive" : level === 1 ? "text-primary-ink" : ""}`}>{timer}</p>
          <p className="text-[11px] text-muted-foreground">{lane.status === "em_preparo" ? `previsto ${Math.round(target / 60)} min` : `pedido há ${Math.floor(total / 60)} min`}</p>
        </div>
      </header>
      {lane.status === "em_preparo" && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
          <div className={`h-full rounded-full ${level ? "bg-destructive" : "bg-foreground"}`} style={{ width: `${Math.min(100, (secs / target) * 100)}%` }} />
        </div>
      )}
      <ul className="mt-3 space-y-1.5">
        {o.items.map((i, k) => (
          <li key={k} className="text-lg leading-snug">
            <span className="mr-2 inline-grid min-w-8 place-items-center rounded-md bg-foreground px-1.5 font-mono text-base font-semibold text-background">{i.quantity}</span>
            {i.name_snapshot}
            {i.notes && <span className="block pl-10 text-sm font-semibold text-primary-ink">↳ {i.notes}</span>}
          </li>
        ))}
      </ul>
      {o.notes && <p className="mt-3 rounded-lg bg-accent px-3 py-2 text-sm font-medium">Obs.: {o.notes}</p>}
      <footer className="mt-4 flex gap-2">
        {lane.back && <button className="btn btn-ghost px-3" title="Voltar etapa" aria-label="Voltar etapa" onClick={() => onMove(o, lane.back!)}><Undo2 size={18} /></button>}
        <button className={`btn flex-1 py-3 text-base ${lane.status === "pronto" ? "btn-dark" : "btn-primary"}`} onClick={() => onMove(o, lane.next)}>{lane.action}</button>
        <button className="btn btn-ghost px-3" title="Imprimir comanda" aria-label="Imprimir comanda" onClick={() => printTicket(o, o.items)}><Printer size={18} /></button>
      </footer>
    </article>
  );
}

function chime() {
  try {
    const ctx = new AudioContext();
    [0, 0.18].forEach((t, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.connect(g); g.connect(ctx.destination);
      o.frequency.value = i ? 1320 : 990;
      g.gain.setValueAtTime(0.25, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.5);
      o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.5);
    });
  } catch { /* navegador bloqueou o áudio até o primeiro toque */ }
}
