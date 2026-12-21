begin;
create table public.task_reviews (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  review_date date not null,
  entries jsonb not null default '{}' check (jsonb_typeof(entries) = 'object'),
  closed boolean not null default false,
  version integer not null default 1 check (version > 0),
  unique (project_id, review_date)
);
alter table public.task_reviews enable row level security;
revoke all on public.task_reviews from anon, authenticated;
grant select, insert on public.task_reviews to authenticated;
grant update (entries, closed, version) on public.task_reviews to authenticated;
grant all on public.task_reviews to service_role;
create policy task_reviews_read on public.task_reviews for select to authenticated
  using (public.is_project_member(project_id, (select auth.uid()), array['owner','editor','viewer']));
create policy task_reviews_insert on public.task_reviews for insert to authenticated
  with check (public.is_project_member(project_id, (select auth.uid()), array['owner','editor']) and not closed);
create policy task_reviews_update on public.task_reviews for update to authenticated
  using (not closed and public.is_project_member(project_id, (select auth.uid()), array['owner','editor']))
  with check (public.is_project_member(project_id, (select auth.uid()), array['owner','editor']));
notify pgrst, 'reload schema';
commit;
