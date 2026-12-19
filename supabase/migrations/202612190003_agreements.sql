-- The project owner can read the ledger. Only the narrowly scoped functions
-- below can issue, revoke or answer a snapshot. A token is never a receipt ID.
create table public.briefready_agreements (
  id uuid primary key default gen_random_uuid(),
  token uuid not null unique default gen_random_uuid(),
  project_id uuid not null references public.briefready_projects(id) on delete cascade,
  version integer not null,
  title text not null,
  brief text not null,
  items text[] not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '7 days',
  status text not null default 'pending' check(status in ('pending','approved','changes','revoked','expired')),
  submitted_at timestamptz,
  signer text,
  decisions text[],
  feedback text,
  unique(project_id,version)
);
alter table public.briefready_agreements enable row level security;
revoke all on public.briefready_agreements from public,anon,authenticated;
grant select on public.briefready_agreements to authenticated;
create policy read_own_agreements on public.briefready_agreements for select to authenticated
 using(exists(select 1 from public.briefready_projects p where p.id=project_id and p.owner_id=(select auth.uid())));

create function briefready_private.manage_agreement(
  project uuid, expected integer, previous integer, title_text text, draft_text text, work text[], revoke_id uuid
) returns uuid language plpgsql security definer set search_path='' as $$
declare latest integer; result uuid;
begin
  perform 1 from public.briefready_projects p where p.id=project and p.owner_id=auth.uid()
    and (revoke_id is not null or p.revision=expected) for update;
  if not found then raise exception 'Reload the latest project before sharing.'; end if;
  if revoke_id is not null then
    update public.briefready_agreements set status='revoked'
      where project_id=project and id=revoke_id and status='pending' returning id into result;
    return result;
  end if;
  select coalesce(max(version),0) into latest from public.briefready_agreements where project_id=project;
  if latest is distinct from previous then raise exception 'Refresh the agreement history first.'; end if;
  if coalesce(length(btrim(title_text)),0) not between 1 and 200
    or coalesce(length(btrim(draft_text)),0) not between 1 and 80000
    or coalesce(cardinality(work),0) not between 1 and 100 or array_ndims(work)<>1
    or exists(select 1 from unnest(work) w where w is null or length(btrim(w)) not between 1 and 1500
      or strpos(draft_text,w)=0) then raise exception 'Invalid project snapshot.'; end if;
  update public.briefready_agreements set status=case when expires_at<=now() then 'expired' else 'revoked' end
    where project_id=project and status='pending';
  insert into public.briefready_agreements(project_id,version,title,brief,items)
    values(project,latest+1,title_text,draft_text,work) returning id into result;
  return result;
end $$;

create function public.briefready_manage_agreement(project uuid, expected integer, previous integer,
  title_text text, draft_text text, work text[], revoke_id uuid)
returns uuid language sql security invoker set search_path='' as $$
  select briefready_private.manage_agreement(project,expected,previous,title_text,draft_text,work,revoke_id);
$$;

create function briefready_private.client_agreement(link uuid, choices text[], client_name text, note text, consent boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.briefready_agreements; approved boolean;
begin
  if choices is null then
    select * into a from public.briefready_agreements where token=link and status='pending' and expires_at>now();
    if not found then return null; end if;
  else
    if array_ndims(choices) is distinct from 1 or cardinality(choices) not between 1 and 100
      or exists(select 1 from unnest(choices) c where c is null or c not in ('accept','reject'))
      or coalesce(length(btrim(client_name)),0) not between 1 and 100
      or client_name ~ '[[:cntrl:]]' or length(coalesce(note,''))>3000 then return null; end if;
    approved := not ('reject'=any(choices));
    if (approved and consent is not true) or (not approved and (consent is true or coalesce(note,'') !~ '[^[:space:]]'))
      then return null; end if;
    update public.briefready_agreements set status=case when approved then 'approved' else 'changes' end,
      decisions=choices, signer=btrim(client_name), feedback=btrim(coalesce(note,'')),submitted_at=clock_timestamp()
      where token=link and status='pending' and expires_at>clock_timestamp() and cardinality(items)=cardinality(choices)
      returning * into a;
    if not found then return null; end if;
  end if;
  return to_jsonb(a)-'token'-'project_id';
end $$;
create function public.briefready_client_agreement(link uuid,choices text[] default null,client_name text default null,
  note text default null,consent boolean default false)
returns jsonb language sql security invoker set search_path='' as $$
  select briefready_private.client_agreement(link,choices,client_name,note,consent);
$$;

revoke all on function briefready_private.manage_agreement(uuid,integer,integer,text,text,text[],uuid),
 public.briefready_manage_agreement(uuid,integer,integer,text,text,text[],uuid) from public,anon,authenticated;
grant execute on function briefready_private.manage_agreement(uuid,integer,integer,text,text,text[],uuid),
 public.briefready_manage_agreement(uuid,integer,integer,text,text,text[],uuid) to authenticated;
revoke all on function briefready_private.client_agreement(uuid,text[],text,text,boolean),
 public.briefready_client_agreement(uuid,text[],text,text,boolean) from public;
grant execute on function briefready_private.client_agreement(uuid,text[],text,text,boolean),
 public.briefready_client_agreement(uuid,text[],text,text,boolean) to anon,authenticated;
