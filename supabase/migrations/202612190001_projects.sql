-- Apply once in a dedicated Supabase project. Phase 2 is owner-only.
begin;
create table public.briefready_projects (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  revision integer not null default 1 check (revision>0),
  document jsonb not null check (jsonb_typeof(document)='object' and document ? 'id'
    and document->>'id' is not null and document->>'id'=id::text),
  updated_at timestamptz not null default now()
);
create index briefready_owner_updated on public.briefready_projects(owner_id,updated_at desc);
alter table public.briefready_projects enable row level security;
revoke all on public.briefready_projects from public, anon, authenticated;
grant select, delete, insert(id,document), update(document) on public.briefready_projects to authenticated;
create policy own_projects on public.briefready_projects for all to authenticated
using ((select auth.uid())=owner_id) with check ((select auth.uid())=owner_id);

create function public.briefready_stamp() returns trigger language plpgsql
set search_path='' as $$
begin
  new.revision := old.revision+1;
  new.updated_at := now();
  return new;
end;
$$;
create trigger briefready_update before update on public.briefready_projects
  for each row execute function public.briefready_stamp();
commit;
