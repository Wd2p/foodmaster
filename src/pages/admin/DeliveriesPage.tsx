import { Bike, Copy, MapPin, MessageCircle, Navigation, Plus, Smartphone, UserPlus } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { LiveMap, type MapLine, type MapMarker } from "@/components/LiveMap";
import { Sheet } from "@/components/Sheet";
import { Spinner } from "@/components/Spinner";
import { friendlyError } from "@/data/api";
import type { Channel, Courier, DeliveriesOverview, Delivery, DeliveryInput, LatLng, Vehicle } from "@/data/types";
import { api } from "@/lib/api";
import {
  COURIER_STATE_LABEL, DELIVERY_STATUS_LABEL, VEHICLE_LABEL, courierColor, courierState, etaMinutes, fmtDistance,
  initials, meters, trackingUrl, type CourierState,
} from "@/lib/delivery";
import { CHANNEL_LABEL, centsToInput, money, timeAgo, toCents } from "@/lib/format";
import { PageHeader, useRestaurant } from "./AdminLayout";

const ACTIVE = ["aguardando", "atribuida", "a_caminho"] as const;

export default function DeliveriesPage() {
  const r = useRestaurant();
  const [data, setData] = useState<DeliveriesOverview | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [form, setForm] = useState<DeliveryInput | null>(null);
  const [team, setTeam] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(() => api.deliveriesOverview(r.id).then(setData).catch((e) => setMsg(friendlyError(e))), [r.id]);
  useEffect(() => {
    void load();
    return api.subscribeDeliveries(r.id, () => void load());
  }, [r.id, load]);

  const view = useMemo(() => {
    if (!data) return null;
    const all = data.couriers;
    const home: LatLng | null = data.restaurant.lat != null && data.restaurant.lng != null ? [data.restaurant.lat, data.restaurant.lng] : null;
    const active = data.deliveries.filter((d) => (ACTIVE as readonly string[]).includes(d.status));
    const done = data.deliveries.filter((d) => !(ACTIVE as readonly string[]).includes(d.status));
    const markers: MapMarker[] = [];
    const lines: MapLine[] = [];
    if (home) markers.push({ id: "home", pos: home, kind: "restaurant", title: data.restaurant.name });
    for (const d of active) {
      if (d.dest_lat == null || d.dest_lng == null) continue;
      if (focus && d.courier_id !== focus) continue;
      markers.push({ id: "d" + d.id, pos: [d.dest_lat, d.dest_lng], kind: "dest", label: d.short_code.replace(/^E0*/, ""),
        color: courierColor(all, d.courier_id), title: `${d.short_code} · ${d.customer_name}` });
    }
    for (const c of all) {
      if (c.lat == null || c.lng == null) continue;
      if (focus && c.id !== focus) continue;
      const st = courierState(c, data.deliveries);
      const color = courierColor(all, c.id);
      markers.push({ id: "c" + c.id, pos: [c.lat, c.lng], kind: "courier", color, label: initials(c.name), dim: st === "sem_sinal",
        heading: st === "em_rota" ? c.heading : null, title: `${c.name} · ${COURIER_STATE_LABEL[st]}` });
      if (c.trail.length > 1) lines.push({ id: "t" + c.id, points: c.trail, color });
      const going = active.find((d) => d.courier_id === c.id && d.status === "a_caminho" && d.dest_lat != null);
      if (going) lines.push({ id: "n" + c.id, points: [[c.lat, c.lng], [going.dest_lat!, going.dest_lng!]], color, dashed: true });
    }
    const onShift = all.filter((c) => c.on_shift).length;
    return { all, home, active, done, markers, lines, onShift };
  }, [data, focus]);

  if (!data || !view) return <Spinner />;
  const { all, home, active, done } = view;
  const waiting = active.filter((d) => d.status === "aguardando");
  const deliveredToday = done.filter((d) => d.status === "entregue");
  const avgMin = deliveredToday.length
    ? Math.round(deliveredToday.reduce((a, d) => a + (new Date(d.delivered_at!).getTime() - new Date(d.created_at).getTime()), 0) / deliveredToday.length / 60000)
    : null;

  async function act(fn: () => Promise<unknown>) {
    try { await fn(); setMsg(null); await load(); } catch (e) { setMsg(friendlyError(e)); }
  }

  return (
    <>
      <PageHeader kicker="Delivery próprio" title="Entregas">
        <div className="flex gap-2">
          <button className="btn btn-outline" onClick={() => setTeam(true)}><Bike size={16} /> Entregadores</button>
          <button className="btn btn-primary" onClick={() => setForm({ customer_name: "", address: "", channel: "outro" })}><Plus size={16} /> Nova entrega</button>
        </div>
      </PageHeader>

      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Em rota agora" value={String(active.filter((d) => d.status === "a_caminho").length)} hint={`${view.onShift} entregadores no turno`} />
        <Kpi label="Sem entregador" value={String(waiting.length)} hint={waiting.length ? `mais antiga há ${timeAgo(waiting[waiting.length - 1].created_at)}` : "tudo atribuído"} warn={waiting.length > 0} />
        <Kpi label="Entregues hoje" value={String(deliveredToday.length)} hint={money(deliveredToday.reduce((a, d) => a + d.total_cents, 0))} />
        <Kpi label="Tempo médio" value={avgMin ? `${avgMin} min` : "–"} hint="do pedido à entrega" />
      </div>
      {msg && <p className="mb-4 rounded-xl bg-muted px-4 py-2 text-sm" role="status">{msg}</p>}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="panel relative overflow-hidden p-0">
          <LiveMap markers={view.markers} lines={view.lines} className="h-[440px] rounded-none xl:h-[560px]" fitKey={`${focus}|${all.length}|${active.length}|${!!home}`}
            center={home} onMapClick={home ? undefined : (p) => void act(() => api.saveSettings(r.id, { lat: p[0], lng: p[1] }))} />
          {!home && (
            <div className="pointer-events-none absolute inset-x-4 top-4 z-[500] rounded-xl bg-foreground px-4 py-3 text-sm text-background">
              Clique no mapa onde fica o restaurante para marcar o ponto de saída.
            </div>
          )}
          <Legend all={all} focus={focus} setFocus={setFocus} />
        </div>

        <aside className="space-y-3">
          <p className="field-label">Entregadores</p>
          {all.length === 0 && <p className="text-sm text-muted-foreground">Nenhum entregador cadastrado.</p>}
          {all.map((c) => (
            <CourierCard key={c.id} c={c} color={courierColor(all, c.id)} deliveries={active.filter((d) => d.courier_id === c.id)} all={data.deliveries}
              selected={focus === c.id} onSelect={() => setFocus(focus === c.id ? null : c.id)} />
          ))}
        </aside>
      </div>

      <section className="mt-8">
        <h2 className="mb-3 font-display text-xl font-semibold">Em andamento</h2>
        {active.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma entrega em andamento.</p> : (
          <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
            {active.map((d) => <DeliveryCard key={d.id} d={d} all={all} onEdit={() => setForm({ ...d })} act={act} />)}
          </div>
        )}
      </section>

      {done.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 font-display text-xl font-semibold">Concluídas hoje</h2>
          <div className="panel divide-y divide-border p-0">
            {done.map((d) => {
              const c = all.find((x) => x.id === d.courier_id);
              const mins = d.delivered_at ? Math.round((new Date(d.delivered_at).getTime() - new Date(d.created_at).getTime()) / 60000) : null;
              return (
                <div key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
                  <span className="w-12 font-mono text-muted-foreground">{d.short_code}</span>
                  <span className="min-w-40 flex-1 truncate">{d.customer_name} · <span className="text-muted-foreground">{d.address}</span></span>
                  <span className="text-muted-foreground">{c?.name ?? "–"}</span>
                  <span className={d.status === "cancelada" ? "text-destructive" : "text-muted-foreground"}>
                    {d.status === "entregue" ? `Entregue em ${mins} min` : "Cancelada"}
                  </span>
                  <span className="w-24 text-right font-mono">{money(d.total_cents)}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {form && <DeliveryForm initial={form} home={home} rid={r.id} onClose={() => setForm(null)} onSaved={load} />}
      {team && <CouriersSheet rid={r.id} couriers={all} onClose={() => setTeam(false)} onChanged={load} />}
    </>
  );
}

function Kpi({ label, value, hint, warn }: { label: string; value: string; hint?: string; warn?: boolean }) {
  return (
    <div className="panel p-4">
      <p className="field-label">{label}</p>
      <p className={`mt-2 font-mono text-2xl font-semibold ${warn ? "text-primary-ink" : ""}`}>{value}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Legend({ all, focus, setFocus }: { all: Courier[]; focus: string | null; setFocus: (id: string | null) => void }) {
  return (
    <div className="absolute bottom-3 left-3 z-[500] flex max-w-[calc(100%-1.5rem)] flex-wrap gap-1.5">
      <button onClick={() => setFocus(null)} className={`rounded-full px-3 py-1 text-xs font-medium shadow-sm ${focus ? "bg-white" : "bg-foreground text-background"}`}>Todos</button>
      {all.filter((c) => c.on_shift).map((c) => (
        <button key={c.id} onClick={() => setFocus(focus === c.id ? null : c.id)}
          className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium shadow-sm ${focus === c.id ? "bg-foreground text-background" : "bg-white"}`}>
          <span className="size-2.5 rounded-full" style={{ background: courierColor(all, c.id) }} />{c.name.split(" ")[0]}
        </button>
      ))}
    </div>
  );
}

const STATE_TONE: Record<CourierState, string> = {
  em_rota: "bg-accent text-primary-ink", a_retirar: "bg-muted text-foreground", disponivel: "bg-muted text-foreground",
  sem_sinal: "bg-muted text-destructive", fora: "bg-muted text-muted-foreground",
};

function CourierCard({ c, color, deliveries, all, selected, onSelect }: {
  c: Courier; color: string; deliveries: Delivery[]; all: Delivery[]; selected: boolean; onSelect: () => void;
}) {
  const st = courierState(c, all);
  const going = deliveries.find((d) => d.status === "a_caminho");
  const pos: LatLng | null = c.lat != null && c.lng != null ? [c.lat, c.lng] : null;
  const dest: LatLng | null = going?.dest_lat != null && going.dest_lng != null ? [going.dest_lat, going.dest_lng] : null;
  return (
    <button onClick={onSelect} className={`panel w-full p-4 text-left transition ${selected ? "ring-2 ring-foreground" : "hover:border-border-strong"} ${st === "fora" ? "opacity-60" : ""}`}>
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full text-sm font-semibold text-white" style={{ background: st === "fora" ? "#a8a29e" : color }}>{initials(c.name)}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{c.name}</p>
          <p className="text-xs text-muted-foreground">{VEHICLE_LABEL[c.vehicle]}{c.last_seen_at && st !== "fora" ? ` · sinal ${timeAgo(c.last_seen_at)}` : ""}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATE_TONE[st]}`}>{COURIER_STATE_LABEL[st]}</span>
      </div>
      {deliveries.length > 0 && (
        <ul className="mt-3 space-y-1.5 border-t border-border pt-3 text-sm">
          {deliveries.map((d) => (
            <li key={d.id} className="flex items-start justify-between gap-2">
              <span className="min-w-0"><span className="font-mono text-xs text-muted-foreground">{d.short_code}</span> <span className="truncate">{d.address}</span></span>
              <span className="shrink-0 text-xs text-muted-foreground">{d.status === "a_caminho" ? "a caminho" : "retirar"}</span>
            </li>
          ))}
          {going && pos && dest && (
            <li className="flex items-center gap-1.5 text-xs font-medium text-foreground">
              <Navigation size={12} /> faltam {fmtDistance(meters(pos, dest))} · chega em ~{etaMinutes(pos, dest, c.vehicle)} min <span className="font-normal text-muted-foreground">(estimativa)</span>
            </li>
          )}
        </ul>
      )}
    </button>
  );
}

function DeliveryCard({ d, all, onEdit, act }: { d: Delivery; all: Courier[]; onEdit: () => void; act: (fn: () => Promise<unknown>) => Promise<void> }) {
  const link = trackingUrl(d.public_token);
  const wa = d.customer_phone ? `https://wa.me/55${d.customer_phone.replace(/\D/g, "").replace(/^55/, "")}?text=${encodeURIComponent(`Olá ${d.customer_name.split(" ")[0]}! Acompanhe sua entrega em tempo real: ${link}`)}` : null;
  const canAssign = d.status === "aguardando" || d.status === "atribuida";
  return (
    <div className="panel space-y-3 p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground"><span className="font-mono">{d.short_code}</span> · {CHANNEL_LABEL[d.channel]}{d.order_ref ? ` ${d.order_ref.replace(/^iFood |^99Food /, "#")}` : ""} · há {timeAgo(d.created_at)}</p>
          <p className="mt-0.5 font-medium">{d.customer_name}</p>
          <p className="flex items-start gap-1 text-sm text-muted-foreground"><MapPin size={14} className="mt-0.5 shrink-0" />{d.address}</p>
          {d.address_notes && <p className="text-xs text-muted-foreground">↳ {d.address_notes}</p>}
        </div>
        <div className="text-right">
          <p className="font-mono font-semibold">{money(d.total_cents)}</p>
          <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${d.status === "aguardando" ? "bg-accent text-primary-ink" : "bg-muted"}`}>
            {d.status === "atribuida" ? (d.accepted_at ? "Aceita" : "Aguardando aceite") : DELIVERY_STATUS_LABEL[d.status]}
          </span>
        </div>
      </div>
      {d.payment_note && <p className="rounded-lg bg-muted px-3 py-2 text-xs">{d.payment_note}</p>}
      {d.status === "aguardando" && d.last_refusal && (
        <p className="rounded-lg border border-primary/40 bg-accent px-3 py-2 text-xs text-primary-ink">
          Recusada por {d.last_refusal.courier_name.split(" ")[0]} {timeAgo(d.last_refusal.at)}{d.last_refusal.reason ? `: ${d.last_refusal.reason}` : ""}. Escolha outro entregador.
        </p>
      )}
      {(d.status === "atribuida" || d.status === "a_caminho") && d.confirm_code && (
        <p className="text-xs text-muted-foreground">Código de confirmação do cliente: <b className="font-mono tracking-widest text-foreground">{d.confirm_code}</b></p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {canAssign ? (
          <select className="input h-9 w-auto flex-1 py-0 text-sm" aria-label="Entregador" value={d.courier_id ?? ""}
            onChange={(e) => void act(() => api.assignDelivery(d.id, e.target.value || null))}>
            <option value="">Escolher entregador…</option>
            {all.filter((c) => c.on_shift).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        ) : (
          <span className="flex flex-1 items-center gap-2 text-sm">
            <span className="size-2.5 rounded-full" style={{ background: courierColor(all, d.courier_id) }} />{all.find((c) => c.id === d.courier_id)?.name}
          </span>
        )}
        {d.status === "atribuida" && <button className="btn btn-ghost h-9 px-3 text-sm" onClick={() => void act(() => api.setDeliveryStatus(d.id, "a_caminho"))}>Saiu</button>}
        {d.status === "a_caminho" && <button className="btn btn-ghost h-9 px-3 text-sm" onClick={() => void act(() => api.setDeliveryStatus(d.id, "entregue"))}>Entregue</button>}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-border pt-3 text-xs">
        <button className="flex items-center gap-1 text-muted-foreground hover:text-foreground" onClick={() => void navigator.clipboard?.writeText(link)}><Copy size={12} /> Copiar rastreio</button>
        {wa && <a className="flex items-center gap-1 text-muted-foreground hover:text-foreground" href={wa} target="_blank" rel="noreferrer"><MessageCircle size={12} /> Enviar no WhatsApp</a>}
        {canAssign && <button className="text-muted-foreground hover:text-foreground" onClick={onEdit}>Editar</button>}
        <button className="ml-auto text-muted-foreground hover:text-destructive" onClick={() => confirm(`Cancelar a entrega ${d.short_code}?`) && void act(() => api.setDeliveryStatus(d.id, "cancelada"))}>Cancelar</button>
      </div>
    </div>
  );
}

const CHANNELS: Channel[] = ["outro", "ifood", "99food"];

function DeliveryForm({ initial, home, rid, onClose, onSaved }: { initial: DeliveryInput; home: LatLng | null; rid: string; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const [f, setF] = useState<DeliveryInput>(initial);
  const [total, setTotal] = useState(initial.total_cents ? centsToInput(initial.total_cents) : "");
  const [err, setErr] = useState<string | null>(null);
  const pin: LatLng | null = f.dest_lat != null && f.dest_lng != null ? [f.dest_lat, f.dest_lng] : null;
  const set = (k: keyof DeliveryInput, v: string) => setF((x) => ({ ...x, [k]: v || null }));
  const markers = useMemo<MapMarker[]>(() => [
    ...(home ? [{ id: "home", pos: home, kind: "restaurant" as const }] : []),
    ...(pin ? [{ id: "pin", pos: pin, kind: "dest" as const, color: "#121110", label: "" }] : []),
  ], [home, pin?.[0], pin?.[1]]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit() {
    try {
      await api.saveDelivery(rid, { ...f, total_cents: toCents(total) });
      await onSaved();
      onClose();
    } catch (e) { setErr(friendlyError(e)); }
  }

  return (
    <Sheet open onClose={onClose} title={initial.id ? "Editar entrega" : "Nova entrega"}
      footer={<button className="btn btn-primary w-full" onClick={submit} disabled={!f.customer_name?.trim() || (f.address?.trim().length ?? 0) < 3}>Salvar entrega</button>}>
      <div className="space-y-3">
        <div className="flex gap-2">
          {CHANNELS.map((c) => (
            <button key={c} onClick={() => setF((x) => ({ ...x, channel: c }))} className={`rounded-full px-3 py-1.5 text-sm ${f.channel === c ? "bg-foreground text-background" : "bg-muted"}`}>
              {c === "outro" ? "Próprio / WhatsApp" : CHANNEL_LABEL[c]}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="col-span-2 sm:col-span-1"><span className="field-label">Cliente</span><input className="input mt-1" value={f.customer_name ?? ""} onChange={(e) => set("customer_name", e.target.value)} /></label>
          <label className="col-span-2 sm:col-span-1"><span className="field-label">Telefone</span><input className="input mt-1" inputMode="tel" value={f.customer_phone ?? ""} onChange={(e) => set("customer_phone", e.target.value)} /></label>
        </div>
        <label className="block"><span className="field-label">Endereço</span><input className="input mt-1" value={f.address ?? ""} onChange={(e) => set("address", e.target.value)} placeholder="Rua, número, complemento" /></label>
        <label className="block"><span className="field-label">Referência para o entregador</span><input className="input mt-1" value={f.address_notes ?? ""} onChange={(e) => set("address_notes", e.target.value)} placeholder="Ex.: portão verde, interfone 2" /></label>
        <div>
          <span className="field-label">Ponto no mapa (toque para marcar)</span>
          <LiveMap markers={markers} className="mt-1 h-48" center={pin ?? home} fitKey={initial.id ?? "new"} onMapClick={(p) => setF((x) => ({ ...x, dest_lat: p[0], dest_lng: p[1] }))} />
          <p className="mt-1 text-xs text-muted-foreground">{pin ? "Ponto marcado. O cliente e o painel veem a distância e a chegada estimada." : "Opcional. Sem o ponto, o entregador navega pelo endereço."}</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label><span className="field-label">Valor do pedido</span><input className="input mt-1 font-mono" inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} placeholder="0,00" /></label>
          <label><span className="field-label">Nº no app</span><input className="input mt-1" value={f.order_ref ?? ""} onChange={(e) => set("order_ref", e.target.value)} placeholder="Opcional" /></label>
        </div>
        <label className="block"><span className="field-label">Cobrança na entrega</span><input className="input mt-1" value={f.payment_note ?? ""} onChange={(e) => set("payment_note", e.target.value)} placeholder="Ex.: dinheiro, troco para R$ 100" /></label>
        {err && <p className="text-sm text-destructive">{err}</p>}
      </div>
    </Sheet>
  );
}

const VEHICLES: Vehicle[] = ["moto", "bike", "carro", "a_pe"];

function CouriersSheet({ rid, couriers, onClose, onChanged }: { rid: string; couriers: Courier[]; onClose: () => void; onChanged: () => Promise<unknown> }) {
  return <Sheet open onClose={onClose} title="Entregadores"><CouriersManager rid={rid} couriers={couriers} onChanged={onChanged} /></Sheet>;
}

export function CouriersManager({ rid, couriers, onChanged }: { rid: string; couriers: Courier[]; onChanged: () => Promise<unknown> }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [vehicle, setVehicle] = useState<Vehicle>("moto");
  const [access, setAccess] = useState<{ id: string; email: string } | null>(null);
  const [sent, setSent] = useState<{ id: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function add() {
    try { await api.saveCourier(rid, { name: name.trim(), phone: phone.trim() || null, vehicle }); setName(""); setPhone(""); await onChanged(); }
    catch (e) { setErr(friendlyError(e)); }
  }
  async function invite() {
    if (!access) return;
    setBusy(true); setErr(null);
    try {
      const r = await api.inviteCourier(rid, access.id, access.email);
      setSent({ id: access.id, text: r.invited ? `Convite enviado para ${access.email}. O entregador cria a senha pelo e-mail e entra em ${location.host}/entregador.` : `Acesso liberado para ${access.email} (já tinha conta).` });
      setAccess(null); await onChanged();
    } catch (e) { setErr(friendlyError(e)); }
    setBusy(false);
  }
  async function unlink(c: Courier) {
    if (!confirm(`Remover o acesso de ${c.name} ao app do entregador?`)) return;
    try { await api.unlinkCourierLogin(c.id); await onChanged(); } catch (e) { setErr(friendlyError(e)); }
  }

  return (
      <div className="space-y-5">
        <ul className="divide-y divide-border">
          {couriers.map((c) => (
            <li key={c.id} className="py-3">
              <div className="flex items-center gap-3">
                <span className="grid size-9 place-items-center rounded-full text-xs font-semibold text-white" style={{ background: courierColor(couriers, c.id) }}>{initials(c.name)}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{c.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{VEHICLE_LABEL[c.vehicle]}{c.phone ? ` · ${c.phone}` : ""} · {c.has_login ? `login: ${c.login_email ?? "ativo"}` : "sem acesso ao app"}</p>
                </div>
                {c.has_login
                  ? <button className="btn btn-ghost h-9 px-3 text-sm" onClick={() => void unlink(c)}>Remover acesso</button>
                  : <button className="btn btn-outline h-9 px-3 text-sm" onClick={() => { setAccess({ id: c.id, email: "" }); setSent(null); }}><Smartphone size={14} /> Dar acesso</button>}
              </div>
              {access?.id === c.id && (
                <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); void invite(); }}>
                  <input className="input h-10 flex-1 text-sm" type="email" required autoFocus placeholder={`E-mail do ${c.name.split(" ")[0]}`}
                    value={access.email} onChange={(e) => setAccess({ ...access, email: e.target.value })} />
                  <button className="btn btn-dark h-10 px-3 text-sm" disabled={busy}>Enviar convite</button>
                  <button type="button" className="btn btn-ghost h-10 px-2 text-sm" onClick={() => setAccess(null)}>Cancelar</button>
                </form>
              )}
              {sent?.id === c.id && <p className="mt-2 rounded-xl bg-muted p-3 text-xs">{sent.text}</p>}
            </li>
          ))}
        </ul>
        <div className="space-y-3 rounded-2xl border border-border p-4">
          <p className="flex items-center gap-2 font-medium"><UserPlus size={16} /> Novo entregador</p>
          <div className="grid grid-cols-2 gap-3">
            <input className="input" placeholder="Nome" value={name} onChange={(e) => setName(e.target.value)} />
            <input className="input" placeholder="Telefone" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-2">
            {VEHICLES.map((v) => <button key={v} onClick={() => setVehicle(v)} className={`rounded-full px-3 py-1.5 text-sm ${vehicle === v ? "bg-foreground text-background" : "bg-muted"}`}>{VEHICLE_LABEL[v]}</button>)}
          </div>
          <button className="btn btn-dark w-full" onClick={add} disabled={!name.trim()}>Adicionar</button>
          {err && <p className="text-sm text-destructive">{err}</p>}
        </div>
        <p className="text-xs text-muted-foreground">
          O entregador entra com o e-mail e a senha dele em {location.host}/entregador, aceita ou recusa cada entrega e conclui com o
          código de 4 números que o cliente vê no link de acompanhamento. A localização só é enviada com o turno ativo e o app aberto,
          e o histórico de trajeto é apagado em 30 dias.
        </p>
      </div>
  );
}
