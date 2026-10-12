begin;
alter table public.project_members add column vendor_view_task_ids uuid[] default null;

-- NULL preserves existing behavior; [] intentionally exposes no tasks.
create function public.vendor_custom_task_visible(p_task_id uuid, p_project_id uuid)
returns boolean language plpgsql stable security definer
set search_path = public set row_security = off as $$
declare roots uuid[];
begin
  select vendor_view_task_ids into roots from public.project_members
    where project_id = p_project_id and user_id = auth.uid() and role = 'vendor';
  if roots is null then return null; end if;
  return exists (
    with recursive ancestors as (
      select id, parent_task_id, array[id] path from public.tasks where id = p_task_id and project_id = p_project_id
      union all
      select t.id, t.parent_task_id, a.path || t.id from ancestors a join public.tasks t on t.id = a.parent_task_id
      where t.project_id = p_project_id and not t.id = any(a.path)
    ) select 1 from ancestors where id = any(roots)
  );
end;
$$;
revoke all on function public.vendor_custom_task_visible(uuid,uuid) from public, anon;
grant execute on function public.vendor_custom_task_visible(uuid,uuid) to authenticated;
create policy vendor_custom_read on public.tasks for select to authenticated
  using (public.vendor_custom_task_visible(id, project_id) is true);
create policy vendor_view_select_limit on public.tasks as restrictive for select to authenticated
  using (coalesce(public.vendor_custom_task_visible(id, project_id), true));
create policy vendor_view_update_limit on public.tasks as restrictive for update to authenticated
  using (coalesce(public.vendor_custom_task_visible(id, project_id), true))
  with check (coalesce(public.vendor_custom_task_visible(id, project_id), true));
create policy vendor_view_delete_limit on public.tasks as restrictive for delete to authenticated
  using (coalesce(public.vendor_custom_task_visible(id, project_id), true));
create policy vendor_view_insert_limit on public.tasks as restrictive for insert to authenticated
  with check (coalesce(public.vendor_custom_task_visible(parent_task_id, project_id), true));

create function public.validate_vendor_view_scope() returns trigger language plpgsql security definer
set search_path = public set row_security = off as $$
begin
  if tg_op = 'UPDATE' and new.vendor_view_task_ids is not distinct from old.vendor_view_task_ids then return new; end if;
  if new.vendor_view_task_ids is null then
    if tg_op = 'INSERT' then return new; end if;
  end if;
  if auth.uid() is not null and not public.is_project_member(new.project_id, auth.uid(), array['owner']) then
    raise exception '閲覧範囲の変更はオーナーのみ可能です。' using errcode='42501';
  end if;
  if new.vendor_view_task_ids is not null and (new.role <> 'vendor' or exists (
    select 1 from unnest(new.vendor_view_task_ids) as selected(task_id)
    where not exists(select 1 from public.tasks t where t.id = selected.task_id and t.project_id = new.project_id)
  )) then raise exception 'このプロジェクトのベンダーと工程を指定してください。'; end if;
  return new;
end;
$$;
create trigger validate_vendor_view_scope before insert or update on public.project_members
for each row execute function public.validate_vendor_view_scope();

-- Invoker SELECT obeys the current view scope. Hidden ancestors are used only
-- by the existing scope function; no hidden task contents are returned.
create function public.vendor_task_access(p_project_id uuid)
returns table(id uuid, edit boolean, "create" boolean) language sql stable security invoker
set search_path = public as $$
  select t.id,
    t.assignee_id is null and public.in_assigned_task_scope(t.parent_task_id, t.project_id),
    public.in_assigned_task_scope(t.id, t.project_id)
  from public.tasks t where t.project_id = p_project_id;
$$;
revoke all on function public.vendor_task_access(uuid) from public, anon;
grant execute on function public.vendor_task_access(uuid) to authenticated;
commit;
