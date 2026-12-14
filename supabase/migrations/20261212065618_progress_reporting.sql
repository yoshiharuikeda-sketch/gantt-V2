begin;
alter table public.projects add column progress_review_days integer default 7 check (progress_review_days between 1 and 3650);
alter table public.tasks add column progress_reported_at timestamptz;
comment on column public.tasks.progress_reported_at is 'Last explicit progress/delay report; unrelated edits do not refresh it. Null means unconfirmed.';
-- Keep the installed guest scope/version guards and expose the two new fields.
do $$
declare source text;
begin
  select pg_get_functiondef('public.vendor_guest_action(text,text,jsonb)'::regprocedure) into source;
  if position('''delay_days'',v.delay_days' in source)=0 or position('delay_days=saved.delay_days' in source)=0 then
    raise exception 'Unexpected guest RPC definition';
  end if;
  source:=replace(source,'''delay_days'',v.delay_days','''delay_days'',v.delay_days,''progress_reported_at'',v.progress_reported_at');
  source:=replace(source,'''name'',p.name','''name'',p.name,''progress_review_days'',p.progress_review_days');
  source:=replace(source,'''delay_days'',''is_side_task''','''delay_days'',''progress_reported_at'',''is_side_task''');
  if position('''progress_reported_at'',''is_side_task''' in source)=0 then raise exception 'Unexpected guest update allowlist'; end if;
  source:=replace(source,'delay_days=saved.delay_days','delay_days=saved.delay_days,progress_reported_at=saved.progress_reported_at');
  execute source;
end $$;
notify pgrst, 'reload schema';
commit;
