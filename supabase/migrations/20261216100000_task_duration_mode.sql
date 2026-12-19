begin;

alter table public.tasks
  add column if not exists duration_mode text not null default 'calendar'
  check (duration_mode in ('calendar', 'working'));

comment on column public.tasks.duration_mode is 'Duration tracking mode: calendar (fixed calendar days) or working (fixed working days across holidays).';

create or replace function public.snapshot_task_duration_mode() returns trigger
language plpgsql set search_path=public as $$
begin
  select coalesce(jsonb_agg(item.value || jsonb_build_object('duration_mode', coalesce(t.duration_mode, 'calendar')) order by item.ordinality), '[]'::jsonb)
    into new.task_snapshots
    from jsonb_array_elements(new.task_snapshots) with ordinality item(value, ordinality)
    left join public.tasks t on t.id = (item.value->>'task_id')::uuid and t.project_id = new.project_id;
  return new;
end $$;

drop trigger if exists snapshot_task_duration_mode on public.snapshots;
create trigger snapshot_task_duration_mode before insert on public.snapshots
for each row execute function public.snapshot_task_duration_mode();

notify pgrst, 'reload schema';

commit;
