begin;

-- Parent dates are derived; callers cannot replace them with manual values.
create function public.derive_parent_task_dates() returns trigger
language plpgsql security definer set search_path = public set row_security = off as $$
begin
  if exists(select 1 from public.tasks where parent_task_id=new.id and project_id=new.project_id) then
    select min(start_date), max(end_date) into new.start_date, new.end_date
    from public.tasks where parent_task_id=new.id and project_id=new.project_id;
  end if;
  return new;
end;
$$;
revoke all on function public.derive_parent_task_dates() from public, anon, authenticated;
create trigger derive_parent_task_dates before update of start_date, end_date on public.tasks
for each row execute function public.derive_parent_task_dates();

-- Runs in the same transaction as child creation, date edits, moves and deletion.
-- Definer access lets an assigned vendor refresh summary dates on its parent.
create function public.refresh_parent_task_dates() returns trigger
language plpgsql security definer set search_path = public set row_security = off as $$
declare parent_id uuid; project uuid; first_date date; last_date date;
  old_parent uuid; new_parent uuid;
begin
  if tg_op <> 'INSERT' then old_parent := old.parent_task_id; project := old.project_id; end if;
  if tg_op <> 'DELETE' then new_parent := new.parent_task_id; project := new.project_id; end if;
  for parent_id in select distinct p from unnest(array[old_parent,new_parent]) p where p is not null order by p loop
    perform 1 from public.tasks where id=parent_id and project_id=project for update;
    if not found then continue; end if;
    select min(start_date), max(end_date) into first_date,last_date
    from public.tasks where parent_task_id=parent_id and project_id=project;
    update public.tasks set start_date=first_date,end_date=last_date,version=version+1
    where id=parent_id and project_id=project
      and (start_date is distinct from first_date or end_date is distinct from last_date);
  end loop;
  return null;
end;
$$;
revoke all on function public.refresh_parent_task_dates() from public, anon, authenticated;
create trigger refresh_parent_task_dates after insert or delete or update of start_date,end_date,parent_task_id on public.tasks
for each row execute function public.refresh_parent_task_dates();

-- Recalculate existing parents from the bottom up, discarding old manual dates.
do $$ declare parent record; begin
  for parent in
    with recursive tree as (
      select id,0 as depth,array[id] path from public.tasks where parent_task_id is null
      union all
      select t.id,p.depth+1,p.path||t.id from public.tasks t join tree p on t.parent_task_id=p.id
      where not t.id=any(p.path)
    ) select id from tree order by depth desc
  loop
    update public.tasks set start_date=start_date,end_date=end_date,version=version+1
    where id=parent.id and exists(select 1 from public.tasks c where c.parent_task_id=parent.id);
  end loop;
end $$;
commit;
