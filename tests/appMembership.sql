begin;
insert into auth.users(id,email) values('28000000-0000-0000-0000-000000000003','new@example.invalid'),('28000000-0000-0000-0000-000000000004','outsider@example.invalid');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
set local role authenticated;
do $$ begin
  if not public.is_app_admin() then raise exception 'Missing bootstrap admin'; end if;
  begin
    perform public.manage_app_members('update','{"user_id":"00000000-0000-0000-0000-000000000001","status":"suspended"}');
    raise exception 'Last admin suspension accepted';
  exception when raise_exception then if sqlerrm='Last admin suspension accepted' then raise; end if; end;
  begin
    perform public.manage_app_members('update','{"user_id":"00000000-0000-0000-0000-000000000001","role":"member"}');
    raise exception 'Last admin downgrade accepted';
  exception when raise_exception then if sqlerrm='Last admin downgrade accepted' then raise; end if; end;
  perform public.manage_app_members('invite',jsonb_build_object('email','new@example.invalid','role','member','token_hash',repeat('a',64)));
end $$;
select set_config('request.jwt.claim.sub','28000000-0000-0000-0000-000000000004',true);
do $$ begin
  begin perform public.accept_app_invitation(repeat('a',64)); raise exception 'Wrong email accepted'; exception when insufficient_privilege then null; end;
  begin perform public.manage_app_members('list'); raise exception 'Non-admin read accepted'; exception when insufficient_privilege then null; end;
  if public.is_directory_staff() then raise exception 'Uninvited user is staff'; end if;
end $$;
select set_config('request.jwt.claim.sub','28000000-0000-0000-0000-000000000003',true);
select public.accept_app_invitation(repeat('a',64));
select public.accept_app_invitation(repeat('a',64));
do $$ begin
  if not public.is_directory_staff() then raise exception 'New staff missing'; end if;
  if exists(select 1 from public.projects) then raise exception 'Projects disclosed'; end if;
  perform public.save_member_directory('{"name":"New","email":"independent@example.invalid","company_name":"","kind":"internal"}');
  perform public.import_member_directory('[{"name":"X","email":"uninvited@example.invalid","company_name":"","kind":"internal"}]','update');
  begin update public.app_members set role='admin' where user_id=auth.uid(); raise exception 'Self promotion allowed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
insert into public.projects(id,name,owner_id) values('28000000-0000-0000-0000-000000000010','private','28000000-0000-0000-0000-000000000003');
insert into public.project_members(project_id,user_id,role) values('28000000-0000-0000-0000-000000000010','28000000-0000-0000-0000-000000000003','owner');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
set local role authenticated;
do $$ begin
  if exists(select 1 from public.projects where id='28000000-0000-0000-0000-000000000010') then raise exception 'Admin gained project access'; end if;
  perform public.manage_app_members('update','{"user_id":"28000000-0000-0000-0000-000000000003","status":"suspended"}');
end $$;
select set_config('request.jwt.claim.sub','28000000-0000-0000-0000-000000000003',true);
do $$ begin
  if public.is_directory_staff() or public.is_project_member('28000000-0000-0000-0000-000000000010') then raise exception 'Suspended access remains'; end if;
  if exists(select 1 from public.projects) or exists(select 1 from public.member_directory) then raise exception 'RLS leaked'; end if;
  begin perform public.accept_app_invitation(repeat('a',64)); raise exception 'Suspended reactivation'; exception when insufficient_privilege then null; end;
  begin perform public.delete_owned_project('28000000-0000-0000-0000-000000000010'); raise exception 'Suspended definer write'; exception when insufficient_privilege then null; end;
  begin insert into public.projects(name,owner_id) values('escape',auth.uid()); raise exception 'Suspended insert'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
reset role;
select set_config('request.jwt.claim.sub','',true);
insert into public.project_members(project_id,user_id,role) values('28000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000002','viewer');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
set local role authenticated;
select public.manage_app_members('transfer','{"project_id":"28000000-0000-0000-0000-000000000010","user_id":"00000000-0000-0000-0000-000000000002"}');
select public.manage_app_members('update','{"user_id":"28000000-0000-0000-0000-000000000003","status":"active"}');
select set_config('request.jwt.claim.sub','28000000-0000-0000-0000-000000000003',true);
do $$ begin
  if not public.is_project_member('28000000-0000-0000-0000-000000000010') then raise exception 'Resume lost original membership'; end if;
  update public.member_directory set kind='external',active=false,email='changed@example.invalid' where email='fixture1@example.invalid';
  if not public.is_directory_staff('00000000-0000-0000-0000-000000000001') then raise exception 'Contact edits changed membership'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub','',true);
insert into auth.users(id,email,email_confirmed_at) values
 ('28000000-0000-0000-0000-000000000005','unconfirmed@example.invalid',null),
 ('28000000-0000-0000-0000-000000000006','legacyvendor@example.invalid',now());
insert into public.app_members(user_id,kind) values('28000000-0000-0000-0000-000000000006','external');
insert into public.project_members(project_id,user_id,role) values('28000000-0000-0000-0000-000000000010','28000000-0000-0000-0000-000000000006','vendor');
select set_config('request.jwt.claim.sub','28000000-0000-0000-0000-000000000006',true);
set local role authenticated;
do $$ begin
  if not public.is_project_member('28000000-0000-0000-0000-000000000010') or public.is_directory_staff() then raise exception 'Legacy vendor compatibility'; end if;
  begin insert into public.projects(name,owner_id) values('vendor self project',auth.uid()); raise exception 'Vendor gained project creation'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
set local role authenticated;
select public.manage_app_members('invite',jsonb_build_object('email','outsider@example.invalid','role','member','token_hash',repeat('b',64)));
select public.manage_app_members('invite',jsonb_build_object('email','outsider@example.invalid','role','member','token_hash',repeat('c',64)));
select public.manage_app_members('invite',jsonb_build_object('email','unconfirmed@example.invalid','role','member','token_hash',repeat('d',64)));
do $$ begin
  if exists(select 1 from public.projects where id='28000000-0000-0000-0000-000000000010') then raise exception 'Recovery disclosed project'; end if;
  begin insert into public.project_members(project_id,user_id,role) values('28000000-0000-0000-0000-000000000010',auth.uid(),'owner'); raise exception 'Self join arbitrary project'; exception when insufficient_privilege then null; end;
  begin perform public.invite_member('28000000-0000-0000-0000-000000000010','outsider@example.invalid','editor'); raise exception 'Admin invited to unowned project'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','28000000-0000-0000-0000-000000000005',true);
do $$ begin
  begin perform public.accept_app_invitation(repeat('d',64)); raise exception 'Unconfirmed accepted'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','28000000-0000-0000-0000-000000000004',true);
do $$ begin
  begin perform public.accept_app_invitation(repeat('b',64)); raise exception 'Reissued old token accepted'; exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.app_invitations set expires_at=now()-interval '1 second' where token_hash=repeat('c',64);
set local role authenticated;
do $$ begin
  begin perform public.accept_app_invitation(repeat('c',64)); raise exception 'Expired invitation accepted'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
select public.manage_app_members('revoke',jsonb_build_object('id',(select i->>'id' from jsonb_array_elements(public.manage_app_members('list')->'invitations') i where i->>'email'='unconfirmed@example.invalid')));
reset role;
select set_config('request.jwt.claim.sub','',true);
update auth.users set email='newaddress@example.invalid' where id='28000000-0000-0000-0000-000000000003';
select set_config('request.jwt.claim.sub','28000000-0000-0000-0000-000000000003',true);
set local role authenticated;
do $$ begin
  if not public.is_directory_staff() then raise exception 'Auth email change lost stable membership'; end if;
  begin perform public.invite_member('28000000-0000-0000-0000-000000000010','outsider@example.invalid','editor'); raise exception 'Unregistered app user added'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
