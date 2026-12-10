-- Testes do módulo Entregas + app do entregador com login próprio (rodar depois de 10_behavior.sql)
\set ON_ERROR_STOP 1
insert into auth.users values ('cccccccc-0000-0000-0000-00000000000a', 'carlos@moto'),
                              ('cccccccc-0000-0000-0000-00000000000b', 'diego@bike');
create temp table tk (k text primary key, v text);
grant all on tk to anon, authenticated;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001'; -- dono
do $$ declare a uuid; b uuid; d1 uuid; d2 uuid; v jsonb; begin
  insert into public.couriers (restaurant_id, name, phone) values ('11111111-1111-1111-1111-111111111111', 'Carlos Moto', '11999990000') returning id into a;
  insert into public.couriers (restaurant_id, name) values ('11111111-1111-1111-1111-111111111111', 'Diego Bike') returning id into b;
  insert into tk values ('a_id', a), ('b_id', b);
  d1 := public.save_delivery('11111111-1111-1111-1111-111111111111',
          '{"customer_name":"Maria","customer_phone":"11988887777","address":"Rua Augusta, 100","address_notes":"apto 12","dest_lat":-23.55,"dest_lng":-46.65,"total_cents":8900,"channel":"ifood"}');
  d2 := public.save_delivery('11111111-1111-1111-1111-111111111111', '{"customer_name":"João","address":"Rua Haddock Lobo, 50"}');
  assert (select short_code from public.deliveries where id = d1) = 'E001' and (select short_code from public.deliveries where id = d2) = 'E002', 'códigos do dia';
  assert (select confirm_code ~ '^\d{4}$' from public.deliveries where id = d1), 'código de 4 dígitos';
  perform public.assign_delivery(d1, a);
  insert into tk values ('d1', d1), ('d2', d2), ('pub', (select public_token from public.deliveries where id = d1)),
                        ('code', (select confirm_code from public.deliveries where id = d1));
  v := public.deliveries_overview('11111111-1111-1111-1111-111111111111');
  assert jsonb_array_length(v->'couriers') = 2 and jsonb_array_length(v->'deliveries') = 2, 'overview';
  assert (select count(*) from jsonb_array_elements(v->'couriers') c where (c->>'has_login')::boolean) = 0, 'ninguém com login ainda';
end $$;
reset role;
-- vínculo do login (feito pela função de convite, com service role)
update public.couriers set user_id = 'cccccccc-0000-0000-0000-00000000000a', login_email = 'carlos@moto' where name = 'Carlos Moto';
update public.couriers set user_id = 'cccccccc-0000-0000-0000-00000000000b', login_email = 'diego@bike' where name = 'Diego Bike';

-- entregador não é membro: não lê pedidos, mesas nem entregas direto
set role authenticated;
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-00000000000a';
do $$ declare ok boolean; begin
  assert (select count(*) from public.deliveries) = 0, 'entregador não lê a tabela de entregas';
  assert (select count(*) from public.orders) = 0, 'entregador não lê pedidos';
  begin perform public.deliveries_overview('11111111-1111-1111-1111-111111111111'); ok := false; exception when others then ok := true; end;
  assert ok, 'entregador sem painel';
end $$;

-- cozinha não vê entregas e não é entregador
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000002';
do $$ declare ok boolean; begin
  assert (select count(*) from public.deliveries) = 0, 'cozinha não lê entregas';
  begin perform public.courier_me(); ok := false; exception when insufficient_privilege then ok := true; end;
  assert ok, 'quem não é entregador não entra no app';
end $$;

-- intruso de outro restaurante
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000003';
do $$ declare ok boolean; begin
  assert (select count(*) from public.couriers) = 0, 'intruso não vê entregadores';
  begin perform public.assign_delivery((select v::uuid from tk where k = 'd2'), (select v::uuid from tk where k = 'b_id')); ok := false;
  exception when others then ok := true; end;
  assert ok, 'intruso não atribui';
end $$;

-- anônimo não acessa o app do entregador
set role anon;
do $$ declare ok boolean; begin
  begin perform public.courier_me(); ok := false; exception when insufficient_privilege then ok := true; end;
  assert ok, 'anon sem app do entregador';
end $$;

-- fluxo do entregador A (logado)
set role authenticated;
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-00000000000a';
do $$ declare d1 uuid := (select v::uuid from tk where k = 'd1'); code text := (select v from tk where k = 'code');
              s jsonb; t jsonb; ok boolean; bad text; begin
  s := public.courier_me();
  assert jsonb_array_length(s->'deliveries') = 1, 'A vê a sua entrega';
  assert s->'deliveries'->0->'customer_phone' = 'null'::jsonb and s->'deliveries'->0->'address_notes' = 'null'::jsonb, 'telefone só depois de aceitar';
  assert not (s->'deliveries'->0 ? 'confirm_code'), 'app não recebe o código';

  assert public.courier_me_ping(-23.56, -46.66) = false, 'fora do turno não grava (LGPD)';
  perform public.courier_me_set_shift(true);
  assert public.courier_me_ping(-23.56, -46.66, 8, 90, 6) = true, 'ping no turno';
  assert public.courier_me_ping(-23.561, -46.661) = false, 'limite de frequência';
  begin perform public.courier_me_ping(123, 0); ok := false; exception when others then ok := true; end;
  assert ok, 'latitude inválida recusada';

  begin perform public.courier_me_pickup(d1); ok := false; exception when others then ok := true; end;
  assert ok, 'não sai sem aceitar';
  perform public.courier_me_respond(d1, true);
  s := public.courier_me();
  assert s->'deliveries'->0->>'customer_phone' = '11988887777', 'aceitou: vê telefone';

  t := public.get_delivery_tracking((select v from tk where k = 'pub'));
  assert t->>'status' = 'atribuida' and t->'courier_lat' = 'null'::jsonb, 'cliente não vê posição antes da saída';
  assert t->>'confirm_code' = code, 'cliente vê o código';
  assert t::text not like '%11999990000%' and t->>'courier_name' = 'Carlos', 'cliente vê só o primeiro nome';

  perform public.courier_me_pickup(d1);
  t := public.get_delivery_tracking((select v from tk where k = 'pub'));
  assert t->>'status' = 'a_caminho' and (t->>'courier_lat')::float = -23.56, 'cliente vê entregador a caminho';

  bad := case when code = '0000' then '1111' else '0000' end;
  perform public.courier_me_deliver(d1, bad);
  assert public.courier_me()->'deliveries'->0->>'status' = 'a_caminho', 'código errado não conclui';
  perform public.courier_me_deliver(d1, code);
  assert jsonb_array_length(public.courier_me()->'deliveries') = 0, 'código certo conclui';
  assert (public.courier_me()->'today'->>'delivered')::int = 1, 'resumo do dia';
  begin perform public.courier_me_pickup(d1); ok := false; exception when others then ok := true; end;
  assert ok, 'não volta de entregue';
  t := public.get_delivery_tracking((select v from tk where k = 'pub'));
  assert t->>'status' = 'entregue' and t->'courier_lat' = 'null'::jsonb and t->'confirm_code' = 'null'::jsonb, 'posição e código somem após entregar';
  perform public.courier_me_set_shift(false);
end $$;
reset role;
do $$ begin
  assert (select last_lat from public.couriers where id = (select v::uuid from tk where k = 'a_id')) is null, 'posição apagada ao encerrar turno';
  assert (select count(*) from public.courier_positions) = 1, 'rastro gravado só no turno';
end $$;

-- recusa: B recusa, volta para aguardando com o motivo; A não mexe na entrega de B
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
do $$ begin perform public.assign_delivery((select v::uuid from tk where k = 'd2'), (select v::uuid from tk where k = 'b_id')); end $$;
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-00000000000a';
do $$ declare ok boolean; begin
  begin perform public.courier_me_respond((select v::uuid from tk where k = 'd2'), true); ok := false; exception when others then ok := true; end;
  assert ok, 'A não aceita entrega de B';
end $$;
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-00000000000b';
do $$ begin
  perform public.courier_me_respond((select v::uuid from tk where k = 'd2'), false, 'Pneu furado');
  assert jsonb_array_length(public.courier_me()->'deliveries') = 0, 'recusada sai da lista';
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
do $$ declare d public.deliveries; begin
  select * into d from public.deliveries where id = (select v::uuid from tk where k = 'd2');
  assert d.status = 'aguardando' and d.courier_id is null and d.last_refusal->>'reason' = 'Pneu furado'
     and d.last_refusal->>'courier_name' = 'Diego Bike', 'painel vê a recusa';
  -- reatribui a B, que aceita e sai; 5 códigos errados bloqueiam; a equipe conclui pelo painel
  perform public.assign_delivery(d.id, (select v::uuid from tk where k = 'b_id'));
  insert into tk values ('code2', d.confirm_code);
end $$;
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-00000000000b';
do $$ declare id uuid := (select v::uuid from tk where k = 'd2'); ok boolean; begin
  perform public.courier_me_respond(id, true);
  perform public.courier_me_pickup(id);
  for i in 1..5 loop perform public.courier_me_deliver(id, 'xxxx'); end loop;
  begin perform public.courier_me_deliver(id, (select v from tk where k = 'code2')); ok := false;
  exception when others then ok := sqlerrm = 'CODIGO_BLOQUEADO'; end;
  assert ok, 'bloqueia após 5 tentativas';
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
do $$ begin
  perform public.set_delivery_status((select v::uuid from tk where k = 'd2'), 'entregue');
  assert (select status from public.deliveries where id = (select v::uuid from tk where k = 'd2')) = 'entregue', 'equipe conclui manualmente';
  perform public.unlink_courier_login((select v::uuid from tk where k = 'b_id'));
end $$;
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-00000000000b';
do $$ declare ok boolean; begin
  begin perform public.courier_me(); ok := false; exception when insufficient_privilege then ok := true; end;
  assert ok, 'acesso removido';
end $$;
reset role;
select 'DELIVERIES_TESTS_PASSED' as result;
