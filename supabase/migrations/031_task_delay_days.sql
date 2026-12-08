begin;

alter table public.tasks add column delay_days integer default null;
comment on column public.tasks.delay_days is 'Reported calendar-day variance: positive late, negative early, zero on schedule, null unreported. Does not change planned dates.';

create function public.guard_task_delay_days() returns trigger
language plpgsql set search_path=public as $$
begin
  if new.delay_days is not null and (tg_op='INSERT' or new.delay_days is distinct from old.delay_days)
    and exists(select 1 from public.tasks where parent_task_id=new.id) then
    raise exception '子を持つ工程の遅延日数は直接変更できません。' using errcode='22023';
  end if;
  return new;
end $$;
create trigger guard_task_delay_days before insert or update of delay_days on public.tasks
for each row execute function public.guard_task_delay_days();

-- Preserve the installed guest RPC's access checks, including later migrations.
do $$
declare source text;
begin
  select pg_get_functiondef('public.vendor_guest_action(text,text,jsonb)'::regprocedure) into source;
  if position('''progress'',v.progress' in source)=0 or position('progress=saved.progress,status=saved.status' in source)=0 then
    raise exception 'vendor_guest_action definition does not match the expected migration';
  end if;
  source := replace(source, '''progress'',v.progress', '''progress'',v.progress,''delay_days'',v.delay_days');
  source := replace(source, '''end_date'',''progress'',''status''', '''end_date'',''progress'',''delay_days'',''status''');
  source := replace(source, 'progress=saved.progress,status=saved.status', 'progress=saved.progress,delay_days=saved.delay_days,status=saved.status');
  -- JSON numeric fractions must not be rounded by PostgreSQL's integer conversion.
  source := replace(source, 'saved:=jsonb_populate_record(t,p_data-array[''id'',''version'']);',
    'if p_data ? ''delay_days'' and p_data->''delay_days'' <> ''null''::jsonb and (jsonb_typeof(p_data->''delay_days'') <> ''number'' or (p_data->>''delay_days'')::numeric <> trunc((p_data->>''delay_days'')::numeric)) then raise exception ''遅延日数は整数で入力してください。'' using errcode=''22023''; end if;
    saved:=jsonb_populate_record(t,p_data-array[''id'',''version'']);');
  execute source;
end $$;

create function public.snapshot_task_delay_days() returns trigger
language plpgsql set search_path=public as $$
begin
  select coalesce(jsonb_agg(item.value || jsonb_build_object('delay_days',t.delay_days) order by item.ordinality),'[]'::jsonb)
    into new.task_snapshots
    from jsonb_array_elements(new.task_snapshots) with ordinality item(value,ordinality)
    left join public.tasks t on t.id=(item.value->>'task_id')::uuid and t.project_id=new.project_id;
  return new;
end $$;
create trigger snapshot_task_delay_days before insert on public.snapshots
for each row execute function public.snapshot_task_delay_days();

commit;
