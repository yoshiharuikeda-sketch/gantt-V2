begin;
-- The original unqualified id resolved to project_members.id, not projects.id.
drop policy if exists projects_update on public.projects;
create policy projects_update on public.projects for update to authenticated
using (public.is_project_member(projects.id, auth.uid(), array['owner','editor']))
with check (public.is_project_member(projects.id, auth.uid(), array['owner','editor']));

-- Basic information editing must not transfer ownership via direct DB calls.
create or replace function public.guard_project_identity()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null and (new.id is distinct from old.id or new.owner_id is distinct from old.owner_id) then
    raise exception '基本情報の編集で所有者は変更できません。' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists guard_project_identity on public.projects;
create trigger guard_project_identity before update on public.projects
for each row execute function public.guard_project_identity();
commit;
