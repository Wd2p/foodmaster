-- Interface do garçom: lançar pedido na mesa pelo celular do garçom.
-- O pedido entra igual ao do cliente (mesma comanda, cozinha, impressão e status),
-- mas fica registrado quem lançou e é atribuído ao garçom logado (comissão).
alter table public.orders add column if not exists placed_by uuid references auth.users(id) on delete set null;

create or replace function public.staff_place_order(
  p_table_id uuid,
  p_items    jsonb,   -- [{product_id, quantity, notes}]
  p_notes    text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  t public.dining_tables;
  r public.restaurants;
  v_waiter uuid;
  v_tab public.tabs;
  v_order public.orders;
  v_item jsonb;
  p public.products;
  v_qty int;
  v_subtotal int := 0;
  v_count int;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'PEDIDO_VAZIO' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 50 then raise exception 'PEDIDO_GRANDE_DEMAIS' using errcode = '22023'; end if;

  select * into t from public.dining_tables where id = p_table_id and active;
  if not found then raise exception 'MESA_INVALIDA' using errcode = 'P0002'; end if;
  if not public.has_role(t.restaurant_id, array['owner','manager','cashier','waiter']::public.member_role[]) then
    raise exception 'SEM_PERMISSAO' using errcode = '42501';
  end if;
  select * into r from public.restaurants where id = t.restaurant_id and active;
  if not found then raise exception 'RESTAURANTE_INATIVO' using errcode = 'P0002'; end if;

  -- garçom logado (cadastro da equipe vinculado ao usuário); senão, o garçom da mesa
  select id into v_waiter from public.staff
   where restaurant_id = r.id and user_id = auth.uid() and active and role = 'waiter' limit 1;
  v_waiter := coalesce(v_waiter, t.waiter_id);

  perform pg_advisory_xact_lock(hashtextextended(r.id::text, 0));

  select * into v_tab from public.tabs where table_id = t.id and closed_at is null;
  if not found then
    insert into public.tabs (restaurant_id, table_id, waiter_id) values (r.id, t.id, v_waiter) returning * into v_tab;
  elsif v_tab.waiter_id is null and v_waiter is not null then
    update public.tabs set waiter_id = v_waiter where id = v_tab.id;
  end if;

  select count(*) into v_count from public.orders
   where restaurant_id = r.id
     and (created_at at time zone r.timezone)::date = (now() at time zone r.timezone)::date;

  insert into public.orders (restaurant_id, tab_id, table_id, waiter_id, channel, short_code, notes, placed_by)
  values (r.id, v_tab.id, t.id, v_waiter, 'salao', lpad((v_count + 1)::text, 3, '0'),
          left(nullif(trim(p_notes), ''), 300), auth.uid())
  returning * into v_order;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := coalesce((v_item->>'quantity')::int, 0);
    if v_qty < 1 or v_qty > 99 then raise exception 'QUANTIDADE_INVALIDA' using errcode = '22023'; end if;
    select * into p from public.products
     where id = (v_item->>'product_id')::uuid and restaurant_id = r.id and active and available;
    if not found then raise exception 'PRODUTO_INDISPONIVEL:%', v_item->>'product_id' using errcode = 'P0002'; end if;
    insert into public.order_items (order_id, restaurant_id, product_id, name_snapshot, unit_price_cents, quantity, notes, print_sector)
    values (v_order.id, r.id, p.id, p.name, p.price_cents, v_qty, left(nullif(trim(v_item->>'notes'), ''), 200), p.print_sector);
    v_subtotal := v_subtotal + p.price_cents * v_qty;
  end loop;

  update public.orders set subtotal_cents = v_subtotal where id = v_order.id returning * into v_order;
  perform public._enqueue_order_print(v_order.id);

  return jsonb_build_object('order_id', v_order.id, 'public_token', v_order.public_token,
                            'short_code', v_order.short_code, 'subtotal_cents', v_subtotal, 'status', v_order.status);
end $$;

revoke execute on function public.staff_place_order(uuid, jsonb, text) from public, anon;
grant execute on function public.staff_place_order(uuid, jsonb, text) to authenticated, service_role;
