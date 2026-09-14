begin;

-- Legacy phase IDs remain as permission scopes. Their visible rows become tasks,
-- preserving vendor assignments and existing task IDs instead of deleting data.
lock table public.tasks in share row exclusive mode;
with missing as (
  select p.*, coalesce((select min(t.display_order) from public.tasks t where t.phase_id = p.id),
    (select coalesce(max(t.display_order), 0) + 1 + p.display_order from public.tasks t where t.project_id = p.project_id)) as task_order
  from public.phases p where not exists (select 1 from public.tasks t where t.id = p.id)
)
insert into public.tasks (id, project_id, phase_id, name, start_date, end_date, display_order)
select id, project_id, id, name, start_date, end_date, task_order from missing;
update public.tasks t set parent_task_id = t.phase_id, version = t.version + 1
where t.phase_id is not null and t.parent_task_id is null and t.id <> t.phase_id
  and exists (select 1 from public.tasks p where p.id = t.phase_id and p.project_id = t.project_id);

create or replace function public.apply_task_hierarchy(p_project_id uuid, p_positions jsonb, p_versions jsonb)
returns setof public.tasks
language plpgsql security definer set search_path = public
as $$
declare total integer;
begin
  if auth.uid() is null or not public.is_project_member(p_project_id, auth.uid(), array['owner','editor']) then
    raise exception '階層を変更する権限がありません。' using errcode = '42501';
  end if;
  perform 1 from public.projects where id = p_project_id for update;
  perform 1 from public.tasks where project_id = p_project_id order by id for update;
  select count(*) into total from public.tasks where project_id = p_project_id;
  if jsonb_typeof(p_positions) <> 'array' or jsonb_typeof(p_versions) <> 'array'
    or jsonb_array_length(p_positions) <> total or jsonb_array_length(p_versions) <> total then
    raise exception 'CONFLICT';
  end if;
  if (select count(distinct x.id) from jsonb_to_recordset(p_versions) as x(id uuid, version integer)) <> total
    or exists (select 1 from jsonb_to_recordset(p_versions) as x(id uuid, version integer)
      left join public.tasks t on t.id = x.id and t.project_id = p_project_id
      where t.id is null or x.version is distinct from t.version) then raise exception 'CONFLICT'; end if;
  if (select count(distinct x.id) from jsonb_to_recordset(p_positions) as x(id uuid)) <> total
    or (select count(distinct x.display_order) from jsonb_to_recordset(p_positions) as x(display_order integer)) <> total then
    raise exception '階層データが重複しています。';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_positions) as x(id uuid, parent_task_id uuid, display_order integer)
    left join public.tasks t on t.id = x.id and t.project_id = p_project_id
    left join public.tasks p on p.id = x.parent_task_id and p.project_id = p_project_id
    where t.id is null or x.display_order is null or x.display_order < 0 or x.display_order >= total
      or (x.parent_task_id is not null and (p.id is null or p.id = t.id or p.phase_id is distinct from t.phase_id))
  ) then raise exception '親タスクまたは表示順が不正です。'; end if;
  if exists (
    with recursive positions as (
      select * from jsonb_to_recordset(p_positions) as x(id uuid, parent_task_id uuid)
    ), walk as (
      select id, parent_task_id, array[id] as path, false as cycle from positions
      union all
      select w.id, p.parent_task_id, w.path || p.id, p.id = any(w.path)
      from walk w join positions p on p.id = w.parent_task_id where not w.cycle
    ) select 1 from walk where cycle
  ) then raise exception '親子関係が循環しています。'; end if;
  update public.tasks t set parent_task_id = x.parent_task_id, display_order = x.display_order,
    version = t.version + 1, updated_by = auth.uid()
  from jsonb_to_recordset(p_positions) as x(id uuid, parent_task_id uuid, display_order integer)
  where t.id = x.id and t.project_id = p_project_id
    and (t.parent_task_id is distinct from x.parent_task_id or t.display_order <> x.display_order);
  return query select * from public.tasks where project_id = p_project_id order by display_order;
end;
$$;
revoke all on function public.apply_task_hierarchy(uuid,jsonb,jsonb) from public;
grant execute on function public.apply_task_hierarchy(uuid,jsonb,jsonb) to authenticated;
commit;
