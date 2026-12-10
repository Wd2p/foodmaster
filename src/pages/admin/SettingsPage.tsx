import { useEffect, useState } from "react";
import { Spinner } from "@/components/Spinner";
import { friendlyError } from "@/data/api";
import type { RestaurantSettings } from "@/data/types";
import { api } from "@/lib/api";
import { PageHeader, useRestaurant } from "./AdminLayout";

export default function SettingsPage() {
  const r = useRestaurant();
  const [s, setS] = useState<RestaurantSettings | null>(null);
  const [capi, setCapi] = useState({ token: "", test: "" });
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { api.getSettings(r.id).then(setS); }, [r.id]);
  if (!s) return <Spinner />;
  const set = <K extends keyof RestaurantSettings>(k: K, v: RestaurantSettings[K]) => setS({ ...s, [k]: v });

  async function save() {
    if (s!.meta_pixel_id && !/^\d{5,20}$/.test(s!.meta_pixel_id)) return setMsg("O ID do Pixel tem só números.");
    setBusy(true);
    setMsg(null);
    try {
      await api.saveSettings(r.id, {
        name: s!.name.trim(), logo_url: s!.logo_url, cover_url: s!.cover_url, meta_pixel_id: s!.meta_pixel_id?.trim() || null,
        service_fee_pct: Math.min(30, Math.max(0, s!.service_fee_pct)), default_commission_pct: Math.min(100, Math.max(0, s!.default_commission_pct)), ai_enabled: s!.ai_enabled,
      });
      if (capi.token.trim()) { await api.setMetaCapiToken(r.id, capi.token.trim(), capi.test.trim() || undefined); setCapi({ token: "", test: "" }); }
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
      <PageHeader kicker="Restaurante" title="Configurações">
        <button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? "Salvando…" : "Salvar"}</button>
      </PageHeader>
      {msg && <p className="mb-4 text-sm text-muted-foreground" role="status">{msg}</p>}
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
          <h2 className="font-display text-lg font-semibold">Tráfego pago (Meta)</h2>
          <p className="text-sm text-muted-foreground">Com o Pixel, o cardápio envia ViewContent, AddToCart, InitiateCheckout e Purchase. Com o token da API de Conversões, a venda também é enviada pelo servidor, sem depender do navegador do cliente.</p>
          <label className="block"><span className="field-label">ID do Pixel</span><input className="input mt-1 font-mono" value={s.meta_pixel_id ?? ""} onChange={(e) => set("meta_pixel_id", e.target.value.replace(/\D/g, ""))} placeholder="Ex.: 123456789012345" /></label>
          <label className="block"><span className="field-label">Token da API de Conversões</span><input className="input mt-1 font-mono" type="password" autoComplete="off" value={capi.token} onChange={(e) => setCapi({ ...capi, token: e.target.value })} placeholder="Fica guardado no servidor e não aparece de novo" /></label>
          <label className="block"><span className="field-label">Código de evento de teste (opcional)</span><input className="input mt-1 font-mono" value={capi.test} onChange={(e) => setCapi({ ...capi, test: e.target.value })} placeholder="TEST12345" /></label>
          <p className="text-xs text-muted-foreground">Links de anúncio: use o link da mesa ou do cardápio com UTMs (utm_source, utm_campaign…). Elas ficam gravadas em cada pedido por 7 dias.</p>
        </section>
      </div>
    </>
  );
}
