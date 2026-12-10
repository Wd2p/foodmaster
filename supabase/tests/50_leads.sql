\set ON_ERROR_STOP 1
set role anon;
do $$ declare ok boolean; begin
  perform public.submit_lead('{"name":"Ana","whatsapp":"(62) 99999-1234","restaurant":"Bistrô da Ana","consent":true,"utm":{"utm_source":"meta","x":"lixo"}}');
  perform public.submit_lead('{"name":"Ana","whatsapp":"62999991234","restaurant":"Bistrô da Ana","consent":true}'); -- duplicado: ignorado
  begin perform public.submit_lead('{"name":"Bia","whatsapp":"123","restaurant":"X Bar","consent":true}'); ok := false; exception when others then ok := true; end;
  assert ok, 'whatsapp inválido';
  begin perform public.submit_lead('{"name":"Bia","whatsapp":"62988887777","restaurant":"X Bar"}'); ok := false; exception when others then ok := true; end;
  assert ok, 'sem consentimento';
  begin perform 1 from public.leads; ok := false; exception when others then ok := true; end;
  assert ok, 'anon não lê leads';
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.leads) = 1, 'um lead (dedupe)';
  assert (select utm from public.leads) = '{"utm_source":"meta"}'::jsonb, 'utm filtrada';
end $$;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
do $$ begin assert (select count(*) from public.leads) = 0, 'dono de restaurante não vê leads da agência'; end $$;
reset role;
select 'LEADS_TESTS_PASSED' as result;
