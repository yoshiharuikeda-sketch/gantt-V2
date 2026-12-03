create table public.project_appearance (
  project_id uuid primary key references public.projects(id) on delete cascade,
  preferences jsonb not null check (jsonb_typeof(preferences) = 'object'),
  version integer not null default 1 check (version > 0)
);

alter table public.project_appearance enable row level security;
revoke all on public.project_appearance from anon, authenticated;
grant select, insert, update on public.project_appearance to authenticated;
grant all on public.project_appearance to service_role;

create policy project_appearance_read on public.project_appearance for select to authenticated
  using (public.is_project_member(project_id, auth.uid(), null));
create policy project_appearance_insert on public.project_appearance for insert to authenticated
  with check (public.is_project_member(project_id, auth.uid(), array['owner', 'editor']));
create policy project_appearance_update on public.project_appearance for update to authenticated
  using (public.is_project_member(project_id, auth.uid(), array['owner', 'editor']))
  with check (public.is_project_member(project_id, auth.uid(), array['owner', 'editor']));
