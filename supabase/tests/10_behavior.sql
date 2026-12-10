-- Testes de comportamento (rodar após migrations + seed). Falha = exceção.
\set ON_ERROR_STOP 1
insert into auth.users values ('aaaaaaaa-0000-0000-0000-000000000001', 'dono@demo'),
                              ('aaaaaaaa-0000-0000-0000-000000000002', 'cozinha@demo'),
                              ('aaaaaaaa-0000-0000-0000-000000000003', 'intruso@outro');
insert into public.restaurant_members values
 ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000001', 'owner', now()),
 ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000002', 'kitchen', now());
-- segundo restaurante (isolamento)
insert into public.restaurants (id, slug, name) values ('99999999-9999-9999-9999-999999999999', 'outro-rest', 'Outro');
insert into public.restaurant_members values ('99999999-9999-9999-9999-999999999999', 'aaaaaaaa-0000-0000-0000-000000000003', 'owner', now());
insert into public.printers (restaurant_id, name, sector, host) values
 ('11111111-1111-1111-1111-111111111111', 'Cozinha', 'cozinha', '192.168.0.50'),
 ('11111111-1111-1111-1111-111111111111', 'Bar', 'bar', '192.168.0.51');

-- ===== Cliente anônimo =====
set role anon;
do $$ declare m jsonb; r jsonb; s jsonb; t jsonb; ok boolean;
begin
  m := public.get_table_menu('mesa1demo');
  assert jsonb_array_length(m->'products') = 4, 'menu deve ter 4 produtos';
  assert m->'table'->>'label' = 'Mesa 1';

  -- cliente tenta mandar preço adulterado: é ignorado
  r := public.place_order('mesa1demo',
        '[{"product_id":"55555555-0000-0000-0000-000000000003","quantity":2,"price_cents":1},
          {"product_id":"55555555-0000-0000-0000-000000000004","quantity":1,"notes":"sem gelo"}]',
        'Carla', null, '{"utm_source":"facebook","utm_campaign":"natal","fbp":"fb.1.123"}');
  assert (r->>'subtotal_cents')::int = 2*8900 + 1400, 'subtotal recalculado no servidor: ' || (r->>'subtotal_cents');
  assert r->>'short_code' = '001';

  s := public.get_order_status(r->>'public_token');
  assert s->>'status' = 'recebido' and jsonb_array_length(s->'items') = 2;
  assert (s->>'max_prep_time_min')::int = 30;

  t := public.get_table_tab('mesa1demo');
  assert (t->>'subtotal_cents')::int = 19200, 'conta da mesa';

  -- mesa inválida
  begin perform public.place_order('naoexiste', '[{"product_id":"55555555-0000-0000-0000-000000000001","quantity":1}]'); ok := false;
  exception when others then ok := true; end;
  assert ok, 'mesa invalida deveria falhar';

  -- produto de outro restaurante / inexistente
  begin perform public.place_order('mesa1demo', '[{"product_id":"00000000-0000-0000-0000-000000000000","quantity":1}]'); ok := false;
  exception when others then ok := true; end;
  assert ok, 'produto invalido deveria falhar';

  -- quantidade inválida
  begin perform public.place_order('mesa1demo', '[{"product_id":"55555555-0000-0000-0000-000000000001","quantity":0}]'); ok := false;
  exception when others then ok := true; end;
  assert ok, 'quantidade 0 deveria falhar';
end $$;

-- anon não lê pedidos nem mesas diretamente
do $$ declare ok boolean; begin
  begin perform 1 from public.orders; ok := false; exception when insufficient_privilege then ok := true; end;
  assert ok, 'anon nao pode ler orders';
  begin perform 1 from public.dining_tables; ok := false; exception when insufficient_privilege then ok := true; end;
  assert ok, 'anon nao pode listar mesas (qr tokens)';
  begin insert into public.products (restaurant_id, category_id, name, price_cents) values ('11111111-1111-1111-1111-111111111111','44444444-0000-0000-0000-000000000001','x',1); ok := false;
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'anon nao pode cadastrar produto';
end $$;
reset role;

-- impressão: 2 jobs (cozinha + bar)
do $$ begin
  assert (select count(*) from public.print_jobs) = 2, 'deveria gerar 1 job por setor';
end $$;

-- ===== Equipe da cozinha =====
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000002';
do $$ declare oid uuid; ok boolean; begin
  select id into oid from public.orders limit 1;
  assert oid is not null, 'cozinha enxerga pedidos';
  perform public.set_order_status(oid, 'em_preparo');
  perform public.set_order_status(oid, 'pronto');
  -- transição inválida
  begin perform public.set_order_status(oid, 'recebido'); ok := false; exception when others then ok := true; end;
  assert ok, 'pronto -> recebido deveria falhar';
  -- cozinha não vê relatório financeiro
  begin perform * from public.report_waiter_commission('11111111-1111-1111-1111-111111111111', current_date, current_date); ok := false;
  exception when others then ok := true; end;
  assert ok, 'cozinha nao acessa comissoes';
  -- cozinha não edita cardápio
  update public.products set price_cents = 1 where id = '55555555-0000-0000-0000-000000000003';
  assert (select price_cents from public.products where id = '55555555-0000-0000-0000-000000000003') = 8900, 'cozinha nao altera preco';
end $$;

-- ===== Intruso de outro restaurante =====
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000003';
do $$ declare ok boolean; begin
  assert (select count(*) from public.orders) = 0, 'intruso nao ve pedidos de outro restaurante';
  assert (select count(*) from public.staff) = 0, 'intruso nao ve equipe';
  begin perform public.set_order_status((select id from public.orders limit 1), 'entregue'); ok := false;
  exception when others then ok := true; end;
  assert ok;
  begin perform public.create_print_agent('11111111-1111-1111-1111-111111111111', 'hack'); ok := false;
  exception when others then ok := true; end;
  assert ok, 'intruso nao cria agente';
end $$;

-- ===== Dono: relatórios + agente de impressão =====
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
create temp table tok as select public.create_print_agent('11111111-1111-1111-1111-111111111111', 'PC Caixa') as t;
reset role; grant select on tok to anon; set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
do $$ declare c record; w record; tp record; ok boolean; begin
  insert into public.external_orders (restaurant_id, channel, external_id, ordered_at, gross_cents, orders_count, source)
  values ('11111111-1111-1111-1111-111111111111', 'ifood', 'dia-hoje', now(), 25000, 5, 'manual');
  insert into public.external_order_items (external_order_id, restaurant_id, product_id, name, quantity, total_cents)
  select id, restaurant_id, '55555555-0000-0000-0000-000000000003', 'Picanha na brasa', 3, 26700 from public.external_orders;

  select * into c from public.report_daily_channels('11111111-1111-1111-1111-111111111111', current_date - 1, current_date + 1) where channel = 'ifood';
  assert c.orders = 5 and c.revenue_cents = 25000, 'ifood no painel';
  select * into c from public.report_daily_channels('11111111-1111-1111-1111-111111111111', current_date - 1, current_date + 1) where channel = 'salao';
  assert c.orders = 1 and c.revenue_cents = 19200, 'salao no painel';

  select * into w from public.report_waiter_commission('11111111-1111-1111-1111-111111111111', current_date - 1, current_date + 1) where waiter_name = 'Ana';
  assert w.commission_pct = 8 and w.commission_cents = 1536, 'comissao 8% de 192,00 = 15,36: ' || w.commission_cents;

  select * into tp from public.report_top_products('11111111-1111-1111-1111-111111111111', current_date - 1, current_date + 1) limit 1;
  assert tp.name = 'Picanha na brasa' and tp.quantity = 5 and tp.salao_qty = 2 and tp.delivery_qty = 3, 'top produto soma canais';

  -- token do agente não é legível
  begin perform token_hash from public.print_agents; ok := false; exception when insufficient_privilege then ok := true; end;
  assert ok, 'token_hash protegido';
end $$;
reset role;

-- ===== Agente de impressão (anon com token) =====
set role anon;
do $$ declare r jsonb; j jsonb; ok boolean; begin
  r := public.agent_claim_jobs((select t from tok), 10);
  assert jsonb_array_length(r->'jobs') = 2, 'agente pega 2 jobs';
  for j in select * from jsonb_array_elements(r->'jobs') loop
    assert jsonb_array_length(j->'printers') = 1, 'cada setor com sua impressora';
    perform public.agent_finish_job((select t from tok), (j->>'id')::uuid, true);
  end loop;
  begin perform public.agent_claim_jobs('token-falso'); ok := false; exception when others then ok := true; end;
  assert ok, 'token falso rejeitado';
end $$;
reset role;
do $$ begin assert (select count(*) from public.print_jobs where status = 'impresso') = 2; end $$;
select 'ALL_TESTS_PASSED' as result;
