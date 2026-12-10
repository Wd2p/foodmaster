-- Testes de acessos da equipe e conectores (rodar depois de 10_behavior.sql)
\set ON_ERROR_STOP 1
insert into auth.users values ('aaaaaaaa-0000-0000-0000-000000000004', 'gerente@demo');
insert into public.restaurant_members values ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000004', 'manager', now());
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000004'; -- gerente
do $$ declare ok boolean; v jsonb; begin
  assert (select count(*) from public.list_members('11111111-1111-1111-1111-111111111111')) = 3, 'lista 3 acessos';
  assert (select email from public.list_members('11111111-1111-1111-1111-111111111111') where role = 'kitchen') = 'cozinha@demo';
  perform public.set_member_role('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000002', 'cashier');
  begin perform public.set_member_role('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000002', 'owner'); ok := false;
  exception when others then ok := true; end;
  assert ok, 'gerente não promove a dono';
  begin perform public.remove_member('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000001'); ok := false;
  exception when others then ok := true; end;
  assert ok, 'gerente não remove dono';
  begin perform public.remove_member('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000004'); ok := false;
  exception when others then ok := true; end;
  assert ok, 'não remove o próprio acesso';
  v := public.connector_status('11111111-1111-1111-1111-111111111111');
  assert v::text not like '%token%' or v ? 'meta_capi', 'sem segredo';
  perform public.set_meta_capi_token('11111111-1111-1111-1111-111111111111', 'EAAsegredo', null);
  v := public.connector_status('11111111-1111-1111-1111-111111111111');
  assert (v->>'meta_capi')::boolean and v::text not like '%EAAsegredo%', 'status sem expor token';
  perform public.disconnect_meta('11111111-1111-1111-1111-111111111111');
  assert not (public.connector_status('11111111-1111-1111-1111-111111111111')->>'meta_capi')::boolean, 'desconectado';
  begin perform public._user_id_by_email('dono@demo'); ok := false; exception when others then ok := true; end;
  assert ok, 'busca por e-mail só para o servidor';
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000002'; -- caixa (ex-cozinha)
do $$ declare ok boolean; begin
  begin perform public.list_members('11111111-1111-1111-1111-111111111111'); ok := false; exception when others then ok := true; end;
  assert ok, 'caixa não vê acessos';
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001'; -- dono
do $$ begin
  perform public.remove_member('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000002');
  assert (select count(*) from public.list_members('11111111-1111-1111-1111-111111111111')) = 2, 'dono remove acesso';
end $$;
reset role;
select 'TEAM_TESTS_PASSED' as result;
