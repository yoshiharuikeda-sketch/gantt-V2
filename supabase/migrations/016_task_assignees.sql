-- Allow assignments at any hierarchy level; preserve existing role and scope guards.
begin;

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
    ) then raise exception '担当が設定されたタスクは管理者だけが削除できます。' using errcode='42501'; end if;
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
    end if;
  end if;
  return new;
end;
$$;

commit;
