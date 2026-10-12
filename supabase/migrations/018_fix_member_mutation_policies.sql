begin;
alter function public.is_project_member(uuid, uuid, text[]) set search_path = public;
alter function public.is_project_member(uuid, uuid, text[]) set row_security = off;
-- Avoid self-referencing RLS and bind authorization to the target project.
alter policy project_members_delete on public.project_members
  using (user_id <> auth.uid() and public.is_project_member(project_id, auth.uid(), array['owner']));
alter policy project_members_update on public.project_members
  using (public.is_project_member(project_id, auth.uid(), array['owner']))
  with check (public.is_project_member(project_id, auth.uid(), array['owner']));
commit;
