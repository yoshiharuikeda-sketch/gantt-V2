begin;

alter table public.tasks add column is_side_task boolean not null default false;
comment on column public.tasks.is_side_task is 'Side task: independently hideable, unnumbered work; hierarchy and permissions are unchanged.';

create function public.normalize_side_task_name() returns trigger
language plpgsql set search_path=public as $$
begin
  if new.name ~ '^(!!|！！)' then
    new.name := btrim(regexp_replace(new.name, '^((!!|！！)[[:space:]]*)+', ''));
    if new.name = '' then
      raise exception 'サイドタスク名を入力してください。' using errcode='22023';
    end if;
    new.is_side_task := true;
  end if;
  return new;
end $$;
create trigger normalize_side_task_name before insert or update of name on public.tasks
for each row execute function public.normalize_side_task_name();

create function public.snapshot_side_tasks() returns trigger
language plpgsql set search_path=public as $$
begin
  select coalesce(jsonb_agg(item.value || jsonb_build_object('is_side_task',coalesce(t.is_side_task,false)) order by item.ordinality),'[]'::jsonb)
    into new.task_snapshots
    from jsonb_array_elements(new.task_snapshots) with ordinality item(value,ordinality)
    left join public.tasks t on t.id=(item.value->>'task_id')::uuid and t.project_id=new.project_id;
  return new;
end $$;
create trigger snapshot_side_tasks before insert on public.snapshots
for each row execute function public.snapshot_side_tasks();

-- Extend only the task payload; keep the installed guest access checks intact.
do $$
declare source text;
begin
  select pg_get_functiondef('public.vendor_guest_action(text,text,jsonb)'::regprocedure) into source;
  if position('''progress'',v.progress' in source)=0 or position('progress=saved.progress,delay_days=saved.delay_days,status=saved.status' in source)=0 then
    raise exception 'vendor_guest_action definition does not match the expected migration';
  end if;
  source := replace(source, '''progress'',v.progress', '''progress'',v.progress,''is_side_task'',v.is_side_task');
  source := replace(source, '''end_date'',''progress'',''delay_days'',''status''', '''end_date'',''progress'',''delay_days'',''is_side_task'',''status''');
  source := replace(source, 'progress=saved.progress,delay_days=saved.delay_days,status=saved.status', 'progress=saved.progress,delay_days=saved.delay_days,is_side_task=saved.is_side_task,status=saved.status');
  source := replace(source, 'saved:=jsonb_populate_record(t,p_data-array[''id'',''version'']);',
    'if p_data ? ''is_side_task'' and jsonb_typeof(p_data->''is_side_task'') <> ''boolean'' then raise exception ''サイドタスクの区分が不正です。'' using errcode=''22023''; end if;
    saved:=jsonb_populate_record(t,p_data-array[''id'',''version'']);');
  execute source;
end $$;

notify pgrst, 'reload schema';

commit;
