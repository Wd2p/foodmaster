-- Leads da página de vendas do Food Master (interessados em demonstração).
-- Só a equipe da plataforma (agência) lê. Inserção pública apenas pela RPC, com validação e anti-spam.
create table public.leads (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (length(name) between 2 and 80),
  whatsapp      text not null check (whatsapp ~ '^[0-9]{10,13}$'),
  email         text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$'),
  restaurant    text not null check (length(restaurant) between 2 and 100),
  city          text,
  segment       text,
  monthly_orders text,
  utm           jsonb not null default '{}'::jsonb,
  consent_at    timestamptz not null,
  created_at    timestamptz not null default now()
);
create index on public.leads (created_at desc);
alter table public.leads enable row level security;
create policy leads_admin_read on public.leads for select to authenticated using (public.is_platform_admin());
revoke all on public.leads from anon;
revoke insert, update, delete on public.leads from authenticated;
grant select on public.leads to authenticated; -- RLS: só admin da plataforma

create or replace function public.submit_lead(p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_phone text := regexp_replace(coalesce(p->>'whatsapp', ''), '\D', '', 'g');
begin
  if coalesce((p->>'consent')::boolean, false) is not true then raise exception 'SEM_CONSENTIMENTO' using errcode = '22023'; end if;
  if length(v_phone) not between 10 and 13 then raise exception 'WHATSAPP_INVALIDO' using errcode = '22023'; end if;
  -- anti-spam: mesmo WhatsApp no máximo 1 vez por hora; teto global de 300 por hora
  if exists (select 1 from public.leads where whatsapp = v_phone and created_at > now() - interval '1 hour') then return; end if;
  if (select count(*) from public.leads where created_at > now() - interval '1 hour') >= 300 then
    raise exception 'LIMITE' using errcode = '54000';
  end if;
  insert into public.leads (name, whatsapp, email, restaurant, city, segment, monthly_orders, utm, consent_at)
  values (left(trim(p->>'name'), 80), v_phone, nullif(lower(trim(p->>'email')), ''), left(trim(p->>'restaurant'), 100),
          left(nullif(trim(p->>'city'), ''), 80), left(nullif(p->>'segment', ''), 40), left(nullif(p->>'monthly_orders', ''), 40),
          coalesce(p->'utm', '{}'::jsonb) - array(select k from jsonb_object_keys(coalesce(p->'utm', '{}'::jsonb)) k
                                                   where k not in ('utm_source','utm_medium','utm_campaign','utm_content','utm_term','fbclid','gclid')),
          now());
end $$;
revoke execute on function public.submit_lead(jsonb) from public;
grant execute on function public.submit_lead(jsonb) to anon, authenticated, service_role;
