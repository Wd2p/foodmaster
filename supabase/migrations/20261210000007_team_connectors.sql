-- Configurações: acessos da equipe ao painel (com login) e status dos conectores.

-- Lista quem tem acesso ao painel do restaurante (gerente/dono).
create or replace function public.list_members(p_restaurant uuid)
returns table (user_id uuid, email text, role public.member_role, created_at timestamptz)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.is_manager(p_restaurant) then raise exception 'SEM_PERMISSAO' using errcode = '42501'; end if;
  return query select m.user_id, u.email::text, m.role, m.created_at
    from public.restaurant_members m join auth.users u on u.id = m.user_id
   where m.restaurant_id = p_restaurant order by m.role, u.email;
end $$;

-- Regras: só o dono mexe em donos; ninguém se remove nem rebaixa o último dono.
create or replace function public._guard_member_change(p_restaurant uuid, p_user uuid, p_new_role public.member_role)
returns void language plpgsql stable security definer set search_path = public as $$
declare cur public.member_role; owners int;
begin
  if not public.is_manager(p_restaurant) then raise exception 'SEM_PERMISSAO' using errcode = '42501'; end if;
  select role into cur from public.restaurant_members where restaurant_id = p_restaurant and user_id = p_user;
  if (cur = 'owner' or p_new_role = 'owner')
     and not public.has_role(p_restaurant, array['owner']::public.member_role[]) and not public.is_platform_admin() then
    raise exception 'SO_DONO' using errcode = '42501';
  end if;
  if p_user = auth.uid() then raise exception 'NAO_ALTERA_PROPRIO_ACESSO' using errcode = 'P0001'; end if;
  select count(*) into owners from public.restaurant_members where restaurant_id = p_restaurant and role = 'owner';
  if cur = 'owner' and owners <= 1 and p_new_role is distinct from 'owner' then raise exception 'ULTIMO_DONO' using errcode = 'P0001'; end if;
end $$;

create or replace function public.set_member_role(p_restaurant uuid, p_user uuid, p_role public.member_role)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._guard_member_change(p_restaurant, p_user, p_role);
  update public.restaurant_members set role = p_role where restaurant_id = p_restaurant and user_id = p_user;
  if not found then raise exception 'MEMBRO_INVALIDO' using errcode = 'P0002'; end if;
end $$;

create or replace function public.remove_member(p_restaurant uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._guard_member_change(p_restaurant, p_user, null);
  delete from public.restaurant_members where restaurant_id = p_restaurant and user_id = p_user;
end $$;

-- Usada só pela Edge Function de convite (service role) para achar um usuário já cadastrado.
create or replace function public._user_id_by_email(p_email text)
returns uuid language sql stable security definer set search_path = public, auth as $$
  select id from auth.users where lower(email) = lower(trim(p_email)) limit 1
$$;

-- Status dos conectores sem expor os segredos.
create or replace function public.connector_status(p_restaurant uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s public.restaurant_secrets; r public.restaurants;
begin
  if not public.is_manager(p_restaurant) then raise exception 'SEM_PERMISSAO' using errcode = '42501'; end if;
  select * into r from public.restaurants where id = p_restaurant;
  select * into s from public.restaurant_secrets where restaurant_id = p_restaurant;
  return jsonb_build_object(
    'meta_pixel', r.meta_pixel_id is not null,
    'meta_capi', s.meta_capi_token is not null,
    'meta_test_mode', s.meta_test_event_code is not null,
    'meta_updated_at', s.updated_at,
    'meta_last_event_at', (select max(capi_sent_at) from public.orders where restaurant_id = p_restaurant),
    'print_agents', (select count(*) from public.print_agents a where a.restaurant_id = p_restaurant and a.active),
    'print_agent_seen_at', (select max(last_seen_at) from public.print_agents a where a.restaurant_id = p_restaurant)
  );
end $$;

create or replace function public.disconnect_meta(p_restaurant uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_manager(p_restaurant) then raise exception 'SEM_PERMISSAO' using errcode = '42501'; end if;
  update public.restaurants set meta_pixel_id = null where id = p_restaurant;
  delete from public.restaurant_secrets where restaurant_id = p_restaurant;
end $$;

revoke execute on function public.list_members(uuid), public._guard_member_change(uuid, uuid, public.member_role),
  public.set_member_role(uuid, uuid, public.member_role), public.remove_member(uuid, uuid), public._user_id_by_email(text),
  public.connector_status(uuid), public.disconnect_meta(uuid) from public;
grant execute on function public.list_members(uuid), public.set_member_role(uuid, uuid, public.member_role),
  public.remove_member(uuid, uuid), public.connector_status(uuid), public.disconnect_meta(uuid) to authenticated;
grant execute on all functions in schema public to service_role;
