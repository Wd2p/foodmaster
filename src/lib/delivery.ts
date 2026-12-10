import type { Courier, Delivery, DeliveryStatus, LatLng, Vehicle } from "@/data/types";

// Cor fixa por entregador, na ordem do cadastro (nunca muda quando outro entra/sai do turno).
// Paleta validada para fundo claro; o laranja da marca fica reservado ao restaurante/ações.
export const COURIER_COLORS = ["#1f6fd1", "#7c4dda", "#a87d00", "#0f766e", "#be185d", "#4d7c0f"];
export const courierColor = (all: { id: string }[], id: string | null) => {
  const i = all.findIndex((c) => c.id === id);
  return i < 0 ? "#57534e" : COURIER_COLORS[i % COURIER_COLORS.length];
};
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");

export const VEHICLE_LABEL: Record<Vehicle, string> = { moto: "Moto", bike: "Bike", carro: "Carro", a_pe: "A pé" };
const AVG_KMH: Record<Vehicle, number> = { moto: 22, bike: 13, carro: 18, a_pe: 4.5 };

export const DELIVERY_STATUS_LABEL: Record<DeliveryStatus, string> = {
  aguardando: "Sem entregador", atribuida: "Aguardando saída", a_caminho: "A caminho", entregue: "Entregue", cancelada: "Cancelada",
};

export function meters(a: LatLng, b: LatLng) {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (b[0] - a[0]) * r, dLng = (b[1] - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export const fmtDistance = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace(".", ",")} km`);

/** Estimativa simples: distância em linha reta × 1,35 (ruas) na velocidade média do veículo. Não é rota real. */
export function etaMinutes(from: LatLng, to: LatLng, vehicle: Vehicle) {
  const km = (meters(from, to) * 1.35) / 1000;
  return Math.max(1, Math.round((km / AVG_KMH[vehicle]) * 60));
}

export type CourierState = "em_rota" | "a_retirar" | "disponivel" | "sem_sinal" | "fora";
export const COURIER_STATE_LABEL: Record<CourierState, string> = {
  em_rota: "Em rota", a_retirar: "Retirando pedido", disponivel: "Disponível", sem_sinal: "Sem sinal", fora: "Fora do turno",
};

export function courierState(c: Courier, deliveries: Delivery[]): CourierState {
  if (!c.on_shift) return "fora";
  if (!c.last_seen_at || Date.now() - new Date(c.last_seen_at).getTime() > 120000) return "sem_sinal";
  const mine = deliveries.filter((d) => d.courier_id === c.id);
  if (mine.some((d) => d.status === "a_caminho")) return "em_rota";
  if (mine.some((d) => d.status === "atribuida")) return "a_retirar";
  return "disponivel";
}

export const mapsLink = (d: { dest_lat: number | null; dest_lng: number | null; address: string }) =>
  d.dest_lat != null && d.dest_lng != null
    ? `https://www.google.com/maps/dir/?api=1&destination=${d.dest_lat},${d.dest_lng}`
    : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(d.address)}`;

export const trackingUrl = (token: string) => `${location.origin}/entrega/${token}`;
export const courierAppUrl = (token: string) => `${location.origin}/entregador/${token}`;
