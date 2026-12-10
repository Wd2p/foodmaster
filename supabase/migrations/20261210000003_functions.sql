-- =====================================================================
-- Funções de negócio (RPC). O cliente nunca envia preço: o servidor
-- recalcula tudo a partir do cadastro.
-- =====================================================================

-- ---------- utilidades ----------
create or replace function public._broadcast_order(p_order public.orders)
returns void language plpgsql security definer set search_path = public as $$
begin
  -- Supabase Realtime (broadcast privado por pedido). Em ambientes sem o
  -- schema realtime (testes locais) apenas ignora.
  perform realtime.send(
    jsonb_build_object('status', p_order.status, 'status_changed_at', p_order.status_changed_at),
    'status',
    'order:' || p_order.public_token,
    false
  );
exception when undefined_function or invalid_schema_name then
  null;
end $$;

create or replace function public._enqueue_order_print(p_order_id uuid, p_kind text default 'pedido')
returns int language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  t_label text;
  w_name text;
  n int := 0;
  s public.print_sector;
begin
  select * into o from public.orders where id = p_order_id;
  select label into t_label from public.dining_tables where id = o.table_id;
  select name into w_name from public.staff where id = o.waiter_id;

  for s in select distinct print_sector from public.order_items where order_id = p_order_id loop
    insert into public.print_jobs (restaurant_id, order_id, sector, kind, payload)
    values (o.restaurant_id, o.id, s, p_kind, jsonb_build_object(
      'order_code', o.short_code,
      'table', t_label,
      'waiter', w_name,
      'customer', o.customer_name,
      'notes', o.notes,
      'created_at', o.created_at,
      'sector', s,
      'items', (select jsonb_agg(jsonb_build_object('name', i.name_snapshot, 'qty', i.quantity, 'notes', i.notes) order by i.name_snapshot)
                from public.order_items i where i.order_id = o.id and i.print_sector = s)
    ));
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------- Cliente (anon) ----------

-- Cardápio completo da mesa a partir do QR Code
create or replace function public.get_table_menu(p_qr_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  t public.dining_tables;
  r public.restaurants;
begin
  select * into t from public.dining_tables where qr_token = p_qr_token and active;
  if not found then raise exception 'MESA_INVALIDA' using errcode = 'P0002'; end if;
  select * into r from public.restaurants where id = t.restaurant_id and active;
  if not found then raise exception 'RESTAURANTE_INATIVO' using errcode = 'P0002'; end if;

  return jsonb_build_object(
    'restaurant', jsonb_build_object('id', r.id, 'slug', r.slug, 'name', r.name, 'logo_url', r.logo_url,
                                     'cover_url', r.cover_url, 'primary_color', r.primary_color,
                                     'meta_pixel_id', r.meta_pixel_id, 'ai_enabled', r.ai_enabled,
                                     'service_fee_pct', r.service_fee_pct),
    'table', jsonb_build_object('id', t.id, 'label', t.label),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'icon', c.icon) order by c.position, c.name)
                            from public.categories c where c.restaurant_id = r.id and c.active), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(jsonb_build_object(
                              'id', p.id, 'category_id', p.category_id, 'name', p.name, 'description', p.description,
                              'ingredients', p.ingredients, 'allergens', p.allergens, 'tags', p.tags,
                              'price_cents', p.price_cents, 'serves', p.serves, 'prep_time_min', p.prep_time_min,
                              'image_url', p.image_url, 'video_url', p.video_url, 'featured', p.featured,
                              'available', p.available) order by p.position, p.name)
                          from public.products p
                          join public.categories c on c.id = p.category_id and c.active
                          where p.restaurant_id = r.id and p.active), '[]'::jsonb)
  );
end $$;

-- Pedido feito pelo celular do cliente
create or replace function public.place_order(
  p_qr_token      text,
  p_items         jsonb,              -- [{product_id, quantity, notes}]
  p_customer_name text default null,
  p_notes         text default null,
  p_tracking      jsonb default '{}'::jsonb  -- utm_*, fbclid, fbp, fbc, user_agent
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  t public.dining_tables;
  r public.restaurants;
  v_tab_id uuid;
  v_order public.orders;
  v_item jsonb;
  p public.products;
  v_qty int;
  v_subtotal int := 0;
  v_count int;
  v_recent int;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'PEDIDO_VAZIO' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 50 then
    raise exception 'PEDIDO_GRANDE_DEMAIS' using errcode = '22023';
  end if;

  select * into t from public.dining_tables where qr_token = p_qr_token and active;
  if not found then raise exception 'MESA_INVALIDA' using errcode = 'P0002'; end if;
  select * into r from public.restaurants where id = t.restaurant_id and active;
  if not found then raise exception 'RESTAURANTE_INATIVO' using errcode = 'P0002'; end if;

  -- limite anti-abuso: 15 pedidos por mesa a cada 30 min
  select count(*) into v_recent from public.orders
   where table_id = t.id and created_at > now() - interval '30 minutes';
  if v_recent >= 15 then raise exception 'LIMITE_DE_PEDIDOS' using errcode = '54000'; end if;

  -- serializa por restaurante para numerar o pedido do dia
  perform pg_advisory_xact_lock(hashtextextended(r.id::text, 0));

  -- comanda aberta da mesa (cria se não houver)
  select id into v_tab_id from public.tabs where table_id = t.id and closed_at is null;
  if v_tab_id is null then
    insert into public.tabs (restaurant_id, table_id, waiter_id) values (r.id, t.id, t.waiter_id)
    returning id into v_tab_id;
  end if;

  select count(*) into v_count from public.orders
   where restaurant_id = r.id
     and (created_at at time zone r.timezone)::date = (now() at time zone r.timezone)::date;

  insert into public.orders (
    restaurant_id, tab_id, table_id, waiter_id, channel, short_code, customer_name, notes,
    utm_source, utm_medium, utm_campaign, utm_content, utm_term, fbclid, fbp, fbc, client_user_agent)
  values (
    r.id, v_tab_id, t.id, t.waiter_id, 'salao', lpad((v_count + 1)::text, 3, '0'),
    left(nullif(trim(p_customer_name), ''), 60), left(nullif(trim(p_notes), ''), 300),
    left(p_tracking->>'utm_source', 120), left(p_tracking->>'utm_medium', 120),
    left(p_tracking->>'utm_campaign', 200), left(p_tracking->>'utm_content', 200),
    left(p_tracking->>'utm_term', 200), left(p_tracking->>'fbclid', 300),
    left(p_tracking->>'fbp', 200), left(p_tracking->>'fbc', 300), left(p_tracking->>'user_agent', 400))
  returning * into v_order;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := coalesce((v_item->>'quantity')::int, 0);
    if v_qty < 1 or v_qty > 99 then raise exception 'QUANTIDADE_INVALIDA' using errcode = '22023'; end if;

    select * into p from public.products
     where id = (v_item->>'product_id')::uuid and restaurant_id = r.id and active and available;
    if not found then
      raise exception 'PRODUTO_INDISPONIVEL:%', v_item->>'product_id' using errcode = 'P0002';
    end if;

    insert into public.order_items (order_id, restaurant_id, product_id, name_snapshot, unit_price_cents, quantity, notes, print_sector)
    values (v_order.id, r.id, p.id, p.name, p.price_cents, v_qty, left(nullif(trim(v_item->>'notes'), ''), 200), p.print_sector);
    v_subtotal := v_subtotal + p.price_cents * v_qty;
  end loop;

  update public.orders set subtotal_cents = v_subtotal where id = v_order.id returning * into v_order;
  perform public._enqueue_order_print(v_order.id);

  return jsonb_build_object('order_id', v_order.id, 'public_token', v_order.public_token,
                            'short_code', v_order.short_code, 'subtotal_cents', v_subtotal,
                            'status', v_order.status);
end $$;

-- Status de um pedido (o token público é o "segredo" do pedido)
create or replace function public.get_order_status(p_public_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'short_code', o.short_code, 'status', o.status, 'status_changed_at', o.status_changed_at,
    'created_at', o.created_at, 'subtotal_cents', o.subtotal_cents, 'table', t.label,
    'restaurant', r.name,
    'items', (select jsonb_agg(jsonb_build_object('name', i.name_snapshot, 'quantity', i.quantity,
                                                  'unit_price_cents', i.unit_price_cents, 'notes', i.notes))
              from public.order_items i where i.order_id = o.id),
    'max_prep_time_min', (select max(p.prep_time_min) from public.order_items i
                          join public.products p on p.id = i.product_id where i.order_id = o.id)
  )
  from public.orders o
  join public.restaurants r on r.id = o.restaurant_id
  left join public.dining_tables t on t.id = o.table_id
  where o.public_token = p_public_token;
$$;

-- Conta aberta da mesa (usada no "Minha conta" e na divisão pela IA)
create or replace function public.get_table_tab(p_qr_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((
    select jsonb_build_object(
      'tab_id', tb.id, 'opened_at', tb.opened_at,
      'service_fee_pct', r.service_fee_pct,
      'subtotal_cents', coalesce(sum(i.unit_price_cents * i.quantity), 0),
      'items', coalesce(jsonb_agg(jsonb_build_object('name', i.name_snapshot, 'quantity', i.quantity,
                                         'unit_price_cents', i.unit_price_cents, 'order_code', o.short_code,
                                         'status', o.status) order by o.created_at)
                        filter (where i.id is not null), '[]'::jsonb))
    from public.dining_tables t
    join public.restaurants r on r.id = t.restaurant_id
    join public.tabs tb on tb.table_id = t.id and tb.closed_at is null
    left join public.orders o on o.tab_id = tb.id and o.status <> 'cancelado'
    left join public.order_items i on i.order_id = o.id
    where t.qr_token = p_qr_token and t.active
    group by tb.id, tb.opened_at, r.service_fee_pct
  ), jsonb_build_object('tab_id', null, 'subtotal_cents', 0, 'items', '[]'::jsonb));
$$;

-- ---------- Equipe (authenticated) ----------

create or replace function public.set_order_status(p_order_id uuid, p_status public.order_status, p_reason text default null)
returns public.orders language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  allowed boolean;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'PEDIDO_NAO_ENCONTRADO' using errcode = 'P0002'; end if;
  if not public.is_member(o.restaurant_id) then raise exception 'SEM_PERMISSAO' using errcode = '42501'; end if;

  allowed := case o.status
    when 'recebido'   then p_status in ('em_preparo', 'pronto', 'cancelado')
    when 'em_preparo' then p_status in ('pronto', 'cancelado', 'recebido')
    when 'pronto'     then p_status in ('entregue', 'em_preparo')
    when 'entregue'   then false
    when 'cancelado'  then false
  end;
  if not allowed then raise exception 'TRANSICAO_INVALIDA: % -> %', o.status, p_status using errcode = '22023'; end if;
  if p_status = 'cancelado' and not public.has_role(o.restaurant_id, array['owner','manager','cashier','waiter']::public.member_role[]) then
    raise exception 'SEM_PERMISSAO' using errcode = '42501';
  end if;

  update public.orders set
    status = p_status,
    status_changed_at = now(),
    ready_at = case when p_status = 'pronto' then now() else ready_at end,
    delivered_at = case when p_status = 'entregue' then now() else delivered_at end,
    cancelled_reason = case when p_status = 'cancelado' then left(p_reason, 300) else cancelled_reason end
  where id = o.id returning * into o;

  perform public._broadcast_order(o);
  return o;
end $$;

create or replace function public.set_order_waiter(p_order_id uuid, p_waiter_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare rid uuid;
begin
  select restaurant_id into rid from public.orders where id = p_order_id;
  if not public.has_role(rid, array['owner','manager','cashier','waiter']::public.member_role[]) then
    raise exception 'SEM_PERMISSAO' using errcode = '42501';
  end if;
  if p_waiter_id is not null and not exists (select 1 from public.staff where id = p_waiter_id and restaurant_id = rid) then
    raise exception 'GARCOM_INVALIDO' using errcode = '22023';
  end if;
  update public.orders set waiter_id = p_waiter_id where id = p_order_id;
end $$;

create or replace function public.close_tab(p_tab_id uuid, p_people int default null, p_payment_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare tb public.tabs;
begin
  select * into tb from public.tabs where id = p_tab_id for update;
  if not found or tb.closed_at is not null then raise exception 'COMANDA_INVALIDA' using errcode = 'P0002'; end if;
  if not public.has_role(tb.restaurant_id, array['owner','manager','cashier','waiter']::public.member_role[]) then
    raise exception 'SEM_PERMISSAO' using errcode = '42501';
  end if;
  update public.tabs set closed_at = now(), closed_by = auth.uid(), people_count = coalesce(p_people, people_count),
                         payment_note = left(p_payment_note, 300)
  where id = p_tab_id;
end $$;

create or replace function public.reprint_order(p_order_id uuid)
returns int language plpgsql security definer set search_path = public as $$
declare rid uuid;
begin
  select restaurant_id into rid from public.orders where id = p_order_id;
  if not public.is_member(rid) then raise exception 'SEM_PERMISSAO' using errcode = '42501'; end if;
  return public._enqueue_order_print(p_order_id);
end $$;

-- ---------- Agente de impressão (token próprio, sem login) ----------

create or replace function public.create_print_agent(p_restaurant uuid, p_name text)
returns text language plpgsql security definer set search_path = public as $$
declare v_token text := 'fsp_' || encode(gen_random_bytes(24), 'hex');
begin
  if not public.is_manager(p_restaurant) then raise exception 'SEM_PERMISSAO' using errcode = '42501'; end if;
  insert into public.print_agents (restaurant_id, name, token_hash)
  values (p_restaurant, p_name, encode(digest(v_token, 'sha256'), 'hex'));
  return v_token; -- exibido uma única vez
end $$;

create or replace function public._agent_from_token(p_token text)
returns public.print_agents language plpgsql security definer set search_path = public as $$
declare a public.print_agents;
begin
  select * into a from public.print_agents
   where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex') and active;
  if not found then raise exception 'AGENTE_INVALIDO' using errcode = '28000'; end if;
  update public.print_agents set last_seen_at = now() where id = a.id;
  return a;
end $$;

create or replace function public.agent_claim_jobs(p_token text, p_limit int default 10)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  a public.print_agents;
  v_jobs jsonb;
begin
  a := public._agent_from_token(p_token);

  -- libera jobs presos há mais de 2 minutos
  update public.print_jobs set status = 'pendente'
   where restaurant_id = a.restaurant_id and status = 'imprimindo' and claimed_at < now() - interval '2 minutes' and attempts < 5;

  with picked as (
    select id from public.print_jobs
     where restaurant_id = a.restaurant_id and status = 'pendente' and attempts < 5
     order by created_at
     limit least(greatest(p_limit, 1), 50)
     for update skip locked
  ), upd as (
    update public.print_jobs j set status = 'imprimindo', claimed_by = a.id, claimed_at = now(), attempts = attempts + 1
      from picked where j.id = picked.id
    returning j.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', u.id, 'sector', u.sector, 'kind', u.kind, 'payload', u.payload,
           'printers', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'host', p.host, 'port', p.port,
                                                                     'connection', p.connection, 'paper_width_mm', p.paper_width_mm,
                                                                     'copies', p.copies)), '[]'::jsonb)
                        from public.printers p
                        where p.restaurant_id = a.restaurant_id and p.sector = u.sector and p.active))), '[]'::jsonb)
    into v_jobs from upd u;

  return jsonb_build_object('restaurant_id', a.restaurant_id, 'jobs', v_jobs);
end $$;

create or replace function public.agent_finish_job(p_token text, p_job_id uuid, p_ok boolean, p_error text default null)
returns void language plpgsql security definer set search_path = public as $$
declare a public.print_agents;
begin
  a := public._agent_from_token(p_token);
  update public.print_jobs set
    status = case when p_ok then 'impresso'::public.print_status
                  when attempts >= 5 then 'falhou'::public.print_status
                  else 'pendente'::public.print_status end,
    printed_at = case when p_ok then now() else printed_at end,
    last_error = case when p_ok then null else left(p_error, 500) end
  where id = p_job_id and restaurant_id = a.restaurant_id;
end $$;

-- ---------- Relatórios ----------

-- Vendas por dia e canal (salão vem dos pedidos; iFood/99Food das vendas externas)
create or replace function public.report_daily_channels(p_restaurant uuid, p_from date, p_to date)
returns table (day date, channel public.sales_channel, orders bigint, revenue_cents bigint)
language plpgsql stable security definer set search_path = public as $$
declare tz text;
begin
  if not public.has_role(p_restaurant, array['owner','manager','cashier']::public.member_role[]) then
    raise exception 'SEM_PERMISSAO' using errcode = '42501';
  end if;
  select timezone into tz from public.restaurants where id = p_restaurant;
  return query
    select d, c, sum(n)::bigint, sum(v)::bigint from (
      select (o.created_at at time zone tz)::date as d, o.channel as c, 1 as n, o.subtotal_cents as v
        from public.orders o
       where o.restaurant_id = p_restaurant and o.status <> 'cancelado'
         and (o.created_at at time zone tz)::date between p_from and p_to
      union all
      select (e.ordered_at at time zone tz)::date, e.channel, e.orders_count, e.gross_cents
        from public.external_orders e
       where e.restaurant_id = p_restaurant
         and (e.ordered_at at time zone tz)::date between p_from and p_to
    ) x group by d, c order by d, c;
end $$;

-- Comissão por garçom (padrão 8%, configurável por garçom/restaurante)
create or replace function public.report_waiter_commission(p_restaurant uuid, p_from date, p_to date)
returns table (waiter_id uuid, waiter_name text, orders bigint, revenue_cents bigint,
               commission_pct numeric, commission_cents bigint)
language plpgsql stable security definer set search_path = public as $$
declare tz text; def_pct numeric;
begin
  if not public.has_role(p_restaurant, array['owner','manager','cashier']::public.member_role[]) then
    raise exception 'SEM_PERMISSAO' using errcode = '42501';
  end if;
  select timezone, default_commission_pct into tz, def_pct from public.restaurants where id = p_restaurant;
  return query
    select s.id, s.name, count(o.id), coalesce(sum(o.subtotal_cents), 0)::bigint,
           coalesce(s.commission_pct, def_pct),
           round(coalesce(sum(o.subtotal_cents), 0) * coalesce(s.commission_pct, def_pct) / 100)::bigint
      from public.staff s
      left join public.orders o on o.waiter_id = s.id and o.status <> 'cancelado' and o.channel = 'salao'
                                and (o.created_at at time zone tz)::date between p_from and p_to
     where s.restaurant_id = p_restaurant and s.role = 'waiter'
     group by s.id, s.name, s.commission_pct
     order by 4 desc;
end $$;

-- Pratos mais vendidos (todos os canais)
create or replace function public.report_top_products(p_restaurant uuid, p_from date, p_to date, p_limit int default 20)
returns table (product_id uuid, name text, quantity bigint, revenue_cents bigint, salao_qty bigint, delivery_qty bigint)
language plpgsql stable security definer set search_path = public as $$
declare tz text;
begin
  if not public.has_role(p_restaurant, array['owner','manager','cashier']::public.member_role[]) then
    raise exception 'SEM_PERMISSAO' using errcode = '42501';
  end if;
  select timezone into tz from public.restaurants where id = p_restaurant;
  return query
    select x.pid, max(x.nm), sum(x.q)::bigint, sum(x.v)::bigint,
           sum(x.q) filter (where x.src = 'salao')::bigint, coalesce(sum(x.q) filter (where x.src = 'delivery'), 0)::bigint
    from (
      select i.product_id as pid, i.name_snapshot as nm, i.quantity as q, i.unit_price_cents * i.quantity as v, 'salao' as src
        from public.order_items i join public.orders o on o.id = i.order_id
       where o.restaurant_id = p_restaurant and o.status <> 'cancelado'
         and (o.created_at at time zone tz)::date between p_from and p_to
      union all
      select ei.product_id, ei.name, ei.quantity, ei.total_cents, 'delivery'
        from public.external_order_items ei join public.external_orders e on e.id = ei.external_order_id
       where e.restaurant_id = p_restaurant and (e.ordered_at at time zone tz)::date between p_from and p_to
    ) x
    group by coalesce(x.pid::text, lower(x.nm)), x.pid
    order by 3 desc
    limit p_limit;
end $$;

-- ---------- Permissões das funções ----------
revoke execute on all functions in schema public from public;
grant execute on function public.get_table_menu(text), public.place_order(text, jsonb, text, text, jsonb),
                          public.get_order_status(text), public.get_table_tab(text),
                          public.agent_claim_jobs(text, int), public.agent_finish_job(text, uuid, boolean, text)
  to anon, authenticated;
grant execute on function public.is_platform_admin(), public.has_role(uuid, public.member_role[]),
                          public.is_member(uuid), public.is_manager(uuid),
                          public.set_order_status(uuid, public.order_status, text), public.set_order_waiter(uuid, uuid),
                          public.close_tab(uuid, int, text), public.reprint_order(uuid),
                          public.create_print_agent(uuid, text),
                          public.report_daily_channels(uuid, date, date), public.report_waiter_commission(uuid, date, date),
                          public.report_top_products(uuid, date, date, int)
  to authenticated;
-- RLS usa has_role/is_member também para anon (cardápio público)
grant execute on function public.is_platform_admin(), public.has_role(uuid, public.member_role[]),
                          public.is_member(uuid), public.is_manager(uuid) to anon;

-- ---------- Realtime para o painel da equipe (cozinha/garçom) ----------
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.orders, public.print_jobs;
  end if;
end $$;

-- ---------- Storage: fotos e vídeos do cardápio ----------
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('menu-media', 'menu-media', true, 52428800,
            array['image/jpeg','image/png','image/webp','video/mp4','video/webm','video/quicktime'])
    on conflict (id) do nothing;

    -- caminho: <restaurant_id>/<arquivo>; só gerente do restaurante escreve
    execute $p$create policy menu_media_write on storage.objects for insert to authenticated
      with check (bucket_id = 'menu-media' and public.is_manager(((storage.foldername(name))[1])::uuid))$p$;
    execute $p$create policy menu_media_update on storage.objects for update to authenticated
      using (bucket_id = 'menu-media' and public.is_manager(((storage.foldername(name))[1])::uuid))$p$;
    execute $p$create policy menu_media_delete on storage.objects for delete to authenticated
      using (bucket_id = 'menu-media' and public.is_manager(((storage.foldername(name))[1])::uuid))$p$;
  end if;
end $$;
