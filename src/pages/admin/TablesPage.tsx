import { Clock, MessageSquareText, Printer, Receipt, Users } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Sheet } from "@/components/Sheet";
import { Spinner } from "@/components/Spinner";
import { friendlyError } from "@/data/api";
import type { TableOverview, TablesOverview } from "@/data/types";
import { api } from "@/lib/api";
import { money, STATUS_LABEL, timeAgo } from "@/lib/format";
import { printBill } from "@/lib/browserPrint";
import { PageHeader, useRestaurant } from "./AdminLayout";

type Filter = "todas" | "abertas" | "livres";

export default function TablesPage() {
  const r = useRestaurant();
  const [data, setData] = useState<TablesOverview | null>(null);
  const [filter, setFilter] = useState<Filter>("todas");
  const [openId, setOpenId] = useState<string | null>(null);
  const [, tick] = useState(0);

  const load = useCallback(() => api.tablesOverview(r.id).then(setData), [r.id]);
  useEffect(() => {
    void load();
    const unsub = api.subscribeOrders(r.id, () => void load());
    const t = setInterval(() => { tick((x) => x + 1); void load(); }, 30000);
    return () => { unsub(); clearInterval(t); };
  }, [r.id, load]);

  const stats = useMemo(() => {
    const open = data?.tables.filter((t) => t.tab) ?? [];
    return {
      open: open.length,
      free: (data?.tables.length ?? 0) - open.length,
      openTotal: open.reduce((a, t) => a + t.tab!.total_cents, 0),
      people: open.reduce((a, t) => a + (t.tab!.people_count ?? 0), 0),
    };
  }, [data]);

  if (!data) return <Spinner />;
  const list = data.tables.filter((t) => filter === "todas" || (filter === "abertas" ? t.tab : !t.tab));
  const selected = data.tables.find((t) => t.id === openId) ?? null;

  return (
    <>
      <PageHeader kicker="Salão" title="Mesas">
        <div className="flex rounded-xl bg-muted p-1" role="tablist" aria-label="Filtro">
          {(["todas", "abertas", "livres"] as Filter[]).map((f) => (
            <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium capitalize ${filter === f ? "bg-surface text-foreground shadow-sm" : "text-muted-foreground"}`}>{f}</button>
          ))}
        </div>
        <a className="btn btn-dark" href="/garcom" target="_blank" rel="noreferrer">Abrir app do garçom</a>
      </PageHeader>

      <div className="mb-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Mesas abertas" value={String(stats.open)} hint={stats.people ? `${stats.people} pessoas` : undefined} />
        <Kpi label="Mesas livres" value={String(stats.free)} />
        <Kpi label="Contas fechadas hoje" value={String(data.closed_today)} hint={money(data.closed_today_total_cents)} />
        <Kpi label="Em aberto agora" value={money(stats.openTotal)} hint="com serviço" />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
        {list.map((t) => <TableCard key={t.id} t={t} onOpen={() => setOpenId(t.id)} />)}
      </div>
      {list.length === 0 && <p className="py-12 text-center text-muted-foreground">Nenhuma mesa neste filtro.</p>}

      {selected?.tab && <TableSheet t={selected} feePct={data.service_fee_pct} onClose={() => setOpenId(null)} onChanged={load} />}
    </>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="panel p-4">
      <p className="field-label">{label}</p>
      <p className="mt-2 font-mono text-2xl font-semibold">{value}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function TableCard({ t, onOpen }: { t: TableOverview; onOpen: () => void }) {
  if (!t.tab) {
    return (
      <div className="flex min-h-36 flex-col justify-between rounded-2xl border border-dashed border-border-strong p-4 text-muted-foreground">
        <p className="font-display text-lg font-semibold text-foreground">{t.label}</p>
        <div>
          <p className="text-sm">Livre</p>
          <p className="text-xs">{t.seats} lugares{t.waiter_name ? ` · ${t.waiter_name}` : ""}</p>
        </div>
      </div>
    );
  }
  const tab = t.tab;
  const items = tab.orders.reduce((a, o) => a + (o.status === "cancelado" ? 0 : o.items.reduce((b, i) => b + i.quantity, 0)), 0);
  return (
    <button onClick={onOpen} className="panel relative flex min-h-36 flex-col justify-between overflow-hidden p-4 text-left transition hover:border-primary/50">
      <span className="absolute inset-y-0 left-0 w-1 bg-primary" />
      <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
        <p className="whitespace-nowrap font-display text-lg font-semibold">{t.label}</p>
        {tab.pending_orders > 0 && <span className="whitespace-nowrap rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-primary-ink">{tab.pending_orders} na cozinha</span>}
      </div>
      <div>
        <p className="font-mono text-xl font-semibold">{money(tab.total_cents)}</p>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
          <span className="flex items-center gap-1"><Clock size={12} />{timeAgo(tab.opened_at)}</span>
          <span>{items} itens</span>
          {tab.people_count && <span className="flex items-center gap-1"><Users size={12} />{tab.people_count}</span>}
          {tab.notes && <MessageSquareText size={12} className="text-primary-ink" aria-label="Tem observação" />}
        </p>
        {t.waiter_name && <p className="mt-0.5 text-xs text-muted-foreground">{t.waiter_name}</p>}
      </div>
    </button>
  );
}

const PAYMENTS = ["Pix", "Cartão de crédito", "Cartão de débito", "Dinheiro", "Dividido"];

function TableSheet({ t, feePct, onClose, onChanged }: { t: TableOverview; feePct: number; onClose: () => void; onChanged: () => Promise<unknown> }) {
  const tab = t.tab!;
  const [notes, setNotes] = useState(tab.notes ?? "");
  const [people, setPeople] = useState(tab.people_count?.toString() ?? "");
  const [payment, setPayment] = useState(PAYMENTS[0]);
  const [closing, setClosing] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const dirty = notes !== (tab.notes ?? "") || people !== (tab.people_count?.toString() ?? "");
  const perPerson = Number(people) > 0 ? Math.ceil(tab.total_cents / Number(people)) : null;

  async function saveInfo() {
    try { await api.setTabInfo(tab.id, notes.trim() || null, people ? Number(people) : null); await onChanged(); setMsg("Salvo."); }
    catch (e) { setMsg(friendlyError(e)); }
  }
  async function close() {
    try {
      if (dirty) await api.setTabInfo(tab.id, notes.trim() || null, people ? Number(people) : null);
      await api.closeTab(tab.id, payment);
      await onChanged();
      onClose();
    } catch (e) { setMsg(friendlyError(e)); }
  }

  return (
    <Sheet open onClose={onClose} title={<span>{t.label} <span className="text-sm font-normal text-muted-foreground">· aberta há {timeAgo(tab.opened_at)}{t.waiter_name ? ` · ${t.waiter_name}` : ""}</span></span>}
      footer={closing ? (
        <div className="space-y-3">
          <p className="text-sm font-semibold">Fechar a conta de {money(tab.total_cents)}?</p>
          <div className="flex flex-wrap gap-2">
            {PAYMENTS.map((p) => <button key={p} onClick={() => setPayment(p)} className={`rounded-full px-3 py-1.5 text-sm ${payment === p ? "bg-foreground text-background" : "bg-muted"}`}>{p}</button>)}
          </div>
          {tab.pending_orders > 0 && <p className="text-xs text-warning">Atenção: {tab.pending_orders} pedido(s) ainda não entregue(s).</p>}
          <div className="flex gap-2">
            <button className="btn btn-ghost flex-1" onClick={() => setClosing(false)}>Voltar</button>
            <button className="btn btn-primary flex-1" onClick={close}>Confirmar fechamento</button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <button className="btn btn-outline" onClick={() => printBill(t, feePct)}><Printer size={16} /> Imprimir conta</button>
          <button className="btn btn-primary flex-1" onClick={() => setClosing(true)}><Receipt size={16} /> Fechar conta</button>
        </div>
      )}>
      <div className="space-y-5">
        <div className="grid grid-cols-3 gap-2 text-center">
          <Mini label="Consumo" value={money(tab.subtotal_cents)} />
          <Mini label={`Serviço ${feePct}%`} value={money(tab.service_fee_cents)} />
          <Mini label="Total" value={money(tab.total_cents)} strong />
        </div>

        <section>
          <p className="field-label">Pedidos e itens</p>
          <ul className="mt-2 space-y-3">
            {tab.orders.map((o) => (
              <li key={o.code} className={`rounded-xl border border-border p-3 ${o.status === "cancelado" ? "opacity-50" : ""}`}>
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Pedido #{o.code} · {new Date(o.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}{o.customer_name ? ` · ${o.customer_name}` : ""}</span>
                  <StatusPill status={o.status} />
                </div>
                <ul className="mt-2 space-y-1 text-sm">
                  {o.items.map((i, k) => (
                    <li key={k} className="flex justify-between gap-3">
                      <span>{i.quantity}× {i.name}{i.notes && <span className="block text-xs text-muted-foreground">↳ {i.notes}</span>}</span>
                      <span className="font-mono">{money(i.unit_price_cents * i.quantity)}</span>
                    </li>
                  ))}
                </ul>
                {o.notes && <p className="mt-2 text-xs text-muted-foreground">Obs. do pedido: {o.notes}</p>}
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-3">
          <label className="block">
            <span className="field-label">Observações da mesa</span>
            <textarea className="input mt-1" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ex.: aniversário, alergia, pediu conta dividida" />
          </label>
          <div className="flex items-end gap-3">
            <label className="w-32">
              <span className="field-label">Pessoas</span>
              <input className="input mt-1 font-mono" inputMode="numeric" value={people} onChange={(e) => setPeople(e.target.value.replace(/\D/g, "").slice(0, 3))} />
            </label>
            {perPerson && <p className="pb-2.5 text-sm text-muted-foreground">≈ {money(perPerson)} por pessoa</p>}
            {dirty && <button className="btn btn-ghost ml-auto" onClick={saveInfo}>Salvar</button>}
          </div>
          {msg && <p className="text-xs text-muted-foreground" role="status">{msg}</p>}
        </section>
      </div>
    </Sheet>
  );
}

function Mini({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`rounded-xl p-3 ${strong ? "bg-foreground text-background" : "bg-muted"}`}>
      <p className={`text-[11px] uppercase tracking-wide ${strong ? "opacity-70" : "text-muted-foreground"}`}>{label}</p>
      <p className="mt-1 font-mono text-sm font-semibold">{value}</p>
    </div>
  );
}

function StatusPill({ status }: { status: keyof typeof STATUS_LABEL }) {
  const tone = status === "entregue" ? "bg-muted text-muted-foreground" : status === "cancelado" ? "bg-muted text-destructive" : "bg-accent text-primary-ink";
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${tone}`}>{STATUS_LABEL[status]}</span>;
}
