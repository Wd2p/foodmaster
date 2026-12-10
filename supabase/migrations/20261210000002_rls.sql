-- =====================================================================
-- Segurança: isolamento por restaurante (RLS) + papéis
-- Regra geral: o cliente final (anon) só LÊ cardápio ativo. Tudo que
-- escreve (pedido, status, impressão) passa por funções RPC que validam.
-- =====================================================================

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid());
$$;

create or replace function public.has_role(p_restaurant uuid, p_roles public.member_role[] default null)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_platform_admin() or exists (
    select 1 from public.restaurant_members m
    where m.restaurant_id = p_restaurant
      and m.user_id = auth.uid()
      and (p_roles is null or m.role = any (p_roles))
  );
$$;

-- atalhos legíveis
create or replace function public.is_member(p_restaurant uuid)
returns boolean language sql stable as $$ select public.has_role(p_restaurant, null) $$;

create or replace function public.is_manager(p_restaurant uuid)
returns boolean language sql stable as $$
  select public.has_role(p_restaurant, array['owner','manager']::public.member_role[])
$$;

alter table public.platform_admins       enable row level security;
alter table public.restaurants           enable row level security;
alter table public.restaurant_members    enable row level security;
alter table public.staff                 enable row level security;
alter table public.dining_tables         enable row level security;
alter table public.categories            enable row level security;
alter table public.products              enable row level security;
alter table public.tabs                  enable row level security;
alter table public.orders                enable row level security;
alter table public.order_items           enable row level security;
alter table public.external_orders       enable row level security;
alter table public.external_order_items  enable row level security;
alter table public.printers              enable row level security;
alter table public.print_agents          enable row level security;
alter table public.print_jobs            enable row level security;
alter table public.ai_usage              enable row level security;

-- platform_admins: só a própria agência enxerga
create policy pa_select on public.platform_admins for select to authenticated using (public.is_platform_admin());

-- restaurants
create policy r_public_read on public.restaurants for select to anon, authenticated
  using (active or public.is_member(id));
create policy r_insert on public.restaurants for insert to authenticated with check (public.is_platform_admin());
create policy r_update on public.restaurants for update to authenticated
  using (public.is_manager(id)) with check (public.is_manager(id));
create policy r_delete on public.restaurants for delete to authenticated using (public.is_platform_admin());

-- restaurant_members
create policy rm_select on public.restaurant_members for select to authenticated
  using (user_id = auth.uid() or public.is_manager(restaurant_id));
create policy rm_write on public.restaurant_members for all to authenticated
  using (public.has_role(restaurant_id, array['owner']::public.member_role[]))
  with check (public.has_role(restaurant_id, array['owner']::public.member_role[]));

-- staff / mesas / impressoras: membros leem, gerente escreve
create policy staff_select on public.staff for select to authenticated using (public.is_member(restaurant_id));
create policy staff_write  on public.staff for all to authenticated
  using (public.is_manager(restaurant_id)) with check (public.is_manager(restaurant_id));

create policy tables_select on public.dining_tables for select to authenticated using (public.is_member(restaurant_id));
create policy tables_write  on public.dining_tables for all to authenticated
  using (public.is_manager(restaurant_id)) with check (public.is_manager(restaurant_id));

create policy printers_select on public.printers for select to authenticated using (public.is_member(restaurant_id));
create policy printers_write  on public.printers for all to authenticated
  using (public.is_manager(restaurant_id)) with check (public.is_manager(restaurant_id));

create policy agents_select on public.print_agents for select to authenticated using (public.is_manager(restaurant_id));
create policy agents_update on public.print_agents for update to authenticated
  using (public.is_manager(restaurant_id)) with check (public.is_manager(restaurant_id));
create policy agents_delete on public.print_agents for delete to authenticated using (public.is_manager(restaurant_id));

create policy jobs_select on public.print_jobs for select to authenticated using (public.is_member(restaurant_id));

-- cardápio: público lê o que está ativo em restaurante ativo
create policy cat_public_read on public.categories for select to anon, authenticated
  using ((active and exists (select 1 from public.restaurants r where r.id = restaurant_id and r.active))
         or public.is_member(restaurant_id));
create policy cat_write on public.categories for all to authenticated
  using (public.is_manager(restaurant_id)) with check (public.is_manager(restaurant_id));

create policy prod_public_read on public.products for select to anon, authenticated
  using ((active and exists (select 1 from public.restaurants r where r.id = restaurant_id and r.active))
         or public.is_member(restaurant_id));
create policy prod_write on public.products for all to authenticated
  using (public.is_manager(restaurant_id)) with check (public.is_manager(restaurant_id));

-- comandas e pedidos: só equipe lê; escrita só via RPC
create policy tabs_select   on public.tabs        for select to authenticated using (public.is_member(restaurant_id));
create policy orders_select on public.orders      for select to authenticated using (public.is_member(restaurant_id));
create policy items_select  on public.order_items for select to authenticated using (public.is_member(restaurant_id));

-- vendas externas: dono, gerente e caixa
create policy ext_rw on public.external_orders for all to authenticated
  using (public.has_role(restaurant_id, array['owner','manager','cashier']::public.member_role[]))
  with check (public.has_role(restaurant_id, array['owner','manager','cashier']::public.member_role[]));
create policy ext_items_rw on public.external_order_items for all to authenticated
  using (public.has_role(restaurant_id, array['owner','manager','cashier']::public.member_role[]))
  with check (public.has_role(restaurant_id, array['owner','manager','cashier']::public.member_role[]));

create policy ai_usage_select on public.ai_usage for select to authenticated using (public.is_manager(restaurant_id));

-- Privilégios de tabela (RLS filtra as linhas)
grant usage on schema public to anon, authenticated;
grant select on public.restaurants, public.categories, public.products to anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke insert, update, delete on public.orders, public.order_items, public.tabs, public.print_jobs, public.ai_usage from authenticated;
-- print_agents: token_hash nunca sai do banco (concessão só por coluna)
revoke select, insert, update on public.print_agents from authenticated;
grant select (id, restaurant_id, name, last_seen_at, active, created_at) on public.print_agents to authenticated;
grant update (name, active) on public.print_agents to authenticated;
