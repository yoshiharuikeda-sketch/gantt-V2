begin;

alter table public.tasks add constraint tasks_id_project_id_unique unique (id, project_id);

create table public.project_drive_materials (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  task_id uuid,
  file_id text not null check (char_length(file_id) between 1 and 256 and file_id ~ '^[A-Za-z0-9_-]+$'),
  name text not null check (char_length(name) between 1 and 512 and btrim(name) <> '' and name !~ '[[:cntrl:]]'),
  mime_type text not null check (mime_type ~ '^[A-Za-z0-9][A-Za-z0-9.+_-]{0,126}/[A-Za-z0-9][A-Za-z0-9.+_-]{0,126}$'),
  resource_key text check (char_length(resource_key) between 1 and 512 and resource_key ~ '^[A-Za-z0-9_-]+$'),
  created_at timestamptz not null default now(),
  foreign key (task_id, project_id) references public.tasks(id, project_id) on delete cascade,
  unique nulls not distinct (project_id, task_id, file_id)
);

alter table public.project_drive_materials enable row level security;
revoke all on public.project_drive_materials from anon, authenticated;
grant select, insert, delete on public.project_drive_materials to authenticated;
grant all on public.project_drive_materials to service_role;

create policy drive_materials_read on public.project_drive_materials for select to authenticated
  using (
    case when task_id is null then
      public.is_project_member(project_id, (select auth.uid()), array['owner','editor','viewer'])
    else
      public.is_project_member(project_id, (select auth.uid()), null)
      and exists (select 1 from public.tasks t where t.id = project_drive_materials.task_id and t.project_id = project_drive_materials.project_id)
    end
  );

create policy drive_materials_insert on public.project_drive_materials for insert to authenticated
  with check (public.is_project_member(project_id, (select auth.uid()), array['owner','editor']));

create policy drive_materials_delete on public.project_drive_materials for delete to authenticated
  using (public.is_project_member(project_id, (select auth.uid()), array['owner','editor']));

notify pgrst, 'reload schema';

commit;
