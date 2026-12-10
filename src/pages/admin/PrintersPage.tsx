import { useCallback, useEffect, useState } from "react";
import { Spinner } from "@/components/Spinner";
import { friendlyError } from "@/data/api";
import type { Printer } from "@/data/types";
import { api } from "@/lib/api";
import { PageHeader, useRestaurant } from "./AdminLayout";

const SECTOR = { cozinha: "Cozinha", bar: "Bar", caixa: "Caixa" } as const;

export default function PrintersPage({ embedded = false }: { embedded?: boolean }) {
  const r = useRestaurant();
  const [list, setList] = useState<Printer[] | null>(null);
  const [f, setF] = useState({ name: "", sector: "cozinha" as Printer["sector"], host: "", port: "9100", paper: "80" });
  const [token, setToken] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(() => api.listPrinters(r.id).then(setList), [r.id]);
  useEffect(() => { void load(); }, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!f.name.trim() || !/^[\w.-]+$/.test(f.host.trim())) return setErr("Informe nome e IP da impressora (ex.: 192.168.0.50).");
    setErr(null);
    try {
      await api.savePrinter(r.id, { name: f.name.trim(), sector: f.sector, connection: "network", host: f.host.trim(), port: parseInt(f.port) || 9100, paper_width_mm: f.paper === "58" ? 58 : 80 });
      setF({ ...f, name: "", host: "" });
      await load();
    } catch (x) { setErr(friendlyError(x)); }
  }

  return (
    <>
      {!embedded && (<PageHeader kicker="Configuração" title="Impressoras" />)}
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="panel p-5">
          <h2 className="font-display text-lg font-semibold">Impressoras por setor</h2>
          <p className="text-xs text-muted-foreground">Cada pedido sai dividido: pratos na cozinha, bebidas no bar. Impressoras térmicas de rede (ESC/POS, porta 9100).</p>
          {!list ? <Spinner /> : (
            <ul className="mt-4 divide-y divide-border text-sm">
              {list.map((p) => (
                <li key={p.id} className="flex items-center gap-3 py-2.5">
                  <span className="flex-1 font-semibold">{p.name}</span>
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{SECTOR[p.sector]}</span>
                  <span className="font-mono text-xs text-muted-foreground">{p.host}:{p.port} · {p.paper_width_mm}mm</span>
                  <button className="btn btn-outline px-2.5 py-1 text-xs" onClick={() => api.savePrinter(r.id, { ...p, active: !p.active }).then(load)}>{p.active ? "Ativa" : "Inativa"}</button>
                </li>
              ))}
            </ul>
          )}
          <form onSubmit={add} className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
            <input className="input sm:col-span-2" placeholder="Nome (ex.: Cozinha)" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            <select className="input" value={f.sector} onChange={(e) => setF({ ...f, sector: e.target.value as Printer["sector"] })}>
              <option value="cozinha">Cozinha</option><option value="bar">Bar</option><option value="caixa">Caixa</option>
            </select>
            <input className="input font-mono" placeholder="IP" value={f.host} onChange={(e) => setF({ ...f, host: e.target.value })} />
            <select className="input" value={f.paper} onChange={(e) => setF({ ...f, paper: e.target.value })}><option value="80">80 mm</option><option value="58">58 mm</option></select>
            <button className="btn btn-primary col-span-2 sm:col-span-5">Adicionar impressora</button>
            {err && <p className="col-span-2 text-sm text-destructive sm:col-span-5" role="alert">{err}</p>}
          </form>
        </section>

        <section className="panel p-5">
          <h2 className="font-display text-lg font-semibold">Agente de impressão</h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
            <li>Instale o agente Food Master num computador do restaurante que fique ligado (mesma rede das impressoras).</li>
            <li>Gere a chave abaixo e cole no agente. Ela aparece uma única vez.</li>
            <li>Pronto: todo pedido feito pelo celular sai impresso no setor certo, automaticamente.</li>
          </ol>
          <button className="btn btn-primary mt-4" onClick={async () => { try { setToken(await api.createPrintAgent(r.id, "Computador do caixa")); } catch (x) { setErr(friendlyError(x)); } }}>Gerar chave do agente</button>
          {token && (
            <div className="mt-4 rounded-xl border border-warning/40 bg-warning/10 p-3">
              <p className="text-xs text-warning">Copie agora. Por segurança ela não será mostrada de novo.</p>
              <code className="mt-1 block break-all font-mono text-sm">{token}</code>
            </div>
          )}
          <p className="mt-4 text-xs text-muted-foreground">Sem agente instalado, use o botão de impressora em cada pedido (imprime pelo navegador).</p>
        </section>
      </div>
    </>
  );
}
