create table public.briefready_reviews (
  token uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.briefready_projects(id) on delete cascade,
  questions text[] not null check (cardinality(questions) between 1 and 7 and octet_length(questions::text)<=16000),
  replies text[], submitted_at timestamptz,
  expires_at timestamptz not null default now()+interval '7 days',
  created_at timestamptz not null default now()
);
create index briefready_reviews_project on public.briefready_reviews(project_id,created_at desc);
alter table public.briefready_reviews enable row level security;
revoke all on public.briefready_reviews from public,anon,authenticated;
grant select,delete,insert(project_id,questions) on public.briefready_reviews to authenticated;
create policy owner_reviews on public.briefready_reviews to authenticated
 using (exists(select 1 from public.briefready_projects p where p.id=project_id and p.owner_id=(select auth.uid())))
 with check (exists(select 1 from public.briefready_projects p where p.id=project_id and p.owner_id=(select auth.uid())));

-- A link grants read access to prompts only and exactly one submission.
create schema briefready_private;
revoke all on schema briefready_private from public;
grant usage on schema briefready_private to anon,authenticated;
create function briefready_private.review(link uuid, answers text[] default null)
returns text[] language plpgsql security definer set search_path='' as $$
declare prompts text[];
begin
  if answers is null then
    select questions into prompts from public.briefready_reviews
     where token=link and submitted_at is null and expires_at>now();
  elsif array_ndims(answers)=1 and cardinality(answers) between 1 and 7
    and not exists(select 1 from unnest(answers) a where a is null or length(a)>4000)
    and exists(select 1 from unnest(answers) a where btrim(a)<>'') then
    update public.briefready_reviews set replies=answers,submitted_at=now()
      where token=link and submitted_at is null and expires_at>now()
        and cardinality(answers)=cardinality(questions) returning questions into prompts;
  end if;
  return prompts;
end $$;
revoke all on function briefready_private.review(uuid,text[]) from public;
grant execute on function briefready_private.review(uuid,text[]) to anon,authenticated;
create function public.briefready_review(link uuid, answers text[] default null)
returns text[] language sql security invoker set search_path='' as $$
 select briefready_private.review(link, answers);
$$;
revoke all on function public.briefready_review(uuid,text[]) from public;
grant execute on function public.briefready_review(uuid,text[]) to anon,authenticated;
