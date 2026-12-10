-- App do entregador v2: login próprio (sem link), aceitar/recusar entrega e código de confirmação.
-- O entregador NÃO vira membro do restaurante (não enxerga pedidos, mesas nem clientes de outras entregas):
-- ele é reconhecido pelo vínculo couriers.user_id e só acessa as próprias entregas pelas funções abaixo.

-- 1) Sai o acesso por link
drop function if exists public.courier_session(text);
drop function if exists public.courier_set_shift(text, boolean);
drop function if exists public.courier_ping(text, double precision, double precision, real, real, real);
drop function if exists public.courier_update_delivery(text, uuid, public.delivery_status);
drop function if exists public.create_courier_link(uuid);
drop function if exists public._courier_from_token(text);
drop table if exists public.courier_tokens;

-- 2) Vínculo com o usuário e campos novos
alter table public.couriers
  add column if not exists user_id uuid unique references auth.users(id) on delete set null,
  add column if not exists login_email text;

alter table public.deliveries
  add column if not exists accepted_at timestamptz,
  add column if not exists confirm_code text not null
    default lpad(((('x' || encode(gen_random_bytes(2), 'hex'))::bit(16)::int) % 10000)::text, 4, '0'),
  add column if not exists confirm_attempts int not null default 0,
  add column if not exists last_refusal jsonb;   -- {courier_name, reason, at}

-- 3) Atribuir de novo zera o aceite (e mantém a última recusa visível para quem despacha)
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
    assigned_at = case when p_courier is null then null else now() end,
    accepted_at = null
  where id = p_delivery;
end $$;

-- 4) Painel: has_login no lugar de has_link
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
        'last_seen_at', c.last_seen_at, 'has_login', c.user_id is not null, 'login_email', c.login_email,
        'trail', (select coalesce(jsonb_agg(jsonb_build_array(p.lat, p.lng) order by p.recorded_at), '[]'::jsonb)
                    from public.courier_positions p where p.courier_id = c.id and p.recorded_at > now() - interval '30 minutes')
      ) order by c.name), '[]'::jsonb) from public.couriers c where c.restaurant_id = p_restaurant and c.active),
    'deliveries', (select coalesce(jsonb_agg(to_jsonb(d) - 'restaurant_id' - 'created_by' - 'confirm_attempts' order by d.created_at desc), '[]'::jsonb)
      from public.deliveries d
      where d.restaurant_id = p_restaurant
        and (d.status in ('aguardando', 'atribuida', 'a_caminho')
             or (d.created_at at time zone r.timezone)::date = (now() at time zone r.timezone)::date))
  );
end $$;

-- Gestor remove o acesso de um entregador (ex.: saiu da empresa)
create or replace function public.unlink_courier_login(p_courier uuid)
returns void language plpgsql security definer set search_path = public as $$
declare c public.couriers;
begin
  select * into c from public.couriers where id = p_courier;
  if c.id is null or not public.is_manager(c.restaurant_id) then raise exception 'SEM_PERMISSAO' using errcode = '42501'; end if;
  update public.couriers set user_id = null, login_email = null, on_shift = false,
    last_lat = null, last_lng = null, last_seen_at = null where id = c.id;
end $$;

-- 5) App do entregador (logado)
create or replace function public._my_courier()
returns public.couriers language plpgsql stable security definer set search_path = public as $$
declare c public.couriers;
begin
  select * into c from public.couriers where user_id = auth.uid() and active;
  if not found then raise exception 'NAO_E_ENTREGADOR' using errcode = '42501'; end if;
  return c;
end $$;

create or replace function public.courier_me()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c public.couriers; r public.restaurants;
begin
  c := public._my_courier();
  select * into r from public.restaurants where id = c.restaurant_id;
  return jsonb_build_object(
    'courier', jsonb_build_object('id', c.id, 'name', c.name, 'on_shift', c.on_shift, 'vehicle', c.vehicle),
    'restaurant', jsonb_build_object('name', r.name, 'lat', r.lat, 'lng', r.lng, 'address', r.address),
    'deliveries', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', d.id, 'short_code', d.short_code, 'status', d.status, 'accepted_at', d.accepted_at,
        'customer_name', d.customer_name,
        -- telefone e endereço completos só depois de aceitar
        'customer_phone', case when d.accepted_at is not null then d.customer_phone end,
        'address', d.address, 'address_notes', case when d.accepted_at is not null then d.address_notes end,
        'dest_lat', d.dest_lat, 'dest_lng', d.dest_lng,
        'total_cents', d.total_cents, 'payment_note', d.payment_note, 'channel', d.channel, 'order_ref', d.order_ref,
        'assigned_at', d.assigned_at
      ) order by d.assigned_at), '[]'::jsonb)
      from public.deliveries d where d.courier_id = c.id and d.status in ('atribuida', 'a_caminho')),
    'today', (select jsonb_build_object('delivered', count(*), 'total_cents', coalesce(sum(d.total_cents), 0))
      from public.deliveries d where d.courier_id = c.id and d.status = 'entregue'
       and (d.delivered_at at time zone r.timezone)::date = (now() at time zone r.timezone)::date)
  );
end $$;

create or replace function public.courier_me_set_shift(p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
declare c public.couriers;
begin
  c := public._my_courier();
  update public.couriers set on_shift = p_on,
    last_lat = case when p_on then last_lat end, last_lng = case when p_on then last_lng end,
    last_seen_at = case when p_on then last_seen_at end
  where id = c.id;
end $$;

create or replace function public.courier_me_ping(p_lat double precision, p_lng double precision,
                                                  p_accuracy real default null, p_heading real default null, p_speed real default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare c public.couriers; v_last timestamptz;
begin
  c := public._my_courier();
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

-- Aceitar ou recusar. Recusar devolve a entrega para "aguardando" e registra o motivo para quem despacha.
create or replace function public.courier_me_respond(p_delivery uuid, p_accept boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare c public.couriers; d public.deliveries;
begin
  c := public._my_courier();
  select * into d from public.deliveries where id = p_delivery and courier_id = c.id for update;
  if d.id is null then raise exception 'ENTREGA_INVALIDA' using errcode = 'P0002'; end if;
  if d.status <> 'atribuida' or d.accepted_at is not null then raise exception 'TRANSICAO_INVALIDA' using errcode = 'P0001'; end if;
  if p_accept then
    update public.deliveries set accepted_at = now() where id = d.id;
  else
    update public.deliveries set courier_id = null, status = 'aguardando', assigned_at = null, accepted_at = null,
      last_refusal = jsonb_build_object('courier_name', c.name, 'reason', left(nullif(trim(p_reason), ''), 120), 'at', now())
    where id = d.id;
  end if;
end $$;

create or replace function public.courier_me_pickup(p_delivery uuid)
returns void language plpgsql security definer set search_path = public as $$
declare c public.couriers; d public.deliveries;
begin
  c := public._my_courier();
  select * into d from public.deliveries where id = p_delivery and courier_id = c.id for update;
  if d.id is null then raise exception 'ENTREGA_INVALIDA' using errcode = 'P0002'; end if;
  if d.accepted_at is null then raise exception 'ACEITE_PENDENTE' using errcode = 'P0001'; end if;
  perform public._apply_delivery_status(d, 'a_caminho');
end $$;

-- Finaliza só com o código de 4 dígitos que o cliente vê no link de acompanhamento. 5 tentativas.
create or replace function public.courier_me_deliver(p_delivery uuid, p_code text)
returns void language plpgsql security definer set search_path = public as $$
declare c public.couriers; d public.deliveries;
begin
  c := public._my_courier();
  select * into d from public.deliveries where id = p_delivery and courier_id = c.id for update;
  if d.id is null then raise exception 'ENTREGA_INVALIDA' using errcode = 'P0002'; end if;
  if d.status <> 'a_caminho' then raise exception 'TRANSICAO_INVALIDA' using errcode = 'P0001'; end if;
  if d.confirm_attempts >= 5 then raise exception 'CODIGO_BLOQUEADO' using errcode = 'P0001'; end if;
  if coalesce(trim(p_code), '') <> d.confirm_code then
    update public.deliveries set confirm_attempts = confirm_attempts + 1 where id = d.id;
    return; -- a chamada não falha para gravar a tentativa; o app confere o status depois
  end if;
  perform public._apply_delivery_status(d, 'entregue');
end $$;

-- 6) Rastreio do cliente: mostra o código enquanto a entrega não foi concluída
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
    'confirm_code', case when d.status in ('aguardando', 'atribuida', 'a_caminho') then d.confirm_code end,
    'created_at', d.created_at, 'picked_up_at', d.picked_up_at, 'delivered_at', d.delivered_at
  );
end $$;

revoke execute on function public.unlink_courier_login(uuid), public._my_courier(), public.courier_me(), public.courier_me_set_shift(boolean),
  public.courier_me_ping(double precision, double precision, real, real, real), public.courier_me_respond(uuid, boolean, text),
  public.courier_me_pickup(uuid), public.courier_me_deliver(uuid, text) from public, anon;
grant execute on function public.unlink_courier_login(uuid), public.courier_me(), public.courier_me_set_shift(boolean),
  public.courier_me_ping(double precision, double precision, real, real, real), public.courier_me_respond(uuid, boolean, text),
  public.courier_me_pickup(uuid), public.courier_me_deliver(uuid, text) to authenticated;
grant execute on function public._my_courier() to service_role;
