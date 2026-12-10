import { Check, MapPin, Navigation, Phone, Power, Signal, SignalZero } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { Logo } from "@/components/Logo";
import { Spinner } from "@/components/Spinner";
import { friendlyError } from "@/data/api";
import type { CourierDelivery, CourierSession } from "@/data/types";
import { api } from "@/lib/api";
import { mapsLink, VEHICLE_LABEL } from "@/lib/delivery";
import { money, timeAgo } from "@/lib/format";
import { FullMessage } from "../cliente/MenuPage";

// App do entregador (web, sem instalar): envia a localização enquanto o turno está ativo e a página aberta.
type Gps = { state: "off" | "waiting" | "ok" | "denied" | "error"; accuracy?: number; sentAt?: string };

export default function CourierApp() {
  const { token = "" } = useParams();
  const [s, setS] = useState<CourierSession | null | undefined>(undefined);
  const [gps, setGps] = useState<Gps>({ state: "off" });
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const watch = useRef<number | null>(null);
  const lastSent = useRef(0);
  const wake = useRef<{ release: () => Promise<void> } | null>(null);

  const load = useCallback(() => api.courierSession(token).then(setS).catch((e) => { setS(null); setMsg(friendlyError(e)); }), [token]);
  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 15000); // novas entregas atribuídas
    return () => clearInterval(t);
  }, [load]);

  const stopGps = useCallback(() => {
    if (watch.current != null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
    void wake.current?.release().catch(() => {});
    wake.current = null;
    setGps({ state: "off" });
  }, []);

  const startGps = useCallback(() => {
    if (!("geolocation" in navigator)) return setGps({ state: "error" });
    if (watch.current != null) return;
    setGps({ state: "waiting" });
    watch.current = navigator.geolocation.watchPosition(
      (p) => {
        const now = Date.now();
        setGps((g) => ({ ...g, state: "ok", accuracy: Math.round(p.coords.accuracy) }));
        if (now - lastSent.current < 5000) return; // no máximo 1 envio a cada 5 s
        lastSent.current = now;
        void api.courierPing(token, { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, heading: p.coords.heading, speed: p.coords.speed })
          .then(() => setGps((g) => ({ ...g, sentAt: new Date().toISOString() })))
          .catch(() => setGps((g) => ({ ...g, state: "error" })));
      },
      (e) => setGps({ state: e.code === e.PERMISSION_DENIED ? "denied" : "error" }),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
    // mantém a tela acesa (onde o navegador permitir) para não pausar o GPS
    const wl = (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
    void wl?.request("screen").then((l) => (wake.current = l)).catch(() => {});
  }, [token]);

  // retoma o GPS se o turno já estava ativo (ex.: recarregou a página)
  useEffect(() => {
    if (s?.courier.on_shift) startGps();
  }, [s?.courier.on_shift, startGps]);
  useEffect(() => stopGps, [stopGps]);

  async function toggleShift() {
    if (!s) return;
    setBusy(true);
    try {
      const on = !s.courier.on_shift;
      await api.courierSetShift(token, on);
      if (on) startGps(); else stopGps();
      await load();
    } catch (e) { setMsg(friendlyError(e)); }
    setBusy(false);
  }
  async function update(d: CourierDelivery, status: "a_caminho" | "entregue") {
    setBusy(true);
    try { await api.courierUpdateDelivery(token, d.id, status); await load(); setMsg(status === "entregue" ? `Entrega ${d.short_code} concluída.` : null); }
    catch (e) { setMsg(friendlyError(e)); }
    setBusy(false);
  }

  if (s === undefined) return <Spinner label="Abrindo" />;
  if (s === null) return <FullMessage title="Link inválido" text={msg ?? "Peça um novo link ao restaurante."} />;
  const on = s.courier.on_shift;

  return (
    <div className="mx-auto min-h-dvh max-w-lg bg-background px-4 pb-16 pt-5">
      <header className="mb-5 flex items-center justify-between">
        <Logo compact />
        <div className="text-right">
          <p className="text-sm font-semibold">{s.courier.name}</p>
          <p className="text-xs text-muted-foreground">{s.restaurant.name} · {VEHICLE_LABEL[s.courier.vehicle]}</p>
        </div>
      </header>

      <button onClick={toggleShift} disabled={busy}
        className={`flex w-full items-center justify-between rounded-2xl p-5 text-left transition ${on ? "bg-foreground text-background" : "border border-border bg-surface"}`}>
        <div>
          <p className="font-display text-xl font-semibold">{on ? "Turno ativo" : "Iniciar turno"}</p>
          <p className={`text-sm ${on ? "opacity-70" : "text-muted-foreground"}`}>{on ? "Toque para encerrar e parar de enviar a localização" : "O restaurante passa a ver sua localização no mapa"}</p>
        </div>
        <span className={`grid size-12 place-items-center rounded-full ${on ? "bg-primary text-primary-foreground" : "bg-muted"}`}><Power size={22} /></span>
      </button>

      {on && <GpsLine gps={gps} />}
      {msg && <p className="mt-3 rounded-xl bg-muted px-4 py-2 text-sm" role="status">{msg}</p>}

      <h2 className="mb-3 mt-7 font-display text-lg font-semibold">Suas entregas</h2>
      {s.deliveries.length === 0 && <p className="rounded-2xl border border-dashed border-border-strong p-6 text-center text-sm text-muted-foreground">Nenhuma entrega no momento. Esta tela atualiza sozinha.</p>}
      <ul className="space-y-3">
        {s.deliveries.map((d) => (
          <li key={d.id} className="panel space-y-3 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-xs text-muted-foreground">{d.short_code}{d.order_ref ? ` · ${d.order_ref}` : ""}</p>
                <p className="text-lg font-semibold">{d.customer_name}</p>
              </div>
              <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${d.status === "a_caminho" ? "bg-accent text-primary-ink" : "bg-muted"}`}>{d.status === "a_caminho" ? "A caminho" : "Retirar no balcão"}</span>
            </div>
            <p className="flex items-start gap-1.5"><MapPin size={16} className="mt-0.5 shrink-0 text-primary-ink" />{d.address}</p>
            {d.address_notes && <p className="text-sm text-muted-foreground">↳ {d.address_notes}</p>}
            <div className="rounded-xl bg-muted px-3 py-2 text-sm">
              <span className="font-mono font-semibold">{money(d.total_cents)}</span>
              <span className="text-muted-foreground"> · {d.payment_note || "já pago / sem cobrança"}</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <a className="btn btn-outline" href={mapsLink(d)} target="_blank" rel="noreferrer"><Navigation size={16} /> Rota</a>
              {d.customer_phone ? <a className="btn btn-outline" href={`tel:${d.customer_phone.replace(/[^\d+]/g, "")}`}><Phone size={16} /> Ligar</a> : <span />}
            </div>
            {d.status === "atribuida"
              ? <button className="btn btn-primary w-full" disabled={busy || !on} onClick={() => void update(d, "a_caminho")}>Saí para entrega</button>
              : <button className="btn btn-dark w-full" disabled={busy} onClick={() => void update(d, "entregue")}><Check size={16} /> Entreguei</button>}
            {d.status === "atribuida" && !on && <p className="text-center text-xs text-muted-foreground">Inicie o turno para sair com a entrega.</p>}
          </li>
        ))}
      </ul>
      <p className="mt-8 text-center text-xs text-muted-foreground">Mantenha esta página aberta durante as entregas. A localização só é enviada com o turno ativo.</p>
    </div>
  );
}

function GpsLine({ gps }: { gps: Gps }) {
  const ok = gps.state === "ok";
  const text = {
    off: "GPS desligado", waiting: "Procurando sinal de GPS…", ok: `Localização enviada ${gps.sentAt ? timeAgo(gps.sentAt) : "agora"} · precisão ${gps.accuracy ?? "?"} m`,
    denied: "Permita o acesso à localização nas configurações do navegador.", error: "Sem sinal de GPS. Verifique a internet e a localização.",
  }[gps.state];
  return (
    <p className={`mt-3 flex items-center gap-2 text-sm ${ok ? "text-muted-foreground" : "text-destructive"}`}>
      {ok ? <Signal size={16} /> : <SignalZero size={16} />}{text}
    </p>
  );
}
