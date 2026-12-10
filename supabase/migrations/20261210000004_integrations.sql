-- Segredos de integração por restaurante (ex.: token da API de Conversões da Meta).
-- Sem nenhuma concessão para anon/authenticated: só as Edge Functions (service role) leem.
create table public.restaurant_secrets (
  restaurant_id   uuid primary key references public.restaurants(id) on delete cascade,
  meta_capi_token text,
  meta_test_event_code text,
  updated_at      timestamptz not null default now()
);
alter table public.restaurant_secrets enable row level security;
revoke all on public.restaurant_secrets from anon, authenticated;

-- Gerente grava o token sem conseguir lê-lo de volta.
create or replace function public.set_meta_capi_token(p_restaurant uuid, p_token text, p_test_code text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_manager(p_restaurant) then raise exception 'SEM_PERMISSAO' using errcode = '42501'; end if;
  insert into public.restaurant_secrets (restaurant_id, meta_capi_token, meta_test_event_code, updated_at)
  values (p_restaurant, nullif(trim(p_token), ''), nullif(trim(p_test_code), ''), now())
  on conflict (restaurant_id) do update set meta_capi_token = excluded.meta_capi_token,
    meta_test_event_code = excluded.meta_test_event_code, updated_at = now();
end $$;
revoke execute on function public.set_meta_capi_token(uuid, text, text) from public;
grant execute on function public.set_meta_capi_token(uuid, text, text) to authenticated;

-- Edge Functions (service role) usam as mesmas RPCs do cliente.
grant execute on all functions in schema public to service_role;
