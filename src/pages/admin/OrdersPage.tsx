import { Printer, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/Spinner";
import { friendlyError } from "@/data/api";
import type { OrderStatus, PrintSector, StaffOrder } from "@/data/types";
import { api } from "@/lib/api";
import { CHANNEL_LABEL, money, timeAgo } from "@/lib/format";
import { printTicket } from "@/lib/browserPrint";
import { PageHeader, useRestaurant } from "./AdminLayout";

const COLUMNS: { status: OrderStatus; title: string; next?: OrderStatus; action?: string }[] = [
  { status: "recebido", title: "Novos", next: "em_preparo", action: "Começar preparo" },
  { status: "em_preparo", title: "Em preparo", next: "pronto", action: "Marcar pronto" },
  { status: "pronto", title: "Prontos", next: "entregue", action: "Entregue na mesa" },
];

export default function OrdersPage() {
  const r = useRestaurant();
  const [orders, setOrders] = useState<StaffOrder[] | null>(null);
  const [sector, setSector] = useState<PrintSector | "todos">("todos");
  const [sound, setSound] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [, tick] = useState(0);
  const known = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    const since = new Date(Date.now() - 12 * 3600000).toISOString();
    const list = await api.listOrders(r.id, since);
    // alerta sonoro para pedido novo
    if (known.current && sound && list.some((o) => o.status === "recebido" && !known.current!.has(o.id))) beep();
    known.current = new Set(list.map((o) => o.id));
    setOrders(list);
  }, [r.id, sound]);

  useEffect(() => {
    void load();
    const unsub = api.subscribeOrders(r.id, () => void load());
    const t = setInterval(() => tick((x) => x + 1), 30000);
    return () => { unsub(); clearInterval(t); };
  }, [r.id, load]);

  async function move(o: StaffOrder, status: OrderStatus) {
    setErr(null);
    try {
      await api.setOrderStatus(o.id, status);
      await load();
    } catch (e) {
      setErr(friendlyError(e));
    }
  }

  if (!orders) return <Spinner />;
  const visible = orders.filter((o) => sector === "todos" || o.items.some((i) => i.print_sector === sector));

  return (
    <>
      <PageHeader kicker="Operação" title="Pedidos">
        <div className="flex items-center gap-2">
          <select className="input w-auto" value={sector} onChange={(e) => setSector(e.target.value as typeof sector)} aria-label="Setor">
            <option value="todos">Todos os setores</option>
            <option value="cozinha">Cozinha</option>
            <option value="bar">Bar</option>
          </select>
          <a className="btn btn-dark" href="/cozinha" target="_blank" rel="noreferrer">Abrir tela da cozinha</a>
          <button className="btn btn-ghost" onClick={() => setSound((s) => !s)} aria-label={sound ? "Desligar som" : "Ligar som"}>
            {sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
        </div>
      </PageHeader>
      {err && <p className="mb-4 text-sm text-destructive" role="alert">{err}</p>}
      <div className="grid gap-4 lg:grid-cols-3">
        {COLUMNS.map((col) => {
          const list = visible.filter((o) => o.status === col.status);
          return (
            <section key={col.status} className="rounded-2xl bg-muted/60 p-3">
              <h2 className="mb-3 flex items-center justify-between px-1 font-display text-lg font-semibold">
                {col.title} <span className="rounded-full bg-muted px-2.5 py-0.5 font-mono text-sm">{list.length}</span>
              </h2>
              <div className="space-y-3">
                {list.map((o) => {
                  const mins = (Date.now() - new Date(o.created_at).getTime()) / 60000;
                  const late = col.status !== "pronto" && mins > 30;
                  const items = o.items.filter((i) => sector === "todos" || i.print_sector === sector);
                  return (
                    <article key={o.id} className={`panel animate-in-up p-4 ${late ? "border-destructive/60" : ""}`}>
                      <header className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-display text-xl font-semibold">#{o.short_code}</p>
                          <p className="text-sm text-muted-foreground">{o.table_label ?? CHANNEL_LABEL[o.channel]}{o.customer_name ? ` · ${o.customer_name}` : ""}</p>
                        </div>
                        <span className={`font-mono text-sm ${late ? "text-destructive" : "text-muted-foreground"}`}>{timeAgo(o.created_at)}</span>
                      </header>
                      <ul className="mt-3 space-y-1 text-sm">
                        {items.map((i, k) => (
                          <li key={k}>
                            <span className="font-semibold">{i.quantity}×</span> {i.name_snapshot}
                            {i.notes && <span className="block pl-5 text-xs text-warning">↳ {i.notes}</span>}
                          </li>
                        ))}
                      </ul>
                      {o.notes && <p className="mt-2 rounded-lg bg-accent px-2 py-1 text-xs">Obs.: {o.notes}</p>}
                      <footer className="mt-3 flex items-center gap-2">
                        {col.next && <button className="btn btn-primary flex-1 py-2" onClick={() => move(o, col.next!)}>{col.action}</button>}
                        <button className="btn btn-ghost px-3 py-2" aria-label="Imprimir" title="Imprimir comanda" onClick={() => printTicket(o, items)}><Printer size={16} /></button>
                        {col.status === "recebido" && (
                          <button className="btn btn-outline px-3 py-2 text-xs" onClick={() => confirm(`Cancelar o pedido #${o.short_code}?`) && move(o, "cancelado")}>Cancelar</button>
                        )}
                      </footer>
                      <p className="mt-2 text-right font-mono text-xs text-muted-foreground">{money(o.subtotal_cents)}</p>
                    </article>
                  );
                })}
                {list.length === 0 && <p className="px-1 py-6 text-center text-sm text-subtle">Nada por aqui.</p>}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}

function beep() {
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.connect(g);
    g.connect(ctx.destination);
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.2, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    o.start();
    o.stop(ctx.currentTime + 0.6);
  } catch { /* navegador bloqueou áudio */ }
}
