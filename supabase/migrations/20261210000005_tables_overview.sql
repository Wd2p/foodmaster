-- Módulo Mesas: observações da mesa, visão geral em tempo real e fechamento de conta.
alter table public.tabs add column if not exists notes text;

create or replace function public.set_tab_info(p_tab_id uuid, p_notes text default null, p_people int default null)
returns void language plpgsql security definer set search_path = public as $$
declare rid uuid;
begin
  select restaurant_id into rid from public.tabs where id = p_tab_id and closed_at is null;
  if rid is null then raise exception 'COMANDA_INVALIDA' using errcode = 'P0002'; end if;
  if not public.has_role(rid, array['owner','manager','cashier','waiter']::public.member_role[]) then
    raise exception 'SEM_PERMISSAO' using errcode = '42501';
  end if;
  update public.tabs set notes = left(nullif(trim(p_notes), ''), 500),
                         people_count = case when p_people between 1 and 100 then p_people else people_count end
  where id = p_tab_id;
end $$;

-- Visão de todas as mesas: livre/aberta, consumo, itens, observações; e contas fechadas hoje.
create or replace function public.tables_overview(p_restaurant uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r public.restaurants; v jsonb;
begin
  if not public.is_member(p_restaurant) then raise exception 'SEM_PERMISSAO' using errcode = '42501'; end if;
  select * into r from public.restaurants where id = p_restaurant;

  with open_tabs as (
    select tb.*, (
      select coalesce(sum(i.unit_price_cents * i.quantity), 0) from public.orders o join public.order_items i on i.order_id = o.id
      where o.tab_id = tb.id and o.status <> 'cancelado') as subtotal
    from public.tabs tb where tb.restaurant_id = p_restaurant and tb.closed_at is null
  ), closed_today as (
    select tb.id, (select coalesce(sum(o.subtotal_cents), 0) from public.orders o where o.tab_id = tb.id and o.status <> 'cancelado') as subtotal
    from public.tabs tb
    where tb.restaurant_id = p_restaurant and tb.closed_at is not null
      and (tb.closed_at at time zone r.timezone)::date = (now() at time zone r.timezone)::date
  )
  select jsonb_build_object(
    'service_fee_pct', r.service_fee_pct,
    'closed_today', (select count(*) from closed_today),
    'closed_today_total_cents', (select coalesce(sum(subtotal + round(subtotal * r.service_fee_pct / 100)), 0) from closed_today),
    'tables', coalesce((select jsonb_agg(jsonb_build_object(
        'id', t.id, 'label', t.label, 'seats', t.seats,
        'waiter_name', (select s.name from public.staff s where s.id = coalesce(ot.waiter_id, t.waiter_id)),
        'tab', case when ot.id is null then null else jsonb_build_object(
          'id', ot.id, 'opened_at', ot.opened_at, 'people_count', ot.people_count, 'notes', ot.notes,
          'subtotal_cents', ot.subtotal,
          'service_fee_cents', round(ot.subtotal * r.service_fee_pct / 100),
          'total_cents', ot.subtotal + round(ot.subtotal * r.service_fee_pct / 100),
          'pending_orders', (select count(*) from public.orders o where o.tab_id = ot.id and o.status in ('recebido','em_preparo','pronto')),
          'orders', coalesce((select jsonb_agg(jsonb_build_object(
              'code', o.short_code, 'status', o.status, 'created_at', o.created_at, 'customer_name', o.customer_name, 'notes', o.notes,
              'items', (select jsonb_agg(jsonb_build_object('name', i.name_snapshot, 'quantity', i.quantity,
                                                            'unit_price_cents', i.unit_price_cents, 'notes', i.notes))
                        from public.order_items i where i.order_id = o.id)) order by o.created_at)
            from public.orders o where o.tab_id = ot.id), '[]'::jsonb)
        ) end) order by length(t.label), t.label)
      from public.dining_tables t
      left join open_tabs ot on ot.table_id = t.id
      where t.restaurant_id = p_restaurant and t.active), '[]'::jsonb)
  ) into v;
  return v;
end $$;

revoke execute on function public.set_tab_info(uuid, text, int), public.tables_overview(uuid) from public;
grant execute on function public.set_tab_info(uuid, text, int), public.tables_overview(uuid) to authenticated, service_role;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.tabs;
  end if;
end $$;
