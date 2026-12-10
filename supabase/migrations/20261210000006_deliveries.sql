-- Módulo Entregas: entregadores próprios do restaurante, localização ao vivo e rastreio do cliente.
-- LGPD: a localização do entregador só é gravada com o turno ativo; o histórico (rastro) é apagado após 30 dias
-- por purge_delivery_data(); endereço/telefone do cliente ficam visíveis apenas para a equipe do restaurante.

create type public.delivery_status as enum ('aguardando', 'atribuida', 'a_caminho', 'entregue', 'cancelada');

alter table public.restaurants
  add column if not exists lat double precision check (lat between -90 and 90),
  add column if not exists lng double precision check (lng between -180 and 180),
  add column if not exists address text;

create table public.couriers (
  id             uuid primary key default gen_random_uuid(),
  restaurant_id  uuid not null references public.restaurants(id) on delete cascade,
  name           text not null check (length(name) between 1 and 80),
  phone          text,
  vehicle        text not null default 'moto' check (vehicle in ('moto', 'bike', 'carro', 'a_pe')),
  active         boolean not null default true,
  on_shift       boolean not null default false,
  last_lat       double precision,
  last_lng       double precision,
  last_accuracy  real,
  last_heading   real,
  last_speed     real,             -- m/s
  last_seen_at   timestamptz,
  created_at     timestamptz not null default now()
);
create index on public.couriers (restaurant_id);

-- Token do app do entregador fica separado (sem grants), para nunca vazar por select/realtime.
create table public.courier_tokens (
  courier_id  uuid primary key references public.couriers(id) on delete cascade,
  token_hash  text not null unique,
  created_at  timestamptz not null default now()
);

create table public.deliveries (
  id              uuid primary key default gen_random_uuid(),
  restaurant_id   uuid not null references public.restaurants(id) on delete cascade,
  public_token    text not null unique default encode(gen_random_bytes(16), 'hex'),
  short_code      text not null,
  channel         public.sales_channel not null default 'outro',
  order_ref       text,                   -- nº do pedido no iFood/99Food/WhatsApp
  customer_name   text not null check (length(customer_name) between 1 and 80),
  customer_phone  text,
  address         text not null check (length(address) between 3 and 300),
  address_notes   text,
  dest_lat        double precision check (dest_lat between -90 and 90),
  dest_lng        double precision check (dest_lng between -180 and 180),
  total_cents     int not null default 0 check (total_cents >= 0),
  payment_note    text,                   -- ex.: "cobrar R$ 50 em dinheiro, troco p/ 100"
  courier_id      uuid references public.couriers(id) on delete set null,
  status          public.delivery_status not null default 'aguardando',
  created_at      timestamptz not null default now(),
  assigned_at     timestamptz,
  picked_up_at    timestamptz,
  delivered_at    timestamptz,
  created_by      uuid references auth.users(id)
);
create index on public.deliveries (restaurant_id, created_at desc);
create index on public.deliveries (courier_id) where status in ('atribuida', 'a_caminho');

create table public.courier_positions (
  id           bigint generated always as identity primary key,
  courier_id   uuid not null references public.couriers(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  lat          double precision not null,
  lng          double precision not null,
  accuracy     real,
  recorded_at  timestamptz not null default now()
);
create index on public.courier_positions (courier_id, recorded_at desc);

-- ---------- RLS ----------
alter table public.couriers enable row level security;
alter table public.courier_tokens enable row level security;
alter table public.deliveries enable row level security;
alter table public.courier_positions enable row level security;

create policy couriers_read on public.couriers for select to authenticated using (public.is_member(restaurant_id));
create policy couriers_write on public.couriers for all to authenticated
  using (public.is_manager(restaurant_id)) with check (public.is_manager(restaurant_id));
create policy deliveries_read on public.deliveries for select to authenticated
  using (public.has_role(restaurant_id, array['owner','manager','cashier']::public.member_role[]));
create policy positions_read on public.courier_positions for select to authenticated
  using (public.has_role(restaurant_id, array['owner','manager','cashier']::public.member_role[]));

grant select on public.couriers, public.deliveries, public.courier_positions to authenticated;
grant insert, update, delete on public.couriers to authenticated;
revoke all on public.courier_tokens from anon, authenticated;
-- deliveries só mudam por RPC (regras de status)

-- ---------- Funções da equipe ----------
create or replace function public._can_dispatch(p_restaurant uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_role(p_restaurant, array['owner','manager','cashier']::public.member_role[])
$$;

create or replace function public.create_courier_link(p_courier uuid)
returns text language plpgsql security definer set search_path = public as $$
declare rid uuid; v_token text := 'fme_' || encode(gen_random_bytes(20), 'hex');
begin
  select restaurant_id into rid from public.couriers where id = p_courier;
  if rid is null or not public.is_manager(rid) then raise exception 'SEM_PERMISSAO' using errcode = '42501'; end if;
  insert into public.courier_tokens (courier_id, token_hash) values (p_courier, encode(digest(v_token, 'sha256'), 'hex'))
  on conflict (courier_id) do update set token_hash = excluded.token_hash, created_at = now(); -- gerar de novo invalida o link antigo
  return v_token; -- exibido uma única vez
end $$;

create or replace function public.save_delivery(p_restaurant uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; v_code text; tz text;
begin
  if not public._can_dispatch(p_restaurant) then raise exception 'SEM_PERMISSAO' using errcode = '42501'; end if;
  if v_id is null then
    select timezone into tz from public.restaurants where id = p_restaurant;
    perform pg_advisory_xact_lock(hashtext('delivery_code' || p_restaurant::text));
    select 'E' || lpad((count(*) + 1)::text, 3, '0') into v_code from public.deliveries
     where restaurant_id = p_restaurant and (created_at at time zone tz)::date = (now() at time zone tz)::date;
    insert into public.deliveries (restaurant_id, short_code, channel, order_ref, customer_name, customer_phone, address, address_notes,
                                   dest_lat, dest_lng, total_cents, payment_note, created_by)
    values (p_restaurant, v_code, coalesce(nullif(p->>'channel', '')::public.sales_channel, 'outro'), left(p->>'order_ref', 40),
            left(trim(p->>'customer_name'), 80), left(p->>'customer_phone', 30), left(trim(p->>'address'), 300), left(p->>'address_notes', 200),
            (p->>'dest_lat')::double precision, (p->>'dest_lng')::double precision,
            greatest(coalesce((p->>'total_cents')::int, 0), 0), left(p->>'payment_note', 200), auth.uid())
    returning id into v_id;
  else
    update public.deliveries set
      channel = coalesce(nullif(p->>'channel', '')::public.sales_channel, channel), order_ref = left(p->>'order_ref', 40),
      customer_name = left(trim(p->>'customer_name'), 80), customer_phone = left(p->>'customer_phone', 30),
      address = left(trim(p->>'address'), 300), address_notes = left(p->>'address_notes', 200),
      dest_lat = (p->>'dest_lat')::double precision, dest_lng = (p->>'dest_lng')::double precision,
      total_cents = greatest(coalesce((p->>'total_cents')::int, 0), 0), payment_note = left(p->>'payment_note', 200)
    where id = v_id and restaurant_id = p_restaurant and status in ('aguardando', 'atribuida');
    if not found then raise exception 'ENTREGA_NAO_EDITAVEL' using errcode = 'P0001'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.assign_delivery(p_delivery uuid, p_courier uuid)
returns void language plpgsql security definer set search_path = public as $$
declare d public.deliveries;
begin
  select * into d from public.deliveries where id = p_delivery for update;
  if d.id is null or not public._can_dispatch(d.restaurant_id) then raise exception 'SEM_PERMISSAO' using errcode = '42501'; end if;
  if d.status not in ('aguardando', 'atribuida') then raise exception 'ENTREGA_JA_SAIU' using errcode = 'P0001'; end if;
  if p_courier is not null and not exists (select 1 from public.couriers where id = p_courier and restaurant_id = d.restaurant_id and active) then
    raise exception 'ENTREGADOR_INVALIDO' using errcode = 'P0001';
  end if;
  update public.deliveries set courier_id = p_courier,
    status = case when p_courier is null then 'aguardando' else 'atribuida' end::public.delivery_status,
    assigned_at = case when p_courier is null then null else now() end
  where id = p_delivery;
end $$;

-- A equipe também pode marcar saída/entrega/cancelamento (ex.: entregador sem bateria).
create or replace function public.set_delivery_status(p_delivery uuid, p_status public.delivery_status)
returns void language plpgsql security definer set search_path = public as $$
declare d public.deliveries;
begin
  select * into d from public.deliveries where id = p_delivery for update;
  if d.id is null or not public._can_dispatch(d.restaurant_id) then raise exception 'SEM_PERMISSAO' using errcode = '42501'; end if;
  perform public._apply_delivery_status(d, p_status);
end $$;

create or replace function public._apply_delivery_status(d public.deliveries, p_status public.delivery_status)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (
       (d.status = 'atribuida' and p_status = 'a_caminho')
    or (d.status = 'a_caminho' and p_status = 'entregue')
    or (d.status in ('aguardando', 'atribuida', 'a_caminho') and p_status = 'cancelada')
  ) then raise exception 'TRANSICAO_INVALIDA' using errcode = 'P0001'; end if;
  update public.deliveries set status = p_status,
    picked_up_at = case when p_status = 'a_caminho' then now() else picked_up_at end,
    delivered_at = case when p_status = 'entregue' then now() else delivered_at end
  where id = d.id;
end $$;

-- Painel: entregadores (posição atual + rastro da última meia hora) e entregas do dia.
create or replace function public.deliveries_overview(p_restaurant uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r public.restaurants;
begin
  if not public._can_dispatch(p_restaurant) then raise exception 'SEM_PERMISSAO' using errcode = '42501'; end if;
  select * into r from public.restaurants where id = p_restaurant;
  return jsonb_build_object(
    'restaurant', jsonb_build_object('name', r.name, 'lat', r.lat, 'lng', r.lng, 'address', r.address),
    'couriers', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name, 'phone', c.phone, 'vehicle', c.vehicle, 'active', c.active, 'on_shift', c.on_shift,
        'lat', c.last_lat, 'lng', c.last_lng, 'accuracy', c.last_accuracy, 'heading', c.last_heading, 'speed', c.last_speed,
        'last_seen_at', c.last_seen_at,
        'has_link', exists (select 1 from public.courier_tokens t where t.courier_id = c.id),
        'trail', (select coalesce(jsonb_agg(jsonb_build_array(p.lat, p.lng) order by p.recorded_at), '[]'::jsonb)
                    from public.courier_positions p where p.courier_id = c.id and p.recorded_at > now() - interval '30 minutes')
      ) order by c.name), '[]'::jsonb) from public.couriers c where c.restaurant_id = p_restaurant and c.active),
    'deliveries', (select coalesce(jsonb_agg(to_jsonb(d) - 'restaurant_id' - 'created_by' order by d.created_at desc), '[]'::jsonb)
      from public.deliveries d
      where d.restaurant_id = p_restaurant
        and (d.status in ('aguardando', 'atribuida', 'a_caminho')
             or (d.created_at at time zone r.timezone)::date = (now() at time zone r.timezone)::date))
  );
end $$;

-- ---------- App do entregador (sem login, por link com token) ----------
create or replace function public._courier_from_token(p_token text)
returns public.couriers language plpgsql security definer set search_path = public as $$
declare c public.couriers;
begin
  select c2.* into c from public.courier_tokens t join public.couriers c2 on c2.id = t.courier_id
   where t.token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex') and c2.active;
  if not found then raise exception 'LINK_INVALIDO' using errcode = '28000'; end if;
  return c;
end $$;

create or replace function public.courier_session(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c public.couriers; r public.restaurants;
begin
  c := public._courier_from_token(p_token);
  select * into r from public.restaurants where id = c.restaurant_id;
  return jsonb_build_object(
    'courier', jsonb_build_object('id', c.id, 'name', c.name, 'on_shift', c.on_shift, 'vehicle', c.vehicle),
    'restaurant', jsonb_build_object('name', r.name, 'lat', r.lat, 'lng', r.lng, 'address', r.address),
    'deliveries', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', d.id, 'short_code', d.short_code, 'status', d.status, 'customer_name', d.customer_name, 'customer_phone', d.customer_phone,
        'address', d.address, 'address_notes', d.address_notes, 'dest_lat', d.dest_lat, 'dest_lng', d.dest_lng,
        'total_cents', d.total_cents, 'payment_note', d.payment_note, 'channel', d.channel, 'order_ref', d.order_ref
      ) order by d.assigned_at), '[]'::jsonb)
      from public.deliveries d where d.courier_id = c.id and d.status in ('atribuida', 'a_caminho'))
  );
end $$;

create or replace function public.courier_set_shift(p_token text, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
declare c public.couriers;
begin
  c := public._courier_from_token(p_token);
  update public.couriers set on_shift = p_on,
    last_lat = case when p_on then last_lat end, last_lng = case when p_on then last_lng end,
    last_seen_at = case when p_on then last_seen_at end
  where id = c.id;
end $$;

-- Recebe a posição do celular. Ignora se o turno estiver desligado (LGPD) e limita a frequência.
create or replace function public.courier_ping(p_token text, p_lat double precision, p_lng double precision,
                                               p_accuracy real default null, p_heading real default null, p_speed real default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare c public.couriers; v_last timestamptz;
begin
  c := public._courier_from_token(p_token);
  if not c.on_shift then return false; end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'POSICAO_INVALIDA' using errcode = '22023';
  end if;
  if c.last_seen_at is not null and c.last_seen_at > now() - interval '3 seconds' then return false; end if;
  update public.couriers set last_lat = p_lat, last_lng = p_lng, last_accuracy = p_accuracy,
    last_heading = p_heading, last_speed = case when p_speed >= 0 then p_speed end, last_seen_at = now()
  where id = c.id;
  select max(recorded_at) into v_last from public.courier_positions where courier_id = c.id;
  if v_last is null or v_last < now() - interval '15 seconds' then
    insert into public.courier_positions (courier_id, restaurant_id, lat, lng, accuracy) values (c.id, c.restaurant_id, p_lat, p_lng, p_accuracy);
  end if;
  return true;
end $$;

create or replace function public.courier_update_delivery(p_token text, p_delivery uuid, p_status public.delivery_status)
returns void language plpgsql security definer set search_path = public as $$
declare c public.couriers; d public.deliveries;
begin
  c := public._courier_from_token(p_token);
  select * into d from public.deliveries where id = p_delivery and courier_id = c.id for update;
  if d.id is null then raise exception 'ENTREGA_INVALIDA' using errcode = 'P0002'; end if;
  if p_status not in ('a_caminho', 'entregue') then raise exception 'TRANSICAO_INVALIDA' using errcode = 'P0001'; end if;
  perform public._apply_delivery_status(d, p_status);
end $$;

-- ---------- Rastreio do cliente ----------
-- Mostra a posição do entregador só enquanto a entrega está a caminho; sem telefone/sobrenome do entregador.
create or replace function public.get_delivery_tracking(p_public_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare d public.deliveries; c public.couriers; r public.restaurants; v_show boolean;
begin
  select * into d from public.deliveries where public_token = p_public_token;
  if d.id is null then raise exception 'NAO_ENCONTRADO' using errcode = 'P0002'; end if;
  select * into r from public.restaurants where id = d.restaurant_id;
  select * into c from public.couriers where id = d.courier_id;
  v_show := d.status = 'a_caminho' and c.last_seen_at > now() - interval '2 minutes';
  return jsonb_build_object(
    'short_code', d.short_code, 'status', d.status, 'restaurant', r.name,
    'restaurant_lat', r.lat, 'restaurant_lng', r.lng,
    'dest_lat', d.dest_lat, 'dest_lng', d.dest_lng,
    'courier_name', split_part(c.name, ' ', 1), 'vehicle', c.vehicle,
    'courier_lat', case when v_show then c.last_lat end, 'courier_lng', case when v_show then c.last_lng end,
    'courier_seen_at', case when v_show then c.last_seen_at end,
    'created_at', d.created_at, 'picked_up_at', d.picked_up_at, 'delivered_at', d.delivered_at
  );
end $$;

-- ---------- Retenção (LGPD) ----------
create or replace function public.purge_delivery_data()
returns void language sql security definer set search_path = public as $$
  delete from public.courier_positions where recorded_at < now() - interval '30 days';
  update public.deliveries set customer_phone = null, address_notes = null
   where coalesce(delivered_at, created_at) < now() - interval '90 days' and customer_phone is not null;
$$;

-- ---------- Permissões ----------
revoke execute on function public._can_dispatch(uuid), public.create_courier_link(uuid), public.save_delivery(uuid, jsonb),
  public.assign_delivery(uuid, uuid), public.set_delivery_status(uuid, public.delivery_status),
  public._apply_delivery_status(public.deliveries, public.delivery_status), public.deliveries_overview(uuid),
  public._courier_from_token(text), public.courier_session(text), public.courier_set_shift(text, boolean),
  public.courier_ping(text, double precision, double precision, real, real, real),
  public.courier_update_delivery(text, uuid, public.delivery_status), public.get_delivery_tracking(text),
  public.purge_delivery_data() from public;
grant execute on function public.create_courier_link(uuid), public.save_delivery(uuid, jsonb), public.assign_delivery(uuid, uuid),
  public.set_delivery_status(uuid, public.delivery_status), public.deliveries_overview(uuid) to authenticated;
grant execute on function public.courier_session(text), public.courier_set_shift(text, boolean),
  public.courier_ping(text, double precision, double precision, real, real, real),
  public.courier_update_delivery(text, uuid, public.delivery_status), public.get_delivery_tracking(text) to anon, authenticated;
grant execute on all functions in schema public to service_role;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.couriers, public.deliveries;
  end if;
  -- agenda a limpeza diária se o pg_cron estiver habilitado
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('food-master-purge-delivery', '17 4 * * *', 'select public.purge_delivery_data()');
  end if;
end $$;
