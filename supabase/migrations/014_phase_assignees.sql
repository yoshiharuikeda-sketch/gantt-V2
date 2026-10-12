begin;

-- The existing single assignee is a phase responsibility. Keep it when the last
-- child is deleted, so that the responsible member can create children again.
create or replace function public.in_assigned_task_scope(p_task_id uuid, p_project_id uuid)
returns boolean language sql stable security definer
set search_path = public set row_security = off as $$
  with recursive ancestors as (
    select id, parent_task_id, assignee_id, array[id] as path
    from public.tasks where id = p_task_id and project_id = p_project_id
    union all
    select t.id, t.parent_task_id, t.assignee_id, a.path || t.id
    from ancestors a join public.tasks t on t.id = a.parent_task_id
    where t.project_id = p_project_id and not t.id = any(a.path)
  )
  select auth.uid() is not null
    and exists(select 1 from public.project_members where project_id = p_project_id and user_id = auth.uid())
    and exists(select 1 from ancestors where assignee_id = auth.uid());
$$;
revoke all on function public.in_assigned_task_scope(uuid,uuid) from public;
grant execute on function public.in_assigned_task_scope(uuid,uuid) to authenticated;

drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks for select to authenticated using (
  public.is_project_member(project_id, auth.uid(), array['owner','editor','viewer'])
  or public.is_task_shared(id, phase_id, project_id, auth.uid())
  or public.is_vendor_task_visible(id, project_id, auth.uid())
  or (assignee_id = auth.uid() and public.is_project_member(project_id, auth.uid(), array['owner','editor','viewer','limited_viewer','vendor']))
  or public.in_assigned_task_scope(parent_task_id, project_id)
);
drop policy if exists tasks_insert on public.tasks;
create policy tasks_insert on public.tasks for insert to authenticated with check (
  public.is_project_member(project_id, auth.uid(), array['owner','editor'])
  or public.in_assigned_task_scope(parent_task_id, project_id)
);
drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks for update to authenticated using (
  public.is_project_member(project_id, auth.uid(), array['owner','editor'])
  or (assignee_id is null and public.in_assigned_task_scope(parent_task_id, project_id))
) with check (
  public.is_project_member(project_id, auth.uid(), array['owner','editor'])
  or (assignee_id is null and public.in_assigned_task_scope(parent_task_id, project_id))
);
drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks for delete to authenticated using (
  public.is_project_member(project_id, auth.uid(), array['owner','editor'])
  or (assignee_id is null and public.in_assigned_task_scope(parent_task_id, project_id))
);

create or replace function public.guard_task_responsibility()
returns trigger language plpgsql security definer
set search_path = public set row_security = off as $$
declare admin boolean; assignment_changed boolean;
begin
  -- Administrative migrations and service-role maintenance have no user JWT.
  if auth.uid() is null then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  admin := public.is_project_member(
    case when tg_op = 'DELETE' then old.project_id else new.project_id end,
    auth.uid(), array['owner','editor']);
  if tg_op = 'DELETE' then
    if not admin and exists (
      with recursive subtree as (
        select id, assignee_id from public.tasks where id = old.id
        union
        select t.id,t.assignee_id from public.tasks t join subtree s on t.parent_task_id = s.id
      ) select 1 from subtree where assignee_id is not null
    ) then raise exception '担当が設定されたフェーズは管理者だけが削除できます。' using errcode='42501'; end if;
    return old;
  end if;
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id or new.project_id is distinct from old.project_id then
      raise exception 'タスクの所属は変更できません。' using errcode='42501';
    end if;
    if not admin and (new.parent_task_id is distinct from old.parent_task_id
      or new.phase_id is distinct from old.phase_id or new.assignee_id is distinct from old.assignee_id
      or new.vendor_id is distinct from old.vendor_id) then
      raise exception '担当や階層は管理者だけが変更できます。' using errcode='42501';
    end if;
    assignment_changed := new.assignee_id is distinct from old.assignee_id;
  else
    assignment_changed := new.assignee_id is not null;
    if not admin and (new.assignee_id is not null or new.vendor_id is not null) then
      raise exception '担当は管理者だけが変更できます。' using errcode='42501';
    end if;
  end if;
  if new.parent_task_id is not null and not exists (
    select 1 from public.tasks p where p.id = new.parent_task_id and p.project_id = new.project_id
      and p.id <> new.id and p.phase_id is not distinct from new.phase_id
  ) then raise exception '親タスクの所属が不正です。'; end if;
  if assignment_changed then
    if not admin then raise exception '担当は管理者だけが変更できます。' using errcode='42501'; end if;
    if new.assignee_id is not null then
      if not exists(select 1 from public.project_members where project_id=new.project_id and user_id=new.assignee_id) then
        raise exception 'プロジェクト参加者を選択してください。';
      end if;
      if not exists(select 1 from public.tasks where parent_task_id=new.id) then
        raise exception '担当を割り当てられるのは子タスクを持つフェーズだけです。';
      end if;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists guard_task_responsibility on public.tasks;
create trigger guard_task_responsibility before insert or update or delete on public.tasks
for each row execute function public.guard_task_responsibility();

commit;
