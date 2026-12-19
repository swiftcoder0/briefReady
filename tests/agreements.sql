-- Run in a transaction against a migrated test project. No fixture records persist.
begin;
insert into auth.users(id) values ('2e665339-91b1-4b92-9089-5b01921e2c27'),('93ac4a42-d77b-4666-a5cc-55129108ab42');
set local role authenticated;
set local request.jwt.claims='{"sub":"2e665339-91b1-4b92-9089-5b01921e2c27","role":"authenticated"}';
insert into public.briefready_projects(id,document) values('ed9690f5-072a-41b9-8a10-882b45aa4dbe','{"id":"ed9690f5-072a-41b9-8a10-882b45aa4dbe","memory":"private memo"}');
do $$
declare p uuid:='ed9690f5-072a-41b9-8a10-882b45aa4dbe'; v uuid;
begin
  v:=public.briefready_manage_agreement(p,1,0,'Clinic','Doctors and booking',array['Doctors','booking'],null);
  perform set_config('test.agreement',(select token::text from public.briefready_agreements where id=v),true);
  if has_table_privilege('authenticated','public.briefready_agreements','update') or has_table_privilege('authenticated','public.briefready_agreements','insert') then raise exception 'direct write';end if;
end $$;
set local request.jwt.claims='{"sub":"93ac4a42-d77b-4666-a5cc-55129108ab42","role":"authenticated"}';
do $$begin
  if exists(select 1 from public.briefready_agreements) then raise exception 'other owner';end if;
  begin
    perform public.briefready_manage_agreement('ed9690f5-072a-41b9-8a10-882b45aa4dbe',1,1,'Clinic','test',array['test'],null);
    raise exception 'foreign project';
  exception when raise_exception then if sqlerrm not like 'Reload the latest%' then raise;end if; end;
end$$;
set local role anon;
do $$declare l uuid:=current_setting('test.agreement')::uuid; r jsonb;
begin
  r:=public.briefready_client_agreement(l);
  if r is null or r ? 'project_id' or r ? 'token' or r::text like '%private memo%' or has_table_privilege('anon','public.briefready_agreements','select') then raise exception 'exposure';end if;
  if public.briefready_client_agreement(l,array['accept'],'Sam','',true) is not null
    or public.briefready_client_agreement(l,array['accept','accept'],'Sam','',false) is not null
    or public.briefready_client_agreement(l,array['accept','reject'],'Sam','',false) is not null
    or public.briefready_client_agreement(l,array['accept','reject'],'Sam','Change',true) is not null
    then raise exception 'invalid response accepted'; end if;
  r:=public.briefready_client_agreement(l,array['accept','reject'],'Sam','Use a form',false);
  if r->>'status' is distinct from 'changes' or public.briefready_client_agreement(l,array['accept','accept'],'Sam','',true) is not null then raise exception 'replay';end if;
end$$;
set local role authenticated;
set local request.jwt.claims='{"sub":"2e665339-91b1-4b92-9089-5b01921e2c27","role":"authenticated"}';
do $$declare p uuid:='ed9690f5-072a-41b9-8a10-882b45aa4dbe'; v uuid; l uuid;
begin
  if (select feedback from public.briefready_agreements where project_id=p and version=1) is distinct from 'Use a form' then raise exception 'missing feedback';end if;
  v:=public.briefready_manage_agreement(p,1,1,'Clinic','Doctors and form',array['Doctors','form'],null);
  select token into l from public.briefready_agreements where id=v;
  perform public.briefready_manage_agreement(p,1,2,'Clinic','Doctors and request form',array['Doctors','request form'],null);
  if public.briefready_client_agreement(l) is not null then raise exception 'superseded';end if;
  perform set_config('test.agreement',(select token::text from public.briefready_agreements where project_id=p and version=3),true);
  update public.briefready_projects set document=document||'{"edited":"Newer draft"}' where id=p;
  begin
    perform public.briefready_manage_agreement(p,1,3,'Clinic','test',array['test'],null);
    raise exception 'stale revision';
  exception when raise_exception then if sqlerrm not like 'Reload the latest%' then raise;end if;end;
end $$;
set local role anon;
do $$declare l uuid:=current_setting('test.agreement')::uuid; r jsonb;
begin
  r:=public.briefready_client_agreement(l,array['accept','accept'],'Sam','',true);
  if r->>'status' is distinct from 'approved' or r->>'brief' is distinct from 'Doctors and request form' or r->>'submitted_at' is null or public.briefready_client_agreement(l) is not null then raise exception 'approval';end if;
end$$;
set local role authenticated;
do $$declare p uuid:='ed9690f5-072a-41b9-8a10-882b45aa4dbe'; v uuid; l uuid;
begin
  v:=public.briefready_manage_agreement(p,2,3,'Clinic','Newer draft',array['Newer draft'],null);
  select token into l from public.briefready_agreements where id=v;
  perform public.briefready_manage_agreement(p,null,null,null,null,null,v);
  if public.briefready_client_agreement(l) is not null or (select count(*) from public.briefready_agreements where project_id=p and status='approved')<>1 then raise exception 'revocation';end if;
end$$;
select 'owner isolation, consent, rejection, revision, stale saves, approval, replay, revocation passed' as result;
rollback;
