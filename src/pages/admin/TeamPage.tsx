import { QrCode } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Spinner } from "@/components/Spinner";
import type { DiningTable, StaffMember } from "@/data/types";
import { api } from "@/lib/api";
import { PageHeader, useRestaurant } from "./AdminLayout";

export default function TeamPage({ embedded = false }: { embedded?: boolean }) {
  const r = useRestaurant();
  const [staff, setStaff] = useState<StaffMember[] | null>(null);
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [name, setName] = useState("");
  const [label, setLabel] = useState("");

  const load = useCallback(async () => {
    const [s, t] = await Promise.all([api.listStaff(r.id), api.listTables(r.id)]);
    setStaff(s);
    setTables(t.sort((a, b) => a.label.localeCompare(b.label, "pt-BR", { numeric: true })));
  }, [r.id]);
  useEffect(() => { void load(); }, [load]);

  if (!staff) return <Spinner />;
  const waiters = staff.filter((s) => s.role === "waiter" && s.active);
  const menuUrl = (t: DiningTable) => `${location.origin}/m/${t.qr_token}`;

  return (
    <>
      {!embedded && <PageHeader kicker="Operação" title="Equipe e mesas" />}
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="panel p-5">
          <h2 className="font-display text-lg font-semibold">Garçons</h2>
          <p className="text-xs text-muted-foreground">Comissão padrão 8%. Deixe em branco para usar o padrão.</p>
          <ul className="mt-4 divide-y divide-border">
            {staff.filter((s) => s.role === "waiter").map((s) => (
              <li key={s.id} className="flex items-center gap-3 py-2.5">
                <span className={`flex-1 ${s.active ? "" : "line-through opacity-50"}`}>{s.name}</span>
                <label className="flex items-center gap-1 text-sm">
                  <input className="input w-16 py-1 text-right font-mono" inputMode="decimal" placeholder="8" defaultValue={s.commission_pct ?? ""}
                    onBlur={(e) => { const v = e.target.value.trim(); void api.saveStaff(r.id, { id: s.id, name: s.name, commission_pct: v ? Math.min(100, Math.max(0, Number(v.replace(",", ".")))) : null }).then(load); }} />%
                </label>
                <button className="btn btn-outline px-2.5 py-1 text-xs" onClick={() => api.saveStaff(r.id, { id: s.id, name: s.name, active: !s.active }).then(load)}>{s.active ? "Desativar" : "Ativar"}</button>
              </li>
            ))}
          </ul>
          <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void api.saveStaff(r.id, { name: name.trim(), role: "waiter" }).then(() => { setName(""); return load(); }); }}>
            <input className="input" placeholder="Nome do garçom" value={name} onChange={(e) => setName(e.target.value)} />
            <button className="btn btn-primary">Adicionar</button>
          </form>
        </section>

        <section className="panel p-5">
          <h2 className="font-display text-lg font-semibold">Mesas e QR Codes</h2>
          <p className="text-xs text-muted-foreground">Cada mesa tem um link próprio. O garçom responsável recebe a comissão dos pedidos dela.</p>
          <ul className="mt-4 divide-y divide-border">
            {tables.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <span className="w-20 font-semibold">{t.label}</span>
                <select className="input w-40 py-1 text-sm" value={t.waiter_id ?? ""} onChange={(e) => api.saveTable(r.id, { id: t.id, label: t.label, waiter_id: e.target.value || null }).then(load)} aria-label={`Garçom da ${t.label}`}>
                  <option value="">Sem garçom</option>
                  {waiters.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
                <a className="btn btn-ghost ml-auto px-2.5 py-1 text-xs" href={`https://api.qrserver.com/v1/create-qr-code/?size=600x600&margin=20&data=${encodeURIComponent(menuUrl(t))}`} target="_blank" rel="noreferrer">
                  <QrCode size={14} /> QR Code
                </a>
                <a className="text-xs text-muted-foreground underline" href={menuUrl(t)} target="_blank" rel="noreferrer">abrir</a>
              </li>
            ))}
          </ul>
          <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (label.trim()) void api.saveTable(r.id, { label: label.trim() }).then(() => { setLabel(""); return load(); }); }}>
            <input className="input" placeholder="Ex.: Mesa 13" value={label} onChange={(e) => setLabel(e.target.value)} />
            <button className="btn btn-primary">Adicionar</button>
          </form>
        </section>
      </div>
    </>
  );
}
