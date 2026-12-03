-- Run after 030. All Auth users, memberships and settings are rolled back.
begin;
create temp table appearance_users as
select role, gen_random_uuid() id from unnest(array['owner','editor','viewer','limited_viewer','vendor','outsider']) role;
grant select on appearance_users to authenticated;
insert into auth.users(id,email,raw_user_meta_data,email_confirmed_at)
select id, 'appearance-'||id||'@example.invalid', '{}', now() from appearance_users;
do $$ begin
  if to_regclass('public.app_members') is not null then
    execute 'insert into public.app_members(user_id,kind) select id,''internal'' from appearance_users';
  end if;
end $$;
create temp table appearance_projects as select gen_random_uuid() id, gen_random_uuid() other;
grant select on appearance_projects to authenticated;
insert into public.projects(id,name,owner_id)
select p.id,'Appearance fixture',u.id from appearance_projects p cross join appearance_users u where u.role='owner'
union all select p.other,'Other fixture',u.id from appearance_projects p cross join appearance_users u where u.role='outsider';
insert into public.project_members(project_id,user_id,role)
select p.id,u.id,u.role from appearance_projects p cross join appearance_users u where u.role<>'outsider'
union all select p.other,u.id,'owner' from appearance_projects p cross join appearance_users u where u.role='outsider';
select set_config('request.jwt.claim.sub',id::text,true) from appearance_users where role='owner';
set local role authenticated;
insert into public.project_appearance(project_id,preferences,version)
select id,'{"defaults":{"color":"#123456","style":"line"},"tasks":{}}',1 from appearance_projects;
do $$ begin
  if (select count(*) from public.project_appearance)<>1 then raise exception 'Owner read failed'; end if;
  begin
    insert into public.project_appearance(project_id,preferences) select other,'{}' from appearance_projects;
    raise exception 'FAIL cross-project insert';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub',id::text,true) from appearance_users where role='editor';
set local role authenticated;
do $$ declare affected integer; begin
  update public.project_appearance set preferences='{"defaults":{"color":"#abcdef","style":"striped"},"tasks":{}}',version=2
    where project_id=(select id from appearance_projects) and version=1;
  get diagnostics affected=row_count;
  if affected<>1 then raise exception 'Editor update failed'; end if;
  update public.project_appearance set preferences='{}',version=2
    where project_id=(select id from appearance_projects) and version=1;
  get diagnostics affected=row_count;
  if affected<>0 then raise exception 'FAIL stale version overwrite'; end if;
  begin delete from public.project_appearance; raise exception 'FAIL direct delete';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ declare member record; affected integer; begin
  for member in select * from appearance_users where role in ('viewer','limited_viewer','vendor','outsider') loop
    perform set_config('request.jwt.claim.sub',member.id::text,true);
    set local role authenticated;
    if member.role<>'outsider' then
      if (select preferences->'defaults'->>'color' from public.project_appearance where project_id=(select id from appearance_projects)) is distinct from '#abcdef'
        then raise exception 'Shared read failed for %',member.role; end if;
    elsif exists(select 1 from public.project_appearance) then raise exception 'FAIL outsider read'; end if;
    update public.project_appearance set preferences='{}';
    get diagnostics affected=row_count;
    if affected<>0 then raise exception 'FAIL readonly update for %',member.role; end if;
    begin
      insert into public.project_appearance(project_id,preferences) select id,'{}' from appearance_projects;
      raise exception 'FAIL readonly insert for %',member.role;
    exception when insufficient_privilege then null; end;
    reset role;
  end loop;
end $$;
select set_config('request.jwt.claim.sub','',true);
set local role anon;
do $$ begin
  begin perform * from public.project_appearance; raise exception 'FAIL anonymous read';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
delete from public.projects where id=(select id from appearance_projects);
do $$ begin
  if exists(select 1 from public.project_appearance where project_id=(select id from appearance_projects)) then raise exception 'Cascade failed'; end if;
end $$;
rollback;
