export type Role = "owner" | "manager" | "waiter" | "kitchen" | "cashier";
export type Channel = "salao" | "ifood" | "99food" | "outro";
export type OrderStatus = "recebido" | "em_preparo" | "pronto" | "entregue" | "cancelado";
export type PrintSector = "cozinha" | "bar" | "caixa";

export interface RestaurantPublic {
  id: string;
  slug: string;
  name: string;
  logo_url: string | null;
  cover_url: string | null;
  primary_color: string;
  meta_pixel_id: string | null;
  ai_enabled: boolean;
  service_fee_pct: number;
}

export interface Category {
  id: string;
  restaurant_id?: string;
  name: string;
  icon: string | null;
  position?: number;
  active?: boolean;
}

export interface Product {
  id: string;
  restaurant_id?: string;
  category_id: string;
  name: string;
  description: string | null;
  ingredients: string[];
  allergens: string[];
  tags: string[];
  price_cents: number;
  serves: number;
  prep_time_min: number | null;
  image_url: string | null;
  video_url: string | null;
  featured: boolean;
  available: boolean;
  active?: boolean;
  position?: number;
  print_sector?: PrintSector;
}

export interface TableMenu {
  restaurant: RestaurantPublic;
  table: { id: string; label: string };
  categories: Category[];
  products: Product[];
}

export interface CartLine {
  product_id: string;
  quantity: number;
  notes?: string;
}

export interface Tracking {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
  fbclid?: string;
  fbp?: string;
  fbc?: string;
  user_agent?: string;
}

export interface PlacedOrder {
  order_id: string;
  public_token: string;
  short_code: string;
  subtotal_cents: number;
  status: OrderStatus;
}

export interface OrderStatusView {
  short_code: string;
  status: OrderStatus;
  status_changed_at: string;
  created_at: string;
  subtotal_cents: number;
  table: string | null;
  restaurant: string;
  items: { name: string; quantity: number; unit_price_cents: number; notes: string | null }[];
  max_prep_time_min: number | null;
}

export interface TableTab {
  tab_id: string | null;
  service_fee_pct?: number;
  subtotal_cents: number;
  items: { name: string; quantity: number; unit_price_cents: number; order_code: string; status: OrderStatus }[];
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AssistantReply {
  reply: string;
  suggested_product_ids: string[];
  split?: import("../../supabase/functions/_shared/split").SplitResult | null;
}

export interface RestaurantSettings {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  cover_url: string | null;
  meta_pixel_id: string | null;
  service_fee_pct: number;
  default_commission_pct: number;
  ai_enabled: boolean;
  lat?: number | null;
  lng?: number | null;
  address?: string | null;
}

export interface TableOverviewOrder {
  code: string;
  status: OrderStatus;
  created_at: string;
  customer_name: string | null;
  notes: string | null;
  items: { name: string; quantity: number; unit_price_cents: number; notes: string | null }[];
}
export interface TableOverview {
  id: string;
  label: string;
  seats: number;
  waiter_name: string | null;
  tab: null | {
    id: string;
    opened_at: string;
    people_count: number | null;
    notes: string | null;
    subtotal_cents: number;
    service_fee_cents: number;
    total_cents: number;
    pending_orders: number;
    orders: TableOverviewOrder[];
  };
}
export interface TablesOverview {
  service_fee_pct: number;
  closed_today: number;
  closed_today_total_cents: number;
  tables: TableOverview[];
}

// ---------- equipe ----------
export interface MyRestaurant {
  id: string;
  name: string;
  slug: string;
  role: Role;
}

export interface StaffOrder {
  id: string;
  short_code: string;
  status: OrderStatus;
  channel: Channel;
  table_label: string | null;
  waiter_id: string | null;
  customer_name: string | null;
  notes: string | null;
  subtotal_cents: number;
  created_at: string;
  status_changed_at: string;
  items: { name_snapshot: string; quantity: number; notes: string | null; print_sector: PrintSector }[];
}

export interface StaffMember {
  id: string;
  name: string;
  role: Role;
  commission_pct: number | null;
  active: boolean;
}

export interface DiningTable {
  id: string;
  label: string;
  qr_token: string;
  waiter_id: string | null;
  seats: number;
  active: boolean;
}

export interface ExternalSale {
  id: string;
  channel: Exclude<Channel, "salao">;
  external_id: string | null;
  ordered_at: string;
  gross_cents: number;
  fees_cents: number;
  orders_count: number;
  source: string;
}

export interface Printer {
  id: string;
  name: string;
  sector: PrintSector;
  connection: "network" | "usb" | "browser";
  host: string | null;
  port: number | null;
  paper_width_mm: 58 | 80;
  copies: number;
  active: boolean;
}

export interface ChannelDay {
  day: string;
  channel: Channel;
  orders: number;
  revenue_cents: number;
}
export interface WaiterCommission {
  waiter_id: string;
  waiter_name: string;
  orders: number;
  revenue_cents: number;
  commission_pct: number;
  commission_cents: number;
}
export interface TopProduct {
  product_id: string | null;
  name: string;
  quantity: number;
  revenue_cents: number;
  salao_qty: number;
  delivery_qty: number;
}

// ----- Entregas -----
export type DeliveryStatus = "aguardando" | "atribuida" | "a_caminho" | "entregue" | "cancelada";
export type Vehicle = "moto" | "bike" | "carro" | "a_pe";
export type LatLng = [number, number];

export interface Courier {
  id: string;
  name: string;
  phone: string | null;
  vehicle: Vehicle;
  active: boolean;
  on_shift: boolean;
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  heading: number | null;
  speed: number | null;
  last_seen_at: string | null;
  has_login: boolean;
  login_email?: string | null;
  trail: LatLng[];
}

export interface Delivery {
  id: string;
  public_token: string;
  short_code: string;
  channel: Channel;
  order_ref: string | null;
  customer_name: string;
  customer_phone: string | null;
  address: string;
  address_notes: string | null;
  dest_lat: number | null;
  dest_lng: number | null;
  total_cents: number;
  payment_note: string | null;
  courier_id: string | null;
  status: DeliveryStatus;
  created_at: string;
  assigned_at: string | null;
  picked_up_at: string | null;
  delivered_at: string | null;
  accepted_at?: string | null;
  confirm_code?: string;
  last_refusal?: { courier_name: string; reason: string | null; at: string } | null;
}

export interface RestaurantPlace {
  name: string;
  lat: number | null;
  lng: number | null;
  address: string | null;
}

export interface DeliveriesOverview {
  restaurant: RestaurantPlace;
  couriers: Courier[];
  deliveries: Delivery[];
}

export type DeliveryInput = Pick<Delivery, "customer_name" | "address" | "channel"> &
  Partial<Pick<Delivery, "id" | "order_ref" | "customer_phone" | "address_notes" | "dest_lat" | "dest_lng" | "total_cents" | "payment_note">>;

export type CourierDelivery = Pick<Delivery, "id" | "short_code" | "status" | "customer_name" | "customer_phone" | "address" | "address_notes" |
  "dest_lat" | "dest_lng" | "total_cents" | "payment_note" | "channel" | "order_ref" | "assigned_at"> & { accepted_at: string | null };

export interface CourierSession {
  courier: { id: string; name: string; on_shift: boolean; vehicle: Vehicle };
  restaurant: RestaurantPlace;
  deliveries: CourierDelivery[];
  today: { delivered: number; total_cents: number };
}

export interface CourierPosition {
  lat: number;
  lng: number;
  accuracy?: number | null;
  heading?: number | null;
  speed?: number | null;
}

export interface DeliveryTracking {
  short_code: string;
  status: DeliveryStatus;
  restaurant: string;
  restaurant_lat: number | null;
  restaurant_lng: number | null;
  dest_lat: number | null;
  dest_lng: number | null;
  courier_name: string | null;
  vehicle: Vehicle | null;
  courier_lat: number | null;
  courier_lng: number | null;
  courier_seen_at: string | null;
  confirm_code: string | null;
  created_at: string;
  picked_up_at: string | null;
  delivered_at: string | null;
}

// ----- Configurações: acessos e conectores -----
export interface Member {
  user_id: string;
  email: string;
  role: Role;
  created_at: string;
}
export interface ConnectorStatus {
  meta_pixel: boolean;
  meta_capi: boolean;
  meta_test_mode: boolean;
  meta_updated_at: string | null;
  meta_last_event_at: string | null;
  print_agents: number;
  print_agent_seen_at: string | null;
}
