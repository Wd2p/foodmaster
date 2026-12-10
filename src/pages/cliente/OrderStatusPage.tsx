import { Check, ChefHat, Clock, HandPlatter, Bell, ArrowLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Spinner } from "@/components/Spinner";
import type { OrderStatus, OrderStatusView } from "@/data/types";
import { api } from "@/lib/api";
import { money, STATUS_LABEL } from "@/lib/format";
import { FullMessage } from "./MenuPage";

const STEPS: { key: OrderStatus; label: string; hint: string; icon: typeof Check }[] = [
  { key: "recebido", label: "Pedido recebido", hint: "A cozinha já recebeu seu pedido.", icon: Bell },
  { key: "em_preparo", label: "Em preparo", hint: "Seu pedido está sendo preparado.", icon: ChefHat },
  { key: "pronto", label: "Pronto", hint: "Saindo da cozinha para a sua mesa.", icon: HandPlatter },
  { key: "entregue", label: "Entregue", hint: "Bom apetite!", icon: Check },
];

export default function OrderStatusPage() {
  const { token = "" } = useParams();
  const [order, setOrder] = useState<OrderStatusView | null | undefined>(undefined);
  const lastQr = sessionStorage.getItem("fm_last_qr");

  useEffect(() => {
    const load = () => api.getOrderStatus(token).then(setOrder).catch(() => setOrder(null));
    void load();
    return api.subscribeOrder(token, load);
  }, [token]);

  // vibra quando o pedido fica pronto (se o aparelho permitir)
  useEffect(() => {
    if (order?.status === "pronto") navigator.vibrate?.([200, 100, 200]);
  }, [order?.status]);

  if (order === undefined) return <Spinner label="Buscando seu pedido" />;
  if (order === null) return <FullMessage title="Pedido não encontrado" text="Confira o link ou fale com o garçom." />;

  const idx = STEPS.findIndex((s) => s.key === order.status);
  const eta = order.max_prep_time_min ? new Date(new Date(order.created_at).getTime() + order.max_prep_time_min * 60000) : null;

  return (
    <div className="mx-auto min-h-dvh max-w-lg px-5 pb-16 pt-6">
      {lastQr && (
        <Link to={`/m/${lastQr}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground"><ArrowLeft size={16} /> Voltar ao cardápio</Link>
      )}
      <p className="kicker mt-6">{order.restaurant}{order.table ? ` · ${order.table}` : ""}</p>
      <h1 className="font-display text-3xl font-black uppercase">Pedido #{order.short_code}</h1>

      {order.status === "cancelado" ? (
        <div className="panel mt-6 border-destructive/40 p-5 text-destructive">Este pedido foi cancelado. Fale com o garçom.</div>
      ) : (
        <>
          {eta && order.status !== "entregue" && (
            <p className="mt-2 flex items-center gap-2 text-muted-foreground">
              <Clock size={16} /> Previsão: por volta das {eta.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
            </p>
          )}
          <ol className="panel mt-6 space-y-0 p-5" aria-label="Andamento do pedido">
            {STEPS.map((s, i) => {
              const done = i <= idx;
              const current = i === idx;
              const Icon = s.icon;
              return (
                <li key={s.key} className="relative flex gap-4 pb-6 last:pb-0">
                  {i < STEPS.length - 1 && <span className={`absolute left-5 top-10 h-[calc(100%-2.5rem)] w-0.5 ${i < idx ? "bg-primary" : "bg-border"}`} />}
                  <span className={`relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${done ? "bg-brand text-primary-foreground" : "bg-muted text-subtle"} ${current ? "shadow-brand" : ""}`}>
                    <Icon size={18} />
                  </span>
                  <div className="pt-1.5">
                    <p className={`font-semibold ${done ? "" : "text-subtle"}`}>{s.label}</p>
                    {current && <p className="text-sm text-muted-foreground">{s.hint}</p>}
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}

      <section className="mt-6">
        <p className="field-label">Itens</p>
        <ul className="mt-2 divide-y divide-border text-sm">
          {order.items.map((i, k) => (
            <li key={k} className="flex justify-between gap-3 py-2">
              <span>{i.quantity}× {i.name}{i.notes ? <span className="block text-xs text-muted-foreground">Obs.: {i.notes}</span> : null}</span>
              <span className="font-mono">{money(i.unit_price_cents * i.quantity)}</span>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex justify-between border-t border-border pt-2 font-semibold">
          <span>Total do pedido</span><span className="font-mono">{money(order.subtotal_cents)}</span>
        </div>
        <p className="mt-4 text-center text-xs text-muted-foreground" aria-live="polite">Status atual: {STATUS_LABEL[order.status]} · atualiza sozinho</p>
      </section>
    </div>
  );
}
