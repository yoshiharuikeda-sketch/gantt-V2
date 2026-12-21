begin;
create temp table review_users as select role, gen_random_uuid() id from unnest(array['owner','editor','viewer','limited_viewer','outsider']) role;
grant select on review_users to authenticated;
insert into auth.users(id,email,raw_user_meta_data,email_confirmed_at)
select id,'review-'||id||'@example.invalid','{}',now() from review_users;
do $$ begin
  if to_regclass('public.app_members') is not null then
    execute 'insert into public.app_members(user_id,kind) select id,''internal'' from review_users';
  end if;
end $$;
create temp table review_fixture as select gen_random_uuid() project;
grant select on review_fixture to authenticated;
insert into public.projects(id,name,owner_id)
select project,'Review test',id from review_fixture,review_users where role='owner';
insert into public.project_members(project_id,user_id,role)
select project,id,role from review_fixture,review_users where role<>'outsider';
select set_config('request.jwt.claim.sub',id::text,true) from review_users where role='owner';
set local role authenticated;
insert into public.task_reviews(project_id,review_date) select project,'2026-12-21' from review_fixture;
reset role;
select set_config('request.jwt.claim.sub',id::text,true) from review_users where role='editor';
set local role authenticated;
do $$ declare affected integer; begin
  update public.task_reviews set entries=jsonb_build_object(
    'task',jsonb_build_object('assignees',(select jsonb_agg(id) from review_users where role in ('owner','editor')))),
    version=2 where project_id=(select project from review_fixture) and version=1;
  get diagnostics affected=row_count;
  if affected<>1 then raise exception 'FAIL editor save'; end if;
  if (select jsonb_array_length(entries->'task'->'assignees') from public.task_reviews where project_id=(select project from review_fixture))<>2 then
    raise exception 'FAIL multiple assignees'; end if;
  update public.task_reviews set version=2 where project_id=(select project from review_fixture) and version=1;
  get diagnostics affected=row_count;
  if affected<>0 then raise exception 'FAIL stale update'; end if;
  update public.task_reviews set closed=true,version=3 where project_id=(select project from review_fixture) and version=2;
  update public.task_reviews set entries=jsonb_set(entries,'{task,memo}','"確定後の追記"'::jsonb),version=4
    where project_id=(select project from review_fixture) and closed and version=3;
  get diagnostics affected=row_count;
  if affected<>1 then raise exception 'FAIL editor correction'; end if;
  if not exists(select 1 from public.task_reviews where project_id=(select project from review_fixture)
    and closed and version=4 and entries->'task'->>'memo'='確定後の追記') then
    raise exception 'FAIL correction did not retain finalized state'; end if;
  update public.task_reviews set entries='{}',version=4 where project_id=(select project from review_fixture) and version=3;
  get diagnostics affected=row_count;
  if affected<>0 then raise exception 'FAIL stale correction'; end if;
end $$;
reset role;
do $$ declare u record; affected integer; begin
  for u in select * from review_users where role in ('viewer','limited_viewer','outsider') loop
    perform set_config('request.jwt.claim.sub',u.id::text,true);
    set local role authenticated;
    if (select count(*) from public.task_reviews where project_id=(select project from review_fixture))<>(case when u.role='viewer' then 1 else 0 end) then
      raise exception 'FAIL review visibility %',u.role; end if;
    update public.task_reviews set entries='{}',name='禁止' where project_id=(select project from review_fixture);
    get diagnostics affected=row_count;
    if affected<>0 then raise exception 'FAIL readonly update'; end if;
    begin
      insert into public.task_reviews(project_id,review_date) select project,'2026-12-22' from review_fixture;
      raise exception 'FAIL readonly insert';
    exception when insufficient_privilege then null; end;
    reset role;
  end loop;
end $$;
select set_config('request.jwt.claim.sub',id::text,true) from review_users where role='editor';
set local role authenticated;
do $$
declare project uuid := (select review_fixture.project from review_fixture);
  draft public.task_reviews;
  result jsonb;
  next_id uuid;
  seed jsonb := '{"task":{"assignees":["owner","editor"],"due":"2027-01-15"}}';
begin
  draft := public.ensure_task_review_draft(project,seed);
  if draft.closed or draft.entries <> seed then raise exception 'FAIL initial draft'; end if;
  if (public.ensure_task_review_draft(project,'{}')).id <> draft.id then raise exception 'FAIL duplicate draft'; end if;
  result := public.finalize_task_review_and_prepare(project,draft.id,draft.version,'2026-12-22','{"task":{"memo":"meeting"}}',seed,'  設計レビュー  ');
  next_id := (result->'nextDraft'->>'id')::uuid;
  if result->'data'->>'name' <> '設計レビュー' or result->'nextDraft'->>'name' <> '' then raise exception 'FAIL meeting name'; end if;
  update public.task_reviews set name='設計レビュー（修正）',version=version+1 where id=draft.id and closed;
  if not exists(select 1 from public.task_reviews where id=draft.id and name='設計レビュー（修正）') then raise exception 'FAIL meeting name correction'; end if;
  if not (result->'data'->>'closed')::boolean or (result->'data'->>'review_date') <> '2026-12-22' or next_id = draft.id then
    raise exception 'FAIL finalize'; end if;
  if result->'nextDraft'->'entries' <> seed or (result->'nextDraft'->>'closed')::boolean then raise exception 'FAIL next draft'; end if;
  if (public.ensure_task_review_draft(project,'{}')).id <> next_id then raise exception 'FAIL preserve next draft'; end if;
  begin
    perform public.finalize_task_review_and_prepare(project,draft.id,draft.version,'2026-12-22','{}','{}');
    raise exception 'FAIL stale finalize';
  exception when serialization_failure then null; end;
  if (select count(*) from public.task_reviews where project_id=project and not closed) <> 1 then raise exception 'FAIL open count'; end if;
end $$;
reset role;
rollback;
