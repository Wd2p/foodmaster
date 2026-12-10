import { Bell, BellOff, Check, KeyRound, LogOut, MapPin, Navigation, Phone, Power, Signal, SignalZero, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Navigate } from "react-router-dom";
import { Logo } from "@/components/Logo";
import { Spinner } from "@/components/Spinner";
import { friendlyError } from "@/data/api";
import type { CourierDelivery, CourierSession } from "@/data/types";
import { api } from "@/lib/api";
import { mapsLink, VEHICLE_LABEL } from "@/lib/delivery";
import { money, timeAgo } from "@/lib/format";
import { chime, unlockSound } from "@/lib/sound";
import { FullMessage } from "../cliente/MenuPage";

// App do entregador (web, com login próprio). Envia a localização só com o turno ativo e a página aberta.
type Gps = { state: "off" | "waiting" | "ok" | "denied" | "error"; accuracy?: number; sentAt?: string };
const REASONS = ["Já estou com outra entrega", "Endereço muito longe", "Problema no veículo", "Encerrando o turno"];

export default function CourierApp() {
  const [auth, setAuth] = useState<{ email: string | null; s: CourierSession | null } | null>(null);
  useEffect(() => {
    void api.currentUserEmail().then(async (email) => {
      if (!email) return setAuth({ email: null, s: null });
      setAuth({ email, s: await api.courierMe().catch(() => null) });
    });
  }, []);
  if (!auth) return <Spinner label="Abrindo" />;
  if (!auth.email) return <Navigate to="/admin/login?voltar=/entregador" replace />;
  if (!auth.s) {
    return (
      <div>
        <FullMessage title="Sem acesso de entregador" text="Este login não está cadastrado como entregador. Peça ao restaurante para liberar seu acesso em Configurações → Entregadores." />
        <p className="-mt-10 text-center"><button className="btn btn-outline" onClick={() => void signOut()}>Entrar com outro e-mail</button></p>
      </div>
    );
  }
  return <App first={auth.s} />;
}

async function signOut() {
  await api.signOut().catch(() => {});
  location.href = "/admin/login?voltar=/entregador";
}

function App({ first }: { first: CourierSession }) {
  const [s, setS] = useState<CourierSession>(first);
  const [gps, setGps] = useState<Gps>({ state: "off" });
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sound, setSound] = useState(() => localStorage.getItem("fm_courier_sound") !== "off");
  const watch = useRef<number | null>(null);
  const lastSent = useRef(0);
  const wake = useRef<{ release: () => Promise<void> } | null>(null);
  const known = useRef<Set<string>>(new Set(first.deliveries.map((d) => d.id)));
  const soundRef = useRef(sound);
  soundRef.current = sound;

  const load = useCallback(async () => {
    try {
      const next = await api.courierMe();
      if (!next) return void (location.href = "/entregador");
      const pending = next.deliveries.filter((d) => d.status === "atribuida" && !d.accepted_at);
      const fresh = pending.filter((d) => !known.current.has(d.id));
      // avisa quando chega entrega nova e repete enquanto houver entrega esperando resposta
      if (pending.length && soundRef.current) chime(fresh.length ? [880, 1175, 1568] : [990, 1320], true);
      if (fresh.length) setMsg(fresh.length === 1 ? `Nova entrega: ${fresh[0].short_code}` : `${fresh.length} entregas novas`);
      known.current = new Set(next.deliveries.map((d) => d.id));
      setS(next);
    } catch (e) { setMsg(friendlyError(e)); }
  }, []);
  useEffect(() => {
    const t = setInterval(() => void load(), 12000);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => localStorage.setItem("fm_courier_sound", sound ? "on" : "off"), [sound]);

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
        void api.courierPing({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, heading: p.coords.heading, speed: p.coords.speed })
          .then(() => setGps((g) => ({ ...g, sentAt: new Date().toISOString() })))
          .catch(() => setGps((g) => ({ ...g, state: "error" })));
      },
      (e) => setGps({ state: e.code === e.PERMISSION_DENIED ? "denied" : "error" }),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
    // mantém a tela acesa (onde o navegador permitir) para não pausar o GPS
    const wl = (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
    void wl?.request("screen").then((l) => (wake.current = l)).catch(() => {});
  }, []);

  // retoma o GPS se o turno já estava ativo (ex.: recarregou a página)
  useEffect(() => {
    if (s.courier.on_shift) startGps();
  }, [s.courier.on_shift, startGps]);
  useEffect(() => stopGps, [stopGps]);

  async function run(fn: () => Promise<unknown>, done?: string) {
    unlockSound();
    setBusy(true);
    try { await fn(); await load(); if (done) setMsg(done); } catch (e) { setMsg(friendlyError(e)); }
    setBusy(false);
  }
  const toggleShift = () => run(async () => {
    const on = !s.courier.on_shift;
    await api.courierSetShift(on);
    if (on) startGps(); else stopGps();
  });

  const on = s.courier.on_shift;
  const pending = s.deliveries.filter((d) => d.status === "atribuida" && !d.accepted_at);
  const mine = s.deliveries.filter((d) => !(d.status === "atribuida" && !d.accepted_at));

  return (
    <div className="mx-auto min-h-dvh max-w-lg bg-background px-4 pb-16 pt-5" onPointerDown={unlockSound}>
      <header className="mb-5 flex items-center gap-3">
        <Logo compact />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{s.courier.name}</p>
          <p className="truncate text-xs text-muted-foreground">{s.restaurant.name} · {VEHICLE_LABEL[s.courier.vehicle]}</p>
        </div>
        <button className="btn btn-ghost h-10 px-2.5" aria-label={sound ? "Desligar aviso sonoro" : "Ligar aviso sonoro"} aria-pressed={sound}
          onClick={() => { unlockSound(); setSound((x) => !x); if (!sound) chime(); }}>
          {sound ? <Bell size={18} /> : <BellOff size={18} />}
        </button>
        <button className="btn btn-ghost h-10 px-2.5" aria-label="Sair" onClick={() => void signOut()}><LogOut size={18} /></button>
      </header>

      <button onClick={() => void toggleShift()} disabled={busy}
        className={`flex w-full items-center justify-between rounded-2xl p-5 text-left transition ${on ? "bg-foreground text-background" : "border border-border bg-surface"}`}>
        <div>
          <p className="font-display text-xl font-semibold">{on ? "Turno ativo" : "Iniciar turno"}</p>
          <p className={`text-sm ${on ? "opacity-70" : "text-muted-foreground"}`}>{on ? "Toque para encerrar e parar de enviar a localização" : "O restaurante passa a ver sua localização no mapa"}</p>
        </div>
        <span className={`grid size-12 place-items-center rounded-full ${on ? "bg-primary text-primary-foreground" : "bg-muted"}`}><Power size={22} /></span>
      </button>

      {on && <GpsLine gps={gps} />}
      <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-xl bg-muted px-3 py-2"><p className="text-xs text-muted-foreground">Entregas hoje</p><p className="font-mono font-semibold">{s.today.delivered}</p></div>
        <div className="rounded-xl bg-muted px-3 py-2"><p className="text-xs text-muted-foreground">Valor entregue hoje</p><p className="font-mono font-semibold">{money(s.today.total_cents)}</p></div>
      </div>
      {msg && <p className="mt-3 rounded-xl bg-accent px-4 py-2 text-sm text-primary-ink" role="status">{msg}</p>}

      {pending.length > 0 && (
        <>
          <h2 className="mb-3 mt-7 flex items-center gap-2 font-display text-lg font-semibold">
            <span className="relative flex size-2.5"><span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-75" /><span className="relative inline-flex size-2.5 rounded-full bg-primary" /></span>
            Nova entrega para você
          </h2>
          <ul className="space-y-3">{pending.map((d) => <Offer key={d.id} d={d} busy={busy} run={run} />)}</ul>
        </>
      )}

      <h2 className="mb-3 mt-7 font-display text-lg font-semibold">Suas entregas</h2>
      {mine.length === 0 && <p className="rounded-2xl border border-dashed border-border-strong p-6 text-center text-sm text-muted-foreground">Nenhuma entrega em andamento. Quando o restaurante mandar uma, o celular toca.</p>}
      <ul className="space-y-3">{mine.map((d) => <Active key={d.id} d={d} on={on} busy={busy} run={run} onDone={setMsg} />)}</ul>
      <p className="mt-8 text-center text-xs text-muted-foreground">Mantenha esta página aberta durante as entregas. A localização só é enviada com o turno ativo.</p>
    </div>
  );
}

type Run = (fn: () => Promise<unknown>, done?: string) => Promise<void>;

function Offer({ d, busy, run }: { d: CourierDelivery; busy: boolean; run: Run }) {
  const [refusing, setRefusing] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  return (
    <li className="space-y-3 rounded-2xl border-2 border-primary bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-xs text-muted-foreground">{d.short_code}{d.order_ref ? ` · ${d.order_ref}` : ""}</p>
          <p className="text-lg font-semibold">{d.customer_name}</p>
        </div>
        {d.assigned_at && <span className="text-xs text-muted-foreground">{timeAgo(d.assigned_at)}</span>}
      </div>
      <p className="flex items-start gap-1.5"><MapPin size={16} className="mt-0.5 shrink-0 text-primary-ink" />{d.address}</p>
      <div className="rounded-xl bg-muted px-3 py-2 text-sm">
        <span className="font-mono font-semibold">{money(d.total_cents)}</span>
        <span className="text-muted-foreground"> · {d.payment_note || "já pago / sem cobrança"}</span>
      </div>
      {!refusing ? (
        <div className="grid grid-cols-[1fr_2fr] gap-2">
          <button className="btn btn-outline h-12" disabled={busy} onClick={() => setRefusing(true)}><X size={16} /> Recusar</button>
          <button className="btn btn-primary h-12 text-[15px]" disabled={busy} onClick={() => void run(() => api.courierRespond(d.id, true), `Entrega ${d.short_code} aceita.`)}><Check size={18} /> Aceitar entrega</button>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-sm font-medium">Por que você vai recusar?</p>
          <div className="flex flex-wrap gap-2">
            {REASONS.map((r) => (
              <button key={r} onClick={() => setReason(r)}
                className={`rounded-full border px-3 py-1.5 text-xs ${reason === r ? "border-foreground bg-foreground text-background" : "border-border-strong"}`}>{r}</button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button className="btn btn-ghost" onClick={() => { setRefusing(false); setReason(null); }}>Voltar</button>
            <button className="btn btn-dark" disabled={busy || !reason} onClick={() => void run(() => api.courierRespond(d.id, false, reason ?? undefined), `Entrega ${d.short_code} recusada. O restaurante foi avisado.`)}>Confirmar recusa</button>
          </div>
        </div>
      )}
    </li>
  );
}

function Active({ d, on, busy, run, onDone }: { d: CourierDelivery; on: boolean; busy: boolean; run: Run; onDone: (m: string) => void }) {
  const [asking, setAsking] = useState(false);
  const [code, setCode] = useState("");
  const [wrong, setWrong] = useState(false);
  async function confirm() {
    setWrong(false);
    let ok = true;
    await run(async () => { ok = await api.courierDeliver(d.id, code); }, undefined);
    if (!ok) { setWrong(true); setCode(""); } else onDone(`Entrega ${d.short_code} concluída.`);
  }
  return (
    <li className="panel space-y-3 p-4">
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
      {d.status === "atribuida" ? (
        <>
          <button className="btn btn-primary h-12 w-full" disabled={busy || !on} onClick={() => void run(() => api.courierPickup(d.id))}>Saí para entrega</button>
          {!on && <p className="text-center text-xs text-muted-foreground">Inicie o turno para sair com a entrega.</p>}
        </>
      ) : !asking ? (
        <button className="btn btn-dark h-12 w-full" onClick={() => setAsking(true)}><Check size={16} /> Entreguei</button>
      ) : (
        <form className="space-y-2 rounded-xl border border-border p-3" onSubmit={(e) => { e.preventDefault(); void confirm(); }}>
          <label className="block">
            <span className="flex items-center gap-1.5 text-sm font-medium"><KeyRound size={15} className="text-primary-ink" /> Código de confirmação</span>
            <span className="block text-xs text-muted-foreground">Peça ao cliente os 4 números que aparecem no link de acompanhamento do pedido.</span>
            <input className="input mt-2 h-14 text-center font-mono text-2xl tracking-[0.5em]" inputMode="numeric" autoComplete="one-time-code" maxLength={4}
              value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))} autoFocus aria-invalid={wrong} />
          </label>
          {wrong && <p className="text-sm text-destructive" role="alert">Código incorreto. Confira com o cliente e tente de novo.</p>}
          <div className="grid grid-cols-[1fr_2fr] gap-2">
            <button type="button" className="btn btn-ghost" onClick={() => { setAsking(false); setCode(""); setWrong(false); }}>Voltar</button>
            <button className="btn btn-dark" disabled={busy || code.length !== 4}>Confirmar entrega</button>
          </div>
        </form>
      )}
    </li>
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
