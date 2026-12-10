import { Plus, Send, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Sheet } from "@/components/Sheet";
import { ProductThumb } from "@/components/ProductMedia";
import type { AssistantReply, CartLine, ChatMessage, Product, TableMenu } from "@/data/types";
import { api } from "@/lib/api";
import { money } from "@/lib/format";

interface Turn extends ChatMessage {
  suggestions?: string[];
  split?: AssistantReply["split"];
}

const QUICK = [
  "O que você recomenda pra mim?",
  "Quero algo leve e rápido",
  "Opções vegetarianas",
  "Divide a conta por 4 pessoas",
];

export function AssistantSheet({ open, onClose, qr, menu, cart, onAdd, onOpenProduct, intro, quick = QUICK, subtitle }: {
  open: boolean; onClose: () => void; qr: string; menu: TableMenu; cart: CartLine[];
  onAdd: (p: Product) => void; onOpenProduct: (p: Product) => void;
  /** Usado pelo app do garçom: saudação, atalhos e mesa em contexto próprios. */
  intro?: string; quick?: string[]; subtitle?: string;
}) {
  const [turns, setTurns] = useState<Turn[]>([
    { role: "assistant", content: intro ?? `Oi! Sou o assistente da ${menu.restaurant.name}. Me conta do que você gosta (ou não gosta) que eu sugiro pratos, explico o que vai em cada um, quanto tempo leva e divido a conta da mesa.` },
  ]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const byId = new Map(menu.products.map((p) => [p.id, p]));

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [turns, busy]);

  async function ask(q: string) {
    const question = q.trim();
    if (!question || busy) return;
    const next: Turn[] = [...turns, { role: "user", content: question }];
    setTurns(next);
    setText("");
    setBusy(true);
    try {
      // só o texto vai para o servidor; o primeiro turno é a saudação local
      const history = next.slice(1).slice(-12).map(({ role, content }) => ({ role, content }));
      const r = await api.askAssistant(qr, history, cart);
      setTurns((t) => [...t, { role: "assistant", content: r.reply, suggestions: r.suggested_product_ids, split: r.split }]);
    } catch {
      setTurns((t) => [...t, { role: "assistant", content: "Tive um problema para responder agora. Pode tentar de novo ou chamar o garçom." }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={<span className="flex items-center gap-2"><Sparkles size={18} className="text-primary-ink" /> Assistente{subtitle && <span className="text-sm font-normal text-muted-foreground">· {subtitle}</span>}</span>}
      footer={
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void ask(text); }}>
          <input className="input" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="Pergunte sobre os pratos…" aria-label="Mensagem" />
          <button className="btn btn-primary px-4" disabled={busy || !text.trim()} aria-label="Enviar"><Send size={18} /></button>
        </form>
      }
    >
      <div className="space-y-3" aria-live="polite">
        {turns.map((t, i) => (
          <div key={i} className={t.role === "user" ? "flex justify-end" : ""}>
            <div className={`max-w-[88%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${t.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
              <p className="whitespace-pre-line">{t.content}</p>
            </div>
            {t.suggestions && t.suggestions.length > 0 && (
              <div className="mt-2 space-y-2">
                {t.suggestions.map((id) => byId.get(id)).filter(Boolean).map((p) => (
                  <div key={p!.id} className="panel flex items-center gap-3 p-2">
                    <button onClick={() => onOpenProduct(p!)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                      <ProductThumb url={p!.image_url} name={p!.name} className="h-12 w-12 rounded-lg" />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">{p!.name}</span>
                        <span className="font-mono text-xs text-primary-ink">{money(p!.price_cents)}{p!.prep_time_min ? ` · ${p!.prep_time_min} min` : ""}</span>
                      </span>
                    </button>
                    <button className="btn btn-ghost px-3 py-2 text-xs" onClick={() => onAdd(p!)} disabled={!p!.available}><Plus size={14} /> Pedir</button>
                  </div>
                ))}
              </div>
            )}
            {t.split && (
              <div className="panel mt-2 p-3 text-sm">
                {t.split.people.map((p) => (
                  <div key={p.name} className="flex justify-between py-0.5">
                    <span>{p.name}</span><span className="font-mono">{money(p.total_cents)}</span>
                  </div>
                ))}
                <div className="mt-1 flex justify-between border-t border-border pt-1 font-semibold">
                  <span>Total</span><span className="font-mono">{money(t.split.total_cents)}</span>
                </div>
              </div>
            )}
          </div>
        ))}
        {busy && <div className="w-16 rounded-2xl bg-muted px-4 py-3"><span className="block h-2 w-8 animate-pulse rounded bg-subtle" /></div>}
        {turns.length === 1 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {quick.map((q) => <button key={q} className="rounded-full border border-border-strong px-3 py-1.5 text-xs" onClick={() => void ask(q)}>{q}</button>)}
          </div>
        )}
        <div ref={endRef} />
      </div>
    </Sheet>
  );
}
