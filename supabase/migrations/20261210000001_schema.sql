-- =====================================================================
-- Cardápio Digital Food Scalle — esquema multi-restaurante (SaaS)
-- Cada linha de negócio carrega restaurant_id; o isolamento é feito por RLS
-- (ver 20261210000002_rls.sql). Valores monetários sempre em centavos (int).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Tipos ----------
create type public.member_role   as enum ('owner', 'manager', 'waiter', 'kitchen', 'cashier');
create type public.sales_channel as enum ('salao', 'ifood', '99food', 'outro');
create type public.order_status  as enum ('recebido', 'em_preparo', 'pronto', 'entregue', 'cancelado');
create type public.print_sector  as enum ('cozinha', 'bar', 'caixa');
create type public.print_status  as enum ('pendente', 'imprimindo', 'impresso', 'falhou');

-- ---------- Plataforma (agência) ----------
-- Usuários da agência que administram todos os restaurantes.
create table public.platform_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- ---------- Restaurantes ----------
create table public.restaurants (
  id                       uuid primary key default gen_random_uuid(),
  slug                     text not null unique check (slug ~ '^[a-z0-9-]{3,60}$'),
  name                     text not null,
  logo_url                 text,
  cover_url                text,
  primary_color            text not null default '#ff6608',
  timezone                 text not null default 'America/Sao_Paulo',
  default_commission_pct   numeric(5,2) not null default 8 check (default_commission_pct between 0 and 100),
  service_fee_pct          numeric(5,2) not null default 0 check (service_fee_pct between 0 and 100),
  meta_pixel_id            text,
  ai_enabled               boolean not null default true,
  ai_persona               text,           -- tom de voz do assistente (opcional)
  active                   boolean not null default true,
  created_at               timestamptz not null default now()
);

-- Quem acessa o painel de cada restaurante e com qual papel.
create table public.restaurant_members (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  user_id       uuid not null references auth.users(id) on delete cascade,
  role          public.member_role not null,
  created_at    timestamptz not null default now(),
  primary key (restaurant_id, user_id)
);
create index on public.restaurant_members (user_id);

-- Equipe operacional (garçons etc.). Garçom não precisa ter login.
create table public.staff (
  id             uuid primary key default gen_random_uuid(),
  restaurant_id  uuid not null references public.restaurants(id) on delete cascade,
  user_id        uuid references auth.users(id) on delete set null,
  name           text not null,
  role           public.member_role not null default 'waiter',
  commission_pct numeric(5,2) check (commission_pct between 0 and 100), -- null = usa o padrão do restaurante
  active         boolean not null default true,
  created_at     timestamptz not null default now()
);
create index on public.staff (restaurant_id);

-- Mesas: o QR Code aponta para /m/<qr_token>
create table public.dining_tables (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  label         text not null,
  qr_token      text not null unique default encode(gen_random_bytes(9), 'hex'),
  waiter_id     uuid references public.staff(id) on delete set null,
  seats         int  not null default 4 check (seats > 0),
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  unique (restaurant_id, label)
);

-- ---------- Cardápio ----------
create table public.categories (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name          text not null,
  icon          text,
  position      int  not null default 0,
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);
create index on public.categories (restaurant_id, position);

create table public.products (
  id             uuid primary key default gen_random_uuid(),
  restaurant_id  uuid not null references public.restaurants(id) on delete cascade,
  category_id    uuid not null references public.categories(id) on delete restrict,
  name           text not null,
  description    text,
  ingredients    text[] not null default '{}',
  allergens      text[] not null default '{}',
  tags           text[] not null default '{}',    -- ex.: vegetariano, picante, sem-gluten
  price_cents    int  not null check (price_cents >= 0),
  serves         int  not null default 1 check (serves > 0),
  prep_time_min  int  check (prep_time_min between 0 and 600),
  image_url      text,
  video_url      text,
  print_sector   public.print_sector not null default 'cozinha',
  featured       boolean not null default false,
  available      boolean not null default true,   -- esgotado hoje = false
  active         boolean not null default true,
  position       int  not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index on public.products (restaurant_id, category_id, position);

-- ---------- Comandas e pedidos ----------
-- Comanda (conta) da mesa: agrupa pedidos até o fechamento no caixa.
create table public.tabs (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  table_id      uuid not null references public.dining_tables(id) on delete restrict,
  waiter_id     uuid references public.staff(id) on delete set null,
  people_count  int  check (people_count between 1 and 100),
  opened_at     timestamptz not null default now(),
  closed_at     timestamptz,
  closed_by     uuid references auth.users(id),
  payment_note  text
);
create unique index tabs_one_open_per_table on public.tabs (table_id) where closed_at is null;
create index on public.tabs (restaurant_id, opened_at);

create table public.orders (
  id             uuid primary key default gen_random_uuid(),
  restaurant_id  uuid not null references public.restaurants(id) on delete cascade,
  tab_id         uuid references public.tabs(id) on delete set null,
  table_id       uuid references public.dining_tables(id) on delete set null,
  waiter_id      uuid references public.staff(id) on delete set null,
  channel        public.sales_channel not null default 'salao',
  status         public.order_status  not null default 'recebido',
  public_token   text not null unique default encode(gen_random_bytes(12), 'hex'),
  short_code     text not null,
  customer_name  text,
  notes          text,
  subtotal_cents int  not null default 0 check (subtotal_cents >= 0),
  -- rastreio de tráfego pago
  utm_source text, utm_medium text, utm_campaign text, utm_content text, utm_term text,
  fbclid text, fbp text, fbc text, client_user_agent text,
  capi_sent_at   timestamptz,
  created_at     timestamptz not null default now(),
  status_changed_at timestamptz not null default now(),
  ready_at       timestamptz,
  delivered_at   timestamptz,
  cancelled_reason text
);
create index on public.orders (restaurant_id, created_at);
create index on public.orders (restaurant_id, status);
create index on public.orders (tab_id);

create table public.order_items (
  id               uuid primary key default gen_random_uuid(),
  order_id         uuid not null references public.orders(id) on delete cascade,
  restaurant_id    uuid not null references public.restaurants(id) on delete cascade,
  product_id       uuid references public.products(id) on delete set null,
  name_snapshot    text not null,
  unit_price_cents int  not null check (unit_price_cents >= 0),
  quantity         int  not null check (quantity between 1 and 99),
  notes            text,
  print_sector     public.print_sector not null default 'cozinha'
);
create index on public.order_items (order_id);
create index on public.order_items (restaurant_id, product_id);

-- ---------- Vendas de iFood / 99Food (importação ou lançamento) ----------
create table public.external_orders (
  id             uuid primary key default gen_random_uuid(),
  restaurant_id  uuid not null references public.restaurants(id) on delete cascade,
  channel        public.sales_channel not null check (channel <> 'salao'),
  external_id    text,                       -- id do pedido na plataforma (dedupe)
  ordered_at     timestamptz not null,
  gross_cents    int not null check (gross_cents >= 0),
  fees_cents     int not null default 0 check (fees_cents >= 0),  -- comissão da plataforma
  orders_count   int not null default 1 check (orders_count >= 1), -- >1 quando é lançamento diário agregado
  source         text not null default 'manual', -- manual | csv | api
  imported_by    uuid references auth.users(id),
  created_at     timestamptz not null default now(),
  unique (restaurant_id, channel, external_id)
);
create index on public.external_orders (restaurant_id, ordered_at);

create table public.external_order_items (
  id                uuid primary key default gen_random_uuid(),
  external_order_id uuid not null references public.external_orders(id) on delete cascade,
  restaurant_id     uuid not null references public.restaurants(id) on delete cascade,
  product_id        uuid references public.products(id) on delete set null,
  name              text not null,
  quantity          int  not null check (quantity >= 1),
  total_cents       int  not null default 0 check (total_cents >= 0)
);
create index on public.external_order_items (restaurant_id, product_id);

-- ---------- Impressão ----------
create table public.printers (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name          text not null,
  sector        public.print_sector not null,
  connection    text not null default 'network' check (connection in ('network', 'usb', 'browser')),
  host          text,
  port          int  default 9100,
  paper_width_mm int not null default 80 check (paper_width_mm in (58, 80)),
  copies        int  not null default 1 check (copies between 1 and 5),
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);

-- Agente de impressão instalado no PC do restaurante. Só o hash do token fica no banco.
create table public.print_agents (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name          text not null,
  token_hash    text not null unique,
  last_seen_at  timestamptz,
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);

create table public.print_jobs (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  order_id      uuid references public.orders(id) on delete cascade,
  sector        public.print_sector not null,
  kind          text not null default 'pedido' check (kind in ('pedido', 'conta', 'teste')),
  payload       jsonb not null,
  status        public.print_status not null default 'pendente',
  attempts      int  not null default 0,
  last_error    text,
  claimed_by    uuid references public.print_agents(id) on delete set null,
  claimed_at    timestamptz,
  printed_at    timestamptz,
  created_at    timestamptz not null default now()
);
create index on public.print_jobs (restaurant_id, status, created_at);

-- ---------- Assistente de IA (auditoria e limite de uso) ----------
create table public.ai_usage (
  id            bigint generated always as identity primary key,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  table_id      uuid references public.dining_tables(id) on delete set null,
  input_tokens  int not null default 0,
  output_tokens int not null default 0,
  created_at    timestamptz not null default now()
);
create index on public.ai_usage (table_id, created_at);
