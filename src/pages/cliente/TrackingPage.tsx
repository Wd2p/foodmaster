import { Bike, Check, Clock, Package } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { LiveMap, type MapMarker } from "@/components/LiveMap";
import { Logo } from "@/components/Logo";
import { Spinner } from "@/components/Spinner";
import type { DeliveryTracking, LatLng } from "@/data/types";
import { api } from "@/lib/api";
import { COURIER_COLORS, VEHICLE_LABEL, etaMinutes, fmtDistance, meters } from "@/lib/delivery";
import { FullMessage } from "./MenuPage";

const STEPS = [
  { key: "confirmado", label: "Pedido confirmado", icon: Package },
  { key: "a_caminho", label: "Saiu para entrega", icon: Bike },
  { key: "entregue", label: "Entregue", icon: Check },
] as const;

export default function TrackingPage() {
  const { token = "" } = useParams();
  const [t, setT] = useState<DeliveryTracking | null | undefined>(undefined);

  useEffect(() => {
    const load = () => api.getDeliveryTracking(token).then(setT).catch(() => setT(null));
    void load();
    const i = setInterval(load, 8000);
    return () => clearInterval(i);
  }, [token]);

  const geo = useMemo(() => {
    if (!t) return null;
    const home: LatLng | null = t.restaurant_lat != null && t.restaurant_lng != null ? [t.restaurant_lat, t.restaurant_lng] : null;
    const dest: LatLng | null = t.dest_lat != null && t.dest_lng != null ? [t.dest_lat, t.dest_lng] : null;
    const courier: LatLng | null = t.courier_lat != null && t.courier_lng != null ? [t.courier_lat, t.courier_lng] : null;
    const markers: MapMarker[] = [];
    if (home) markers.push({ id: "home", pos: home, kind: "restaurant", title: t.restaurant });
    if (dest) markers.push({ id: "dest", pos: dest, kind: "dest", color: "#121110", label: "", title: "Você" });
    if (courier) markers.push({ id: "c", pos: courier, kind: "courier", color: COURIER_COLORS[0], label: (t.courier_name ?? "?")[0], title: t.courier_name ?? "" });
    return { home, dest, courier, markers };
  }, [t]);

  if (t === undefined) return <Spinner label="Buscando sua entrega" />;
  if (t === null || !geo) return <FullMessage title="Entrega não encontrada" text="Confira o link recebido ou fale com o restaurante." />;

  const idx = t.status === "entregue" ? 2 : t.status === "a_caminho" ? 1 : 0;
  const eta = geo.courier && geo.dest && t.vehicle ? etaMinutes(geo.courier, geo.dest, t.vehicle) : null;
  const cancelled = t.status === "cancelada";

  return (
    <div className="mx-auto min-h-dvh max-w-lg px-5 pb-16 pt-6">
      <header className="mb-5 flex items-center justify-between"><Logo compact /><span className="font-mono text-sm text-muted-foreground">{t.short_code}</span></header>
      <p className="kicker">{t.restaurant}</p>
      <h1 className="font-display text-3xl font-semibold">
        {cancelled ? "Entrega cancelada" : t.status === "entregue" ? "Pedido entregue" : t.status === "a_caminho" ? "Seu pedido está a caminho" : "Preparando sua entrega"}
      </h1>
      {eta != null && t.status === "a_caminho" && (
        <p className="mt-2 flex items-center gap-2 text-lg"><Clock size={18} className="text-primary-ink" /> Chega em cerca de <b>{eta} min</b>
          <span className="text-sm text-muted-foreground">· {fmtDistance(meters(geo.courier!, geo.dest!))}</span></p>
      )}

      {t.confirm_code && !cancelled && (
        <div className="mt-5 flex items-center justify-between gap-4 rounded-2xl bg-foreground px-5 py-4 text-background">
          <div>
            <p className="text-sm font-semibold">Código de entrega</p>
            <p className="text-xs text-background/70">Informe ao entregador quando ele chegar.</p>
          </div>
          <span className="font-mono text-3xl font-semibold tracking-[0.25em] text-primary">{t.confirm_code}</span>
        </div>
      )}

      {geo.markers.length > 0 && !cancelled && (
        <LiveMap markers={geo.markers} className="mt-5 h-72 border border-border" center={geo.courier ?? geo.dest ?? geo.home}
          fitKey={`${t.status}|${!!geo.courier}`} />
      )}

      {!cancelled && (
        <ol className="mt-6 space-y-4">
          {STEPS.map((s, i) => {
            const Icon = s.icon;
            const done = i <= idx;
            return (
              <li key={s.key} className="flex items-center gap-3">
                <span className={`grid size-9 place-items-center rounded-full ${done ? (i === idx ? "bg-primary text-primary-foreground" : "bg-foreground text-background") : "bg-muted text-muted-foreground"}`}><Icon size={16} /></span>
                <div>
                  <p className={done ? "font-medium" : "text-muted-foreground"}>{s.label}</p>
                  {i === 1 && done && t.courier_name && <p className="text-xs text-muted-foreground">{t.courier_name} · {t.vehicle ? VEHICLE_LABEL[t.vehicle] : ""}</p>}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <p className="mt-8 text-xs text-muted-foreground">Localização do entregador visível só enquanto o pedido está a caminho. Tempo de chegada estimado, pode variar com o trânsito.</p>
    </div>
  );
}
