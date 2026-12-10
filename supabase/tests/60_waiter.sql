-- Testes da interface do garçom (rodar depois de 10..50)
\set ON_ERROR_STOP 1
insert into auth.users values ('aaaaaaaa-0000-0000-0000-000000000010', 'garcom@demo') on conflict do nothing;
insert into public.restaurant_members values ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000010', 'waiter', now());
insert into public.staff (id, restaurant_id, user_id, name, role)
values ('55555555-0000-0000-0000-0000000000aa', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000010', 'Garçom Teste', 'waiter');

create temp table wt as select id from public.dining_tables where restaurant_id = '11111111-1111-1111-1111-111111111111' and active order by label limit 1;
grant select on wt to authenticated, anon;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000010';
do $$ declare tid uuid; pid uuid; r jsonb; o public.orders; ok boolean; n int; begin
  select id into tid from wt;
  select id into pid from public.products where restaurant_id = '11111111-1111-1111-1111-111111111111' and active and available limit 1;
  r := public.staff_place_order(tid, jsonb_build_array(jsonb_build_object('product_id', pid, 'quantity', 2, 'notes', 'sem cebola')), 'mesa pediu rápido');
  select * into o from public.orders where id = (r->>'order_id')::uuid;
  assert o.waiter_id = '55555555-0000-0000-0000-0000000000aa', 'atribuído ao garçom logado';
  assert o.placed_by = 'aaaaaaaa-0000-0000-0000-000000000010', 'registra quem lançou';
  assert o.status = 'recebido' and o.channel = 'salao' and o.tab_id is not null, 'entra na comanda como pedido normal';
  select count(*) into n from public.order_items where order_id = o.id and quantity = 2 and notes = 'sem cebola';
  assert n = 1, 'itens gravados';
  -- vazio e quantidade inválida
  begin perform public.staff_place_order(tid, '[]'::jsonb); ok := false; exception when others then ok := true; end;
  assert ok, 'pedido vazio bloqueado';
  begin perform public.staff_place_order(tid, jsonb_build_array(jsonb_build_object('product_id', pid, 'quantity', 0))); ok := false; exception when others then ok := true; end;
  assert ok, 'quantidade 0 bloqueada';
end $$;

-- cozinha não lança pedido pelo app do garçom
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000002';
do $$ declare tid uuid; ok boolean; begin
  select id into tid from wt;
  begin perform public.staff_place_order(tid, '[{"product_id":"00000000-0000-0000-0000-000000000000","quantity":1}]'); ok := false;
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'cozinha bloqueada';
end $$;

-- intruso de outro restaurante
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000003';
do $$ declare tid uuid; ok boolean; begin
  select id into tid from wt;
  begin perform public.staff_place_order(tid, '[{"product_id":"00000000-0000-0000-0000-000000000000","quantity":1}]'); ok := false;
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'intruso bloqueado';
end $$;

-- anônimo não tem acesso
reset role; set role anon;
do $$ declare ok boolean; begin
  begin perform public.staff_place_order(gen_random_uuid(), '[]'); ok := false; exception when insufficient_privilege then ok := true; end;
  assert ok, 'anon bloqueado';
end $$;
reset role;
select 'WAITER_TESTS_PASSED' as result;
