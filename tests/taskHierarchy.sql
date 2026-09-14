begin;
do $$
declare
  owner uuid; project uuid := gen_random_uuid(); a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid();
  positions jsonb; versions jsonb; caught boolean := false;
begin
  select owner_id into owner from public.projects limit 1;
  insert into public.projects(id,name,owner_id) values(project,'hierarchy transaction test',owner);
  insert into public.project_members(project_id,user_id,role) values(project,owner,'owner') on conflict do nothing;
  insert into public.tasks(id,project_id,name,display_order) values(a,project,'a',0),(b,project,'b',1),(c,project,'c',2);
  select jsonb_agg(jsonb_build_object('id',id,'version',version)) into versions from public.tasks where project_id=project;
  positions := jsonb_build_array(jsonb_build_object('id',a,'parent_task_id',null,'display_order',0),jsonb_build_object('id',b,'parent_task_id',a,'display_order',1),jsonb_build_object('id',c,'parent_task_id',a,'display_order',2));
  perform set_config('request.jwt.claim.sub','',true);
  begin perform public.apply_task_hierarchy(project,positions,versions); exception when insufficient_privilege then caught := true; end;
  if not caught then raise exception 'anonymous was permitted'; end if;
  perform set_config('request.jwt.claim.sub',owner::text,true);
  perform public.apply_task_hierarchy(project,positions,versions);
  if (select count(*) from public.tasks where parent_task_id=a) <> 2 then raise exception 'indent failed'; end if;
  caught := false;
  begin perform public.apply_task_hierarchy(project,positions,versions); exception when others then if sqlerrm <> 'CONFLICT' then raise; end if; caught := true; end;
  if not caught then raise exception 'stale versions were permitted'; end if;
  select jsonb_agg(jsonb_build_object('id',id,'version',version)) into versions from public.tasks where project_id=project;
  positions := jsonb_set(positions,'{0,parent_task_id}',to_jsonb(b));
  caught := false;
  begin perform public.apply_task_hierarchy(project,positions,versions); exception when others then caught := true; end;
  if not caught then raise exception 'cycle was permitted'; end if;
  if (select parent_task_id from public.tasks where id=a) is not null then raise exception 'partial save detected'; end if;
  positions := jsonb_build_array(jsonb_build_object('id',a,'parent_task_id',null,'display_order',0),jsonb_build_object('id',b,'parent_task_id',null,'display_order',1),jsonb_build_object('id',c,'parent_task_id',null,'display_order',2));
  perform public.apply_task_hierarchy(project,positions,versions);
  if exists(select 1 from public.tasks where project_id=project and parent_task_id is not null) then raise exception 'outdent failed'; end if;
end $$;
rollback;
select 'PASS: anonymous rejection, indent, stale version rejection, cycle rejection, atomic rollback, outdent; fixtures rolled back' as result;
