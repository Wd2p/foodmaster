import { Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Spinner } from "@/components/Spinner";
import { friendlyError } from "@/data/api";
import type { ExternalSale } from "@/data/types";
import { api } from "@/lib/api";
import { CHANNEL_LABEL, daysAgoLocal, money, toCents, todayLocal } from "@/lib/format";
import { PageHeader, useRestaurant } from "./AdminLayout";

// Fase 1: lançamento diário (ou por pedido) das vendas de iFood e 99Food.
// Fase 2: integração automática via API (iFood Merchant API / Open Delivery).
export default function DeliveryPage() {
  const r = useRestaurant();
  const [rows, setRows] = useState<ExternalSale[] | null>(null);
  const [f, setF] = useState({ channel: "ifood" as ExternalSale["channel"], day: todayLocal(), orders: "", gross: "", fees: "" });
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(() => api.listExternalSales(r.id, daysAgoLocal(45), todayLocal()).then(setRows), [r.id]);
  useEffect(() => { void load(); }, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const orders = parseInt(f.orders);
    const gross = toCents(f.gross);
    if (!orders || orders < 1 || gross <= 0) return setErr("Informe a quantidade de pedidos e o valor bruto.");
    setErr(null);
    try {
      await api.saveExternalSale(r.id, {
        channel: f.channel, external_id: `${f.channel}-${f.day}-manual-${Date.now()}`, ordered_at: `${f.day}T20:00:00-03:00`,
        gross_cents: gross, fees_cents: toCents(f.fees), orders_count: orders, source: "manual",
      });
      setF((x) => ({ ...x, orders: "", gross: "", fees: "" }));
      await load();
    } catch (x) {
      setErr(friendlyError(x));
    }
  }

  return (
    <>
      <PageHeader kicker="Canais de delivery" title="iFood e 99Food" />
      <form onSubmit={add} className="panel grid gap-3 p-5 sm:grid-cols-6 sm:items-end">
        <label className="sm:col-span-1"><span className="field-label">Canal</span>
          <select className="input mt-1" value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value as ExternalSale["channel"] })}>
            <option value="ifood">iFood</option><option value="99food">99Food</option><option value="outro">Outro</option>
          </select>
        </label>
        <label><span className="field-label">Dia</span><input type="date" className="input mt-1" value={f.day} max={todayLocal()} onChange={(e) => setF({ ...f, day: e.target.value })} /></label>
        <label><span className="field-label">Pedidos</span><input className="input mt-1 font-mono" inputMode="numeric" value={f.orders} onChange={(e) => setF({ ...f, orders: e.target.value.replace(/\D/g, "") })} /></label>
        <label><span className="field-label">Valor bruto (R$)</span><input className="input mt-1 font-mono" inputMode="decimal" value={f.gross} onChange={(e) => setF({ ...f, gross: e.target.value })} /></label>
        <label><span className="field-label">Taxas da plataforma</span><input className="input mt-1 font-mono" inputMode="decimal" value={f.fees} onChange={(e) => setF({ ...f, fees: e.target.value })} /></label>
        <button className="btn btn-primary">Lançar</button>
        {err && <p className="text-sm text-destructive sm:col-span-6" role="alert">{err}</p>}
      </form>
      <p className="mt-3 text-xs text-muted-foreground">Importação do relatório (CSV) e integração automática com as plataformas entram na próxima fase.</p>

      {!rows ? <Spinner /> : (
        <div className="panel mt-6 overflow-x-auto p-5">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr><th className="pb-2">Dia</th><th className="pb-2">Canal</th><th className="pb-2 text-right">Pedidos</th><th className="pb-2 text-right">Bruto</th><th className="pb-2 text-right">Taxas</th><th className="pb-2 text-right">Líquido</th><th /></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((s) => (
                <tr key={s.id}>
                  <td className="py-2">{new Date(s.ordered_at).toLocaleDateString("pt-BR")}</td>
                  <td className="py-2">{CHANNEL_LABEL[s.channel]}</td>
                  <td className="py-2 text-right font-mono">{s.orders_count}</td>
                  <td className="py-2 text-right font-mono">{money(s.gross_cents)}</td>
                  <td className="py-2 text-right font-mono text-muted-foreground">{money(s.fees_cents)}</td>
                  <td className="py-2 text-right font-mono">{money(s.gross_cents - s.fees_cents)}</td>
                  <td className="py-2 text-right"><button aria-label="Excluir" className="p-1 text-muted-foreground" onClick={async () => { if (confirm("Excluir lançamento?")) { await api.deleteExternalSale(s.id); await load(); } }}><Trash2 size={14} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
