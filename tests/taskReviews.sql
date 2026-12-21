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
  update public.task_reviews set closed=false where project_id=(select project from review_fixture);
  get diagnostics affected=row_count;
  if affected<>0 then raise exception 'FAIL closed review editable'; end if;
end $$;
reset role;
do $$ declare u record; affected integer; begin
  for u in select * from review_users where role in ('viewer','limited_viewer','outsider') loop
    perform set_config('request.jwt.claim.sub',u.id::text,true);
    set local role authenticated;
    if (select count(*) from public.task_reviews where project_id=(select project from review_fixture))<>(case when u.role='viewer' then 1 else 0 end) then
      raise exception 'FAIL review visibility %',u.role; end if;
    update public.task_reviews set closed=false where project_id=(select project from review_fixture);
    get diagnostics affected=row_count;
    if affected<>0 then raise exception 'FAIL readonly update'; end if;
    begin
      insert into public.task_reviews(project_id,review_date) select project,'2026-12-22' from review_fixture;
      raise exception 'FAIL readonly insert';
    exception when insufficient_privilege then null; end;
    reset role;
  end loop;
end $$;
rollback;
