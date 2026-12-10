import { Bike, Plug, Printer, Store, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { LiveMap } from "@/components/LiveMap";
import { Spinner } from "@/components/Spinner";
import { friendlyError } from "@/data/api";
import type { Courier, RestaurantSettings } from "@/data/types";
import { api } from "@/lib/api";
import { PageHeader, useRestaurant } from "./AdminLayout";
import { ConnectorsTab } from "./settings/ConnectorsTab";
import { MembersSection } from "./settings/MembersSection";
import { CouriersManager } from "./DeliveriesPage";
import PrintersPage from "./PrintersPage";
import TeamPage from "./TeamPage";

const TABS = [
  { id: "restaurante", label: "Restaurante", icon: Store },
  { id: "equipe", label: "Equipe", icon: Users },
  { id: "entregadores", label: "Entregadores", icon: Bike },
  { id: "impressoras", label: "Impressoras", icon: Printer },
  { id: "conectores", label: "Conectores", icon: Plug },
] as const;
type Tab = (typeof TABS)[number]["id"];

export default function SettingsPage() {
  const [params, setParams] = useSearchParams();
  const tab = (TABS.find((t) => t.id === params.get("aba"))?.id ?? "restaurante") as Tab;
  return (
    <>
      <PageHeader kicker="Restaurante" title="Configurações" />
      <nav className="-mx-1 mb-6 flex gap-1 overflow-x-auto border-b border-border px-1" aria-label="Seções">
        {TABS.map((t) => {
          const Icon = t.icon;
          const on = t.id === tab;
          return (
            <button key={t.id} onClick={() => setParams({ aba: t.id }, { replace: true })} aria-current={on ? "page" : undefined}
              className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 pb-3 pt-1 text-sm font-medium ${on ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
              <Icon size={16} />{t.label}
            </button>
          );
        })}
      </nav>
      {tab === "restaurante" && <RestaurantTab />}
      {tab === "equipe" && <div className="space-y-6"><MembersSection /><TeamPage embedded /></div>}
      {tab === "entregadores" && <CouriersTab />}
      {tab === "impressoras" && <PrintersPage embedded />}
      {tab === "conectores" && <ConnectorsTab />}
    </>
  );
}

function CouriersTab() {
  const r = useRestaurant();
  const [list, setList] = useState<Courier[] | null>(null);
  const load = () => api.deliveriesOverview(r.id).then((d) => setList(d.couriers));
  useEffect(() => { void load(); }, [r.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!list) return <Spinner />;
  return <section className="panel max-w-2xl p-6"><h2 className="mb-1 font-display text-lg font-semibold">Entregadores</h2><CouriersManager rid={r.id} couriers={list} onChanged={load} /></section>;
}

function RestaurantTab() {
  const r = useRestaurant();
  const [s, setS] = useState<RestaurantSettings | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { api.getSettings(r.id).then(setS); }, [r.id]);
  if (!s) return <Spinner />;
  const set = <K extends keyof RestaurantSettings>(k: K, v: RestaurantSettings[K]) => setS({ ...s, [k]: v });

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      await api.saveSettings(r.id, {
        name: s!.name.trim(), logo_url: s!.logo_url, cover_url: s!.cover_url, address: s!.address?.trim() || null, lat: s!.lat ?? null, lng: s!.lng ?? null,
        service_fee_pct: Math.min(30, Math.max(0, s!.service_fee_pct)), default_commission_pct: Math.min(100, Math.max(0, s!.default_commission_pct)), ai_enabled: s!.ai_enabled,
      });
      setMsg("Configurações salvas.");
    } catch (e) {
      setMsg(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  async function uploadLogo(file: File) {
    if (!file.type.startsWith("image/") || file.size > 5 * 1024 * 1024) return setMsg("Envie uma imagem de até 5 MB.");
    set("logo_url", await api.uploadMedia(r.id, file));
  }

  return (
    <>
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="panel space-y-4 p-6">
          <h2 className="font-display text-lg font-semibold">Dados do restaurante</h2>
          <label className="block"><span className="field-label">Nome exibido no cardápio</span><input className="input mt-1" value={s.name} onChange={(e) => set("name", e.target.value)} /></label>
          <div className="flex items-center gap-4">
            {s.logo_url ? <img src={s.logo_url} alt="" className="h-16 w-16 rounded-2xl object-cover" /> : <div className="h-16 w-16 rounded-2xl bg-muted" />}
            <label className="btn btn-ghost cursor-pointer">Trocar logo<input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && uploadLogo(e.target.files[0])} /></label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label><span className="field-label">Taxa de serviço (%)</span><input className="input mt-1 font-mono" inputMode="decimal" value={s.service_fee_pct} onChange={(e) => set("service_fee_pct", Number(e.target.value.replace(",", ".")) || 0)} /></label>
            <label><span className="field-label">Comissão padrão garçom (%)</span><input className="input mt-1 font-mono" inputMode="decimal" value={s.default_commission_pct} onChange={(e) => set("default_commission_pct", Number(e.target.value.replace(",", ".")) || 0)} /></label>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.ai_enabled} onChange={(e) => set("ai_enabled", e.target.checked)} /> Assistente com IA ativo no cardápio</label>
        </section>

        <section className="panel space-y-4 p-6">
          <h2 className="font-display text-lg font-semibold">Endereço e ponto de saída das entregas</h2>
          <label className="block"><span className="field-label">Endereço</span><input className="input mt-1" value={s.address ?? ""} onChange={(e) => set("address", e.target.value)} placeholder="Rua, número, bairro, cidade" /></label>
          <div>
            <span className="field-label">Toque no mapa para marcar o restaurante</span>
            <LiveMap className="mt-1 h-56" center={s.lat != null && s.lng != null ? [s.lat, s.lng] : null} fitKey="settings"
              markers={s.lat != null && s.lng != null ? [{ id: "home", pos: [s.lat, s.lng], kind: "restaurant" }] : []}
              onMapClick={(p) => setS({ ...s, lat: p[0], lng: p[1] })} />
          </div>
        </section>
      </div>
      <div className="mt-6 flex items-center gap-3">
        <button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? "Salvando…" : "Salvar alterações"}</button>
        {msg && <p className="text-sm text-muted-foreground" role="status">{msg}</p>}
      </div>
    </>
  );
}
