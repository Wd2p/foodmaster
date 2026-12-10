-- Testes do módulo Mesas (rodar depois de 10_behavior.sql)
\set ON_ERROR_STOP 1
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
do $$ declare v jsonb; t jsonb; tab uuid; ok boolean; begin
  v := public.tables_overview('11111111-1111-1111-1111-111111111111');
  assert jsonb_array_length(v->'tables') = 2, 'duas mesas';
  select x into t from jsonb_array_elements(v->'tables') x where x->>'label' = 'Mesa 1';
  assert t->'tab' is not null, 'mesa 1 aberta';
  assert (t->'tab'->>'subtotal_cents')::int = 19200, 'consumo mesa 1';
  assert (t->'tab'->>'total_cents')::int = 21120, 'total com 10% de serviço';
  assert jsonb_array_length(t->'tab'->'orders') = 1;
  tab := (t->'tab'->>'id')::uuid;

  perform public.set_tab_info(tab, 'Cliente alérgico a camarão', 3);
  v := public.tables_overview('11111111-1111-1111-1111-111111111111');
  select x into t from jsonb_array_elements(v->'tables') x where x->>'label' = 'Mesa 1';
  assert t->'tab'->>'notes' = 'Cliente alérgico a camarão' and (t->'tab'->>'people_count')::int = 3;

  perform public.close_tab(tab, null, 'Pix');
  v := public.tables_overview('11111111-1111-1111-1111-111111111111');
  select x into t from jsonb_array_elements(v->'tables') x where x->>'label' = 'Mesa 1';
  assert t->'tab' = 'null'::jsonb or t->'tab' is null, 'mesa 1 livre após fechar';
  assert (v->>'closed_today')::int = 1 and (v->>'closed_today_total_cents')::int = 21120, 'fechada hoje';
end $$;
-- intruso não vê mesas de outro restaurante
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000003';
do $$ declare ok boolean; begin
  begin perform public.tables_overview('11111111-1111-1111-1111-111111111111'); ok := false; exception when others then ok := true; end;
  assert ok, 'intruso bloqueado';
end $$;
reset role;
select 'TABLES_TESTS_PASSED' as result;
