begin;

alter table public.tasks
  add column if not exists custom_fields jsonb not null default '{}'::jsonb
  check (jsonb_typeof(custom_fields) = 'object');

comment on column public.tasks.custom_fields is 'Project custom column text values keyed by custom column id (max 3 project columns in project_appearance.preferences.customColumns).';

create or replace function public.snapshot_custom_fields() returns trigger
language plpgsql set search_path=public as $$
begin
  select coalesce(jsonb_agg(item.value || jsonb_build_object('custom_fields', coalesce(t.custom_fields, '{}'::jsonb)) order by item.ordinality), '[]'::jsonb)
    into new.task_snapshots
    from jsonb_array_elements(new.task_snapshots) with ordinality item(value, ordinality)
    left join public.tasks t on t.id = (item.value->>'task_id')::uuid and t.project_id = new.project_id;
  return new;
end $$;

drop trigger if exists snapshot_custom_fields on public.snapshots;
create trigger snapshot_custom_fields before insert on public.snapshots
for each row execute function public.snapshot_custom_fields();

notify pgrst, 'reload schema';

commit;
