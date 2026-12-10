-- Testes do módulo Entregas (rodar depois de 10_behavior.sql)
\set ON_ERROR_STOP 1
create temp table tk (k text primary key, v text);
grant all on tk to anon, authenticated;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001'; -- dono
do $$ declare a uuid; b uuid; d1 uuid; d2 uuid; v jsonb; begin
  insert into public.couriers (restaurant_id, name, phone) values ('11111111-1111-1111-1111-111111111111', 'Carlos Moto', '11999990000') returning id into a;
  insert into public.couriers (restaurant_id, name) values ('11111111-1111-1111-1111-111111111111', 'Diego Bike') returning id into b;
  insert into tk values ('a', public.create_courier_link(a)), ('b', public.create_courier_link(b)), ('a_id', a), ('b_id', b);
  d1 := public.save_delivery('11111111-1111-1111-1111-111111111111',
          '{"customer_name":"Maria","customer_phone":"11988887777","address":"Rua Augusta, 100","dest_lat":-23.55,"dest_lng":-46.65,"total_cents":8900,"channel":"ifood"}');
  d2 := public.save_delivery('11111111-1111-1111-1111-111111111111', '{"customer_name":"João","address":"Rua Haddock Lobo, 50"}');
  assert (select short_code from public.deliveries where id = d1) = 'E001' and (select short_code from public.deliveries where id = d2) = 'E002', 'códigos do dia';
  perform public.assign_delivery(d1, a);
  insert into tk values ('d1', d1), ('d2', d2), ('pub', (select public_token from public.deliveries where id = d1));
  v := public.deliveries_overview('11111111-1111-1111-1111-111111111111');
  assert jsonb_array_length(v->'couriers') = 2 and jsonb_array_length(v->'deliveries') = 2, 'overview';
  assert (select count(*) from jsonb_array_elements(v->'couriers') c where (c->>'has_link')::boolean) = 2, 'links criados';
  assert v::text not like '%token_hash%', 'sem hash no overview';
end $$;

-- cozinha não vê entregas (endereço/telefone do cliente)
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000002';
do $$ declare ok boolean; begin
  assert (select count(*) from public.deliveries) = 0, 'cozinha não lê entregas';
  begin perform public.deliveries_overview('11111111-1111-1111-1111-111111111111'); ok := false; exception when others then ok := true; end;
  assert ok, 'cozinha sem overview';
end $$;

-- intruso de outro restaurante
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000003';
do $$ declare ok boolean; begin
  assert (select count(*) from public.couriers) = 0, 'intruso não vê entregadores';
  begin perform public.assign_delivery((select v::uuid from tk where k = 'd2'), (select v::uuid from tk where k = 'b_id')); ok := false;
  exception when others then ok := true; end;
  assert ok, 'intruso não atribui';
end $$;

-- app do entregador (anônimo, só com o link)
set role anon;
do $$ declare ta text := (select v from tk where k = 'a'); tb text := (select v from tk where k = 'b');
              d1 uuid := (select v::uuid from tk where k = 'd1'); s jsonb; t jsonb; ok boolean; begin
  begin perform public.courier_session('fme_falso'); ok := false; exception when others then ok := true; end;
  assert ok, 'token falso recusado';
  begin perform 1 from public.courier_tokens; ok := false; exception when others then ok := true; end;
  assert ok, 'anon não lê tokens';
  begin perform 1 from public.couriers; ok := false; exception when others then ok := true; end;
  assert ok, 'anon não lê entregadores';

  s := public.courier_session(ta);
  assert jsonb_array_length(s->'deliveries') = 1 and s->'deliveries'->0->>'customer_phone' = '11988887777', 'A vê a sua entrega';
  assert jsonb_array_length(public.courier_session(tb)->'deliveries') = 0, 'B não vê entrega de A';

  assert public.courier_ping(ta, -23.56, -46.66) = false, 'fora do turno não grava (LGPD)';
  perform public.courier_set_shift(ta, true);
  assert public.courier_ping(ta, -23.56, -46.66, 8, 90, 6) = true, 'ping no turno';
  assert public.courier_ping(ta, -23.561, -46.661) = false, 'limite de frequência';
  begin perform public.courier_ping(ta, 123, 0); ok := false; exception when others then ok := true; end;
  assert ok, 'latitude inválida recusada';

  t := public.get_delivery_tracking((select v from tk where k = 'pub'));
  assert t->>'status' = 'atribuida' and t->'courier_lat' = 'null'::jsonb, 'cliente não vê posição antes da saída';
  assert t::text not like '%11999990000%' and t->>'courier_name' = 'Carlos', 'cliente vê só o primeiro nome';

  begin perform public.courier_update_delivery(tb, d1, 'a_caminho'); ok := false; exception when others then ok := true; end;
  assert ok, 'B não mexe na entrega de A';
  perform public.courier_update_delivery(ta, d1, 'a_caminho');
  t := public.get_delivery_tracking((select v from tk where k = 'pub'));
  assert t->>'status' = 'a_caminho' and (t->>'courier_lat')::float = -23.56, 'cliente vê entregador a caminho';
  perform public.courier_update_delivery(ta, d1, 'entregue');
  begin perform public.courier_update_delivery(ta, d1, 'a_caminho'); ok := false; exception when others then ok := true; end;
  assert ok, 'não volta de entregue';
  t := public.get_delivery_tracking((select v from tk where k = 'pub'));
  assert t->>'status' = 'entregue' and t->'courier_lat' = 'null'::jsonb, 'posição some após entregar';

  perform public.courier_set_shift(ta, false);
end $$;
reset role;
do $$ begin
  assert (select last_lat from public.couriers where id = (select v::uuid from tk where k = 'a_id')) is null, 'posição apagada ao encerrar turno';
  assert (select count(*) from public.courier_positions) = 1, 'rastro gravado só no turno';
end $$;

-- gerar link novo invalida o antigo
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
do $$ declare old text := (select v from tk where k = 'b'); ok boolean; begin
  perform public.create_courier_link((select v::uuid from tk where k = 'b_id'));
  begin perform public.courier_session(old); ok := false; exception when others then ok := true; end;
  assert ok, 'link antigo invalidado';
  perform public.set_delivery_status((select v::uuid from tk where k = 'd2'), 'cancelada');
  assert (select status from public.deliveries where id = (select v::uuid from tk where k = 'd2')) = 'cancelada';
end $$;
reset role;
select 'DELIVERIES_TESTS_PASSED' as result;
