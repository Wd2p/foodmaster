import { Bot, Check, Printer, ShoppingBag } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { Spinner } from "@/components/Spinner";
import { friendlyError } from "@/data/api";
import type { ConnectorStatus, RestaurantSettings } from "@/data/types";
import { api } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { useRestaurant } from "../AdminLayout";

function MetaMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
      <path fill="currentColor" d="M6.9 6C4.3 6 2.5 9.3 2.5 12.6c0 2.2.9 3.9 2.7 3.9 1.6 0 2.8-1.3 4.6-4.3l.9-1.5c.3.5.6 1 .9 1.6l.7 1.2c1.5 2.5 2.7 3 4 3 2.1 0 3.3-1.8 3.3-4.3C19.6 8.6 17.7 6 15.4 6c-1.4 0-2.6.9-3.6 2.3C10.7 6.8 9 6 6.9 6Zm.1 2c1.2 0 2.2.7 3.4 2.2l-.7 1.2c-1.6 2.6-2.4 3.2-3.3 3.2-.8 0-1.4-.7-1.4-2.1 0-2.3 1-4.5 2-4.5Zm8.3 0c1.3 0 2.3 2 2.3 4.5 0 1.2-.4 2-1.2 2-.7 0-1.3-.5-2.4-2.4l-1.3-2.2c.9-1.3 1.7-1.9 2.6-1.9Z" />
    </svg>
  );
}

function Card({ icon, title, status, children }: { icon: ReactNode; title: string; status: { on: boolean; text: string }; children: ReactNode }) {
  return (
    <section className="panel flex flex-col p-6">
      <header className="mb-4 flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-muted">{icon}</span>
        <h2 className="flex-1 font-display text-lg font-semibold">{title}</h2>
        <span className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${status.on ? "bg-foreground text-background" : "bg-muted text-muted-foreground"}`}>
          {status.on && <Check size={12} />}{status.text}
        </span>
      </header>
      <div className="flex-1 space-y-3 text-sm">{children}</div>
    </section>
  );
}

export function ConnectorsTab() {
  const r = useRestaurant();
  const [, setParams] = useSearchParams();
  const [st, setSt] = useState<ConnectorStatus | null>(null);
  const [s, setS] = useState<RestaurantSettings | null>(null);
  const [pixel, setPixel] = useState("");
  const [token, setToken] = useState("");
  const [test, setTest] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([api.connectorStatus(r.id), api.getSettings(r.id)]);
    setSt(a); setS(b); setPixel(b.meta_pixel_id ?? "");
  }, [r.id]);
  useEffect(() => { void load(); }, [load]);
  if (!st || !s) return <Spinner />;

  async function saveMeta() {
    if (pixel && !/^\d{5,20}$/.test(pixel)) return setMsg("O ID do Pixel tem só números.");
    setBusy(true);
    try {
      await api.saveSettings(r.id, { meta_pixel_id: pixel || null });
      if (token.trim()) await api.setMetaCapiToken(r.id, token.trim(), test.trim() || undefined);
      setToken(""); setTest("");
      await load();
      setMsg("Meta conectada.");
    } catch (e) { setMsg(friendlyError(e)); }
    setBusy(false);
  }
  async function disconnect() {
    if (!confirm("Desconectar a Meta? O cardápio para de enviar eventos para as campanhas.")) return;
    try { await api.disconnectMeta(r.id); await load(); setMsg("Meta desconectada."); } catch (e) { setMsg(friendlyError(e)); }
  }

  const metaOn = st.meta_pixel && st.meta_capi;
  const agentOn = !!st.print_agent_seen_at && Date.now() - new Date(st.print_agent_seen_at).getTime() < 120000;

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Card icon={<MetaMark />} title="Meta (Facebook e Instagram Ads)"
        status={{ on: metaOn, text: metaOn ? "Conectado" : st.meta_pixel ? "Só Pixel" : "Desconectado" }}>
        <p className="text-muted-foreground">Envia para as campanhas os eventos do cardápio: visualizou prato, adicionou ao pedido, iniciou e concluiu o pedido. Com o token, a compra também vai pelo servidor (API de Conversões), sem depender do navegador do cliente.</p>
        <label className="block"><span className="field-label">ID do Pixel / conjunto de dados</span>
          <input className="input mt-1 font-mono" value={pixel} onChange={(e) => setPixel(e.target.value.replace(/\D/g, ""))} placeholder="Ex.: 123456789012345" /></label>
        <label className="block"><span className="field-label">Token da API de Conversões {st.meta_capi && <span className="normal-case tracking-normal text-muted-foreground">· salvo, preencha só para trocar</span>}</span>
          <input className="input mt-1 font-mono" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} placeholder={st.meta_capi ? "••••••••••••" : "Gerado no Gerenciador de Eventos"} /></label>
        <label className="block"><span className="field-label">Código de teste (opcional)</span>
          <input className="input mt-1 font-mono" value={test} onChange={(e) => setTest(e.target.value)} placeholder="TEST12345" /></label>
        <p className="text-xs text-muted-foreground">
          {st.meta_last_event_at ? `Última venda enviada ${timeAgo(st.meta_last_event_at)}.` : "Nenhuma venda enviada ainda."} O token fica guardado no servidor e não aparece de novo.
          Links dos anúncios: use o link do cardápio com UTMs (utm_source, utm_campaign…); elas ficam gravadas em cada pedido.
        </p>
        <div className="flex gap-2 pt-1">
          <button className="btn btn-primary" onClick={saveMeta} disabled={busy}>{metaOn ? "Salvar alterações" : "Conectar"}</button>
          {(st.meta_pixel || st.meta_capi) && <button className="btn btn-ghost" onClick={disconnect}>Desconectar</button>}
        </div>
        {msg && <p className="text-sm" role="status">{msg}</p>}
      </Card>

      <div className="grid gap-6">
        <Card icon={<Printer size={20} />} title="Agente de impressão" status={{ on: agentOn, text: agentOn ? "Online" : st.print_agents ? "Offline" : "Não instalado" }}>
          <p className="text-muted-foreground">Programa que roda num computador do restaurante e imprime as comandas na cozinha, no bar e no caixa.</p>
          {st.print_agent_seen_at && <p className="text-xs text-muted-foreground">Último sinal {timeAgo(st.print_agent_seen_at)}.</p>}
          <button className="btn btn-outline" onClick={() => setParams({ aba: "impressoras" })}>Configurar impressoras</button>
        </Card>
        <Card icon={<Bot size={20} />} title="Assistente com IA (Claude)" status={{ on: s.ai_enabled, text: s.ai_enabled ? "Ativo" : "Desligado" }}>
          <p className="text-muted-foreground">Recomenda pratos, explica ingredientes e tempo de preparo e divide a conta. A chave da IA é da agência e fica no servidor.</p>
          <button className="btn btn-outline" onClick={async () => { await api.saveSettings(r.id, { ai_enabled: !s.ai_enabled }); await load(); }}>{s.ai_enabled ? "Desligar" : "Ligar"} assistente</button>
        </Card>
        <Card icon={<ShoppingBag size={20} />} title="iFood e 99Food" status={{ on: false, text: "Importação manual" }}>
          <p className="text-muted-foreground">Hoje as vendas entram por lançamento ou planilha (menu iFood e 99Food). A integração automática depende da homologação como parceiro de cada plataforma (próxima fase).</p>
        </Card>
      </div>
    </div>
  );
}
