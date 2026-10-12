begin;

-- Remove tasks while memberships still exist, so assignment guards retain
-- their authorization context. Every delete rolls back if any step fails.
create or replace function public.delete_owned_project(p_project_id uuid)
returns uuid language plpgsql security definer
set search_path = public set row_security = off as $$
declare deleted_id uuid;
begin
  if auth.uid() is null then
    raise exception 'ログインしてください。' using errcode = '42501';
  end if;
  perform 1 from public.projects
    where id = p_project_id and owner_id = auth.uid() for update;
  if not found then
    raise exception '削除する権限がないか、プロジェクトが見つかりません。' using errcode = '42501';
  end if;
  delete from public.tasks where project_id = p_project_id;
  delete from public.projects where id = p_project_id returning id into deleted_id;
  -- project_members and the remaining related rows use ON DELETE CASCADE.
  return deleted_id;
end;
$$;
revoke all on function public.delete_owned_project(uuid) from public, anon;
grant execute on function public.delete_owned_project(uuid) to authenticated;

commit;
