import { useEffect, useMemo, useState } from "react";
import { Spinner } from "@/components/Spinner";
import type { Channel, ChannelDay, TopProduct, WaiterCommission } from "@/data/types";
import { api } from "@/lib/api";
import { CHANNEL_LABEL, daysAgoLocal, firstOfMonthLocal, money, todayLocal } from "@/lib/format";
import { PageHeader, useRestaurant } from "./AdminLayout";

// Paleta categórica validada (daltonismo) sobre fundo branco; legenda + tabela dão o rótulo.
const CHANNEL_COLOR: Record<Channel, string> = { salao: "#ff6608", ifood: "#1f6fd1", "99food": "#a87d00", outro: "#7c4dda" };
const CHANNELS: Channel[] = ["salao", "ifood", "99food", "outro"];

const PERIODS = [
  { key: "hoje", label: "Hoje", from: () => todayLocal() },
  { key: "7d", label: "7 dias", from: () => daysAgoLocal(6) },
  { key: "mes", label: "Este mês", from: () => firstOfMonthLocal() },
  { key: "30d", label: "30 dias", from: () => daysAgoLocal(29) },
] as const;

export default function DashboardPage() {
  const r = useRestaurant();
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["key"]>("mes");
  const [data, setData] = useState<{ days: ChannelDay[]; waiters: WaiterCommission[]; top: TopProduct[] } | null>(null);

  useEffect(() => {
    const from = PERIODS.find((p) => p.key === period)!.from();
    const to = todayLocal();
    setData(null);
    Promise.all([api.reportDailyChannels(r.id, from, to), api.reportWaiterCommission(r.id, from, to), api.reportTopProducts(r.id, from, to)])
      .then(([days, waiters, top]) => setData({ days, waiters, top }));
  }, [r.id, period]);

  const totals = useMemo(() => {
    const byCh = Object.fromEntries(CHANNELS.map((c) => [c, { orders: 0, revenue: 0 }])) as Record<Channel, { orders: number; revenue: number }>;
    data?.days.forEach((d) => { byCh[d.channel].orders += Number(d.orders); byCh[d.channel].revenue += Number(d.revenue_cents); });
    const revenue = CHANNELS.reduce((a, c) => a + byCh[c].revenue, 0);
    const orders = CHANNELS.reduce((a, c) => a + byCh[c].orders, 0);
    const commission = data?.waiters.reduce((a, w) => a + Number(w.commission_cents), 0) ?? 0;
    return { byCh, revenue, orders, ticket: orders ? Math.round(revenue / orders) : 0, commission };
  }, [data]);

  return (
    <>
      <PageHeader kicker="Desempenho" title="Painel">
        <div className="flex rounded-xl bg-muted p-1" role="tablist" aria-label="Período">
          {PERIODS.map((p) => (
            <button key={p.key} role="tab" aria-selected={period === p.key} onClick={() => setPeriod(p.key)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium ${period === p.key ? "bg-surface-2 text-foreground" : "text-muted-foreground"}`}>
              {p.label}
            </button>
          ))}
        </div>
      </PageHeader>

      {!data ? <Spinner /> : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Faturamento" value={money(totals.revenue)} />
            <Kpi label="Pedidos" value={totals.orders.toLocaleString("pt-BR")} />
            <Kpi label="Ticket médio" value={money(totals.ticket)} />
            <Kpi label="Comissão garçons" value={money(totals.commission)} />
          </div>

          <section className="panel p-5">
            <h2 className="font-display text-lg font-semibold">Faturamento por dia e canal</h2>
            <Legend totals={totals.byCh} grand={totals.revenue} />
            <StackedBars days={data.days} />
          </section>

          <div className="grid gap-6 xl:grid-cols-2">
            <section className="panel p-5">
              <h2 className="font-display text-lg font-semibold">Comissão por garçom</h2>
              <p className="text-xs text-muted-foreground">Sobre pedidos do salão atendidos por cada garçom (cancelados não entram).</p>
              <table className="mt-4 w-full text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr><th className="pb-2 font-semibold">Garçom</th><th className="pb-2 text-right font-semibold">Pedidos</th><th className="pb-2 text-right font-semibold">Vendido</th><th className="pb-2 text-right font-semibold">%</th><th className="pb-2 text-right font-semibold">Comissão</th></tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.waiters.map((w) => (
                    <tr key={w.waiter_id}>
                      <td className="py-2.5 font-medium">{w.waiter_name}</td>
                      <td className="py-2.5 text-right font-mono">{w.orders}</td>
                      <td className="py-2.5 text-right font-mono">{money(Number(w.revenue_cents))}</td>
                      <td className="py-2.5 text-right font-mono text-muted-foreground">{Number(w.commission_pct)}%</td>
                      <td className="py-2.5 text-right font-mono font-semibold text-primary-ink">{money(Number(w.commission_cents))}</td>
                    </tr>
                  ))}
                  {data.waiters.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-muted-foreground">Cadastre garçons em Equipe e mesas.</td></tr>}
                </tbody>
              </table>
            </section>

            <section className="panel p-5">
              <h2 className="font-display text-lg font-semibold">Pratos mais vendidos</h2>
              <p className="text-xs text-muted-foreground">Salão + delivery (quando o lançamento traz os itens).</p>
              <TopList items={data.top} />
            </section>
          </div>

          <section className="panel overflow-x-auto p-5">
            <h2 className="font-display text-lg font-semibold">Resumo por canal</h2>
            <table className="mt-4 w-full min-w-[420px] text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr><th className="pb-2 font-semibold">Canal</th><th className="pb-2 text-right font-semibold">Pedidos</th><th className="pb-2 text-right font-semibold">Faturamento</th><th className="pb-2 text-right font-semibold">Ticket</th><th className="pb-2 text-right font-semibold">Participação</th></tr>
              </thead>
              <tbody className="divide-y divide-border">
                {CHANNELS.filter((c) => totals.byCh[c].orders > 0).map((c) => (
                  <tr key={c}>
                    <td className="py-2.5"><span className="mr-2 inline-block h-2.5 w-2.5 rounded-sm" style={{ background: CHANNEL_COLOR[c] }} />{CHANNEL_LABEL[c]}</td>
                    <td className="py-2.5 text-right font-mono">{totals.byCh[c].orders}</td>
                    <td className="py-2.5 text-right font-mono">{money(totals.byCh[c].revenue)}</td>
                    <td className="py-2.5 text-right font-mono">{money(Math.round(totals.byCh[c].revenue / totals.byCh[c].orders))}</td>
                    <td className="py-2.5 text-right font-mono">{totals.revenue ? Math.round((totals.byCh[c].revenue / totals.revenue) * 100) : 0}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      )}
    </>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="panel p-4">
      <p className="field-label">{label}</p>
      <p className="mt-2 font-mono text-2xl font-semibold tracking-tight">{value}</p>
    </div>
  );
}

function Legend({ totals, grand }: { totals: Record<Channel, { revenue: number }>; grand: number }) {
  return (
    <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
      {CHANNELS.filter((c) => totals[c].revenue > 0).map((c) => (
        <li key={c} className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: CHANNEL_COLOR[c] }} />
          <span>{CHANNEL_LABEL[c]}</span>
          <span className="font-mono text-muted-foreground">{grand ? Math.round((totals[c].revenue / grand) * 100) : 0}%</span>
        </li>
      ))}
    </ul>
  );
}

function StackedBars({ days }: { days: ChannelDay[] }) {
  const [hover, setHover] = useState<string | null>(null);
  const grouped = useMemo(() => {
    const m = new Map<string, Partial<Record<Channel, number>>>();
    days.forEach((d) => {
      const row = m.get(d.day) ?? {};
      row[d.channel] = (row[d.channel] ?? 0) + Number(d.revenue_cents);
      m.set(d.day, row);
    });
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [days]);
  if (grouped.length === 0) return <p className="py-10 text-center text-muted-foreground">Sem vendas no período.</p>;
  const max = Math.max(...grouped.map(([, r]) => CHANNELS.reduce((a, c) => a + (r[c] ?? 0), 0)));
  const H = 220;
  const hovered = grouped.find(([d]) => d === hover);

  return (
    <div className="relative mt-4">
      <div className="flex items-end gap-[2px] border-b border-border" style={{ height: H }} onMouseLeave={() => setHover(null)}>
        {grouped.map(([day, row]) => {
          const total = CHANNELS.reduce((a, c) => a + (row[c] ?? 0), 0);
          return (
            <button key={day} className="group relative flex h-full min-w-0 flex-1 flex-col justify-end" onMouseEnter={() => setHover(day)} onFocus={() => setHover(day)}
              aria-label={`${fmtDay(day)}: ${money(total)}`}>
              <div className={`mx-auto flex w-3/5 max-w-12 flex-col-reverse gap-[2px] ${hover && hover !== day ? "opacity-40" : ""}`} style={{ height: `${(total / max) * 100}%` }}>
                {CHANNELS.filter((c) => row[c]).map((c, i, arr) => (
                  <div key={c} style={{ height: `${((row[c] ?? 0) / total) * 100}%`, background: CHANNEL_COLOR[c] }}
                    className={`w-full ${i === arr.length - 1 ? "rounded-t-[4px]" : ""}`} />
                ))}
              </div>
            </button>
          );
        })}
      </div>
      <div className="mt-1 flex justify-between font-mono text-[11px] text-muted-foreground">
        <span>{fmtDay(grouped[0][0])}</span>
        {grouped.length > 1 && <span>{fmtDay(grouped[grouped.length - 1][0])}</span>}
      </div>
      {hovered && (
        <div className="pointer-events-none absolute right-0 top-0 min-w-44 rounded-xl border border-border-strong bg-surface p-3 text-xs shadow-lg">
          <p className="font-semibold">{fmtDay(hovered[0])}</p>
          {CHANNELS.filter((c) => hovered[1][c]).map((c) => (
            <p key={c} className="mt-1 flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: CHANNEL_COLOR[c] }} />{CHANNEL_LABEL[c]}</span>
              <span className="font-mono">{money(hovered[1][c] ?? 0)}</span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

function TopList({ items }: { items: TopProduct[] }) {
  if (!items.length) return <p className="py-8 text-center text-muted-foreground">Sem vendas no período.</p>;
  const max = Number(items[0].quantity);
  return (
    <ol className="mt-4 space-y-2.5">
      {items.slice(0, 10).map((p, i) => (
        <li key={p.product_id ?? p.name} className="text-sm">
          <div className="flex justify-between gap-3">
            <span className="truncate"><span className="mr-2 font-mono text-muted-foreground">{i + 1}.</span>{p.name}</span>
            <span className="shrink-0 font-mono">{Number(p.quantity)} un · {money(Number(p.revenue_cents))}</span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary" style={{ width: `${(Number(p.quantity) / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ol>
  );
}

const fmtDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
