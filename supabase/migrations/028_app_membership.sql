begin;

create table public.app_members (
  user_id uuid primary key references public.profiles(id),
  kind text not null check(kind in ('internal','external')),
  role text not null default 'member' check(role in ('admin','member')),
  status text not null default 'active' check(status in ('active','suspended')),
  joined_at timestamptz not null default now(),
  suspended_at timestamptz,
  changed_by uuid references public.profiles(id),
  check(kind='internal' or role='member')
);
create table public.app_invitations (
  id uuid primary key default gen_random_uuid(), email text not null check(email=lower(btrim(email)) and email like '%@%'),
  role text not null check(role in ('admin','member')), token_hash text not null unique check(length(token_hash)=64),
  status text not null default 'pending' check(status in ('pending','accepted','revoked','expired')),
  invited_by uuid not null references public.profiles(id), created_at timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '7 days', accepted_by uuid references public.profiles(id), accepted_at timestamptz
);
create unique index app_invitation_pending_email on public.app_invitations(email) where status='pending';
create table public.app_member_events (
  id uuid primary key default gen_random_uuid(), actor_id uuid references public.profiles(id),
  operation text not null, target_id uuid, before_data jsonb, after_data jsonb, created_at timestamptz not null default now()
);

insert into public.app_members(user_id,kind)
select u.id,'internal' from auth.users u where public.is_directory_staff(u.id);
insert into public.app_members(user_id,kind)
select distinct user_id,'external' from public.project_members where role='vendor' on conflict do nothing;

-- The applying transaction must explicitly name a confirmed, existing employee.
do $$ declare chosen uuid:=nullif(current_setting('app.bootstrap_admin_id',true),'')::uuid;
begin
  if chosen is null or not exists(select 1 from public.app_members m join auth.users u on u.id=m.user_id
    where m.user_id=chosen and m.kind='internal' and u.email_confirmed_at is not null) then
    raise exception 'app.bootstrap_admin_id に確認済みの既存社内アカウントを指定してください。';
  end if;
  update public.app_members set role='admin' where user_id=chosen;
  insert into public.app_member_events(operation,target_id,after_data) values('bootstrap_admin',chosen,jsonb_build_object('role','admin'));
end $$;

create function public.is_app_member_active(p_user_id uuid default auth.uid()) returns boolean
language plpgsql volatile security definer set search_path=public set row_security=off as $$
begin
  perform pg_advisory_xact_lock_shared(280028);
  return exists(select 1 from public.app_members where user_id=p_user_id and status='active');
end $$;
create function public.is_internal_app_member(p_user_id uuid default auth.uid()) returns boolean
language sql volatile security definer set search_path=public set row_security=off as $$
  select public.is_app_member_active(p_user_id) and exists(select 1 from public.app_members where user_id=p_user_id and kind='internal');
$$;
create function public.is_app_admin(p_user_id uuid default auth.uid()) returns boolean
language sql volatile security definer set search_path=public set row_security=off as $$
  select public.is_internal_app_member(p_user_id) and exists(select 1 from public.app_members where user_id=p_user_id and role='admin');
$$;
create or replace function public.is_directory_staff(p_user_id uuid default auth.uid()) returns boolean
language sql volatile security definer set search_path=public set row_security=off as $$ select public.is_internal_app_member(p_user_id); $$;

alter table public.app_members enable row level security;
alter table public.app_invitations enable row level security;
alter table public.app_member_events enable row level security;
revoke all on public.app_members,public.app_invitations,public.app_member_events from anon,authenticated;
grant select on public.app_members to authenticated;
create policy app_member_self on public.app_members for select to authenticated using(user_id=auth.uid() or public.is_app_admin());

create or replace function public.is_project_member(p_project_id uuid,p_user_id uuid,p_roles text[] default null)
returns boolean language sql volatile security definer set search_path=public set row_security=off as $$
  select public.is_app_member_active(p_user_id) and exists(select 1 from public.project_members
    where project_id=p_project_id and user_id=p_user_id and (p_roles is null or role=any(p_roles)));
$$;
create or replace function public.is_project_member(p_project_id uuid) returns boolean
language sql volatile security definer set search_path=public set row_security=off as $$
  select public.is_project_member(p_project_id,auth.uid(),null);
$$;
create or replace function public.get_my_project_ids() returns setof uuid
language sql volatile security definer set search_path=public set row_security=off as $$
  select project_id from public.project_members where user_id=auth.uid() and public.is_app_member_active();
$$;

create or replace function public.guard_shared_directory() returns trigger
language plpgsql security definer set search_path=public set row_security=off as $$
begin
  if auth.uid() is not null then
    if not public.is_directory_staff() then raise exception '社内のアプリ参加者のみ変更できます。' using errcode='42501'; end if;
    if tg_op='INSERT' and new.owner_id<>auth.uid() then raise exception '登録者が不正です。' using errcode='42501'; end if;
    if tg_op='UPDATE' and (new.id<>old.id or new.owner_id<>old.owner_id or new.created_at<>old.created_at) then
      raise exception '登録者や台帳IDは変更できません。' using errcode='42501';
    end if;
  end if;
  return new;
end $$;

-- Restrictive policies also cover old direct owner/user conditions. Write triggers
-- protect SECURITY DEFINER operations, which deliberately bypass ordinary RLS.
create function public.guard_active_app_write() returns trigger
language plpgsql security definer set search_path=public set row_security=off as $$
begin
  if auth.uid() is not null and not public.is_app_member_active() then
    raise exception 'アプリへの参加が必要か、利用停止中です。' using errcode='42501';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
do $$ declare t text;
begin
  for t in select unnest(array['projects','project_members','phases','tasks','share_scopes','update_requests','notifications','task_history','snapshots','pending_invites','vendor_update_requests','vendor_update_recipients','member_directory','vendor_guest_links','vendor_guest_sessions','vendor_guest_history','project_vendor_companies','contacts']) loop
    execute format('alter table public.%I enable row level security',t);
    execute format('create policy app_active_required on public.%I as restrictive for all to authenticated using(public.is_app_member_active()) with check(public.is_app_member_active())',t);
    execute format('create trigger app_active_write before insert or update or delete on public.%I for each row execute function public.guard_active_app_write()',t);
  end loop;
end $$;
create policy app_contacts_staff on public.contacts for select to authenticated using(public.is_internal_app_member());
create policy app_project_internal on public.projects as restrictive for insert to authenticated with check(public.is_internal_app_member());
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated using(id=auth.uid() or public.is_app_member_active());

drop policy project_members_insert on public.project_members;
create policy project_members_insert on public.project_members for insert to authenticated with check(
  public.is_project_member(project_id,auth.uid(),array['owner']) or
  (user_id=auth.uid() and role='owner' and exists(select 1 from public.projects p where p.id=project_id and p.owner_id=auth.uid())));

create function public.delete_project_vendor_company(p_project_id uuid,p_company_id uuid) returns boolean
language plpgsql security definer set search_path=public set row_security=off as $$
begin
  if not public.is_project_member(p_project_id,auth.uid(),array['owner']) then raise exception 'Forbidden' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_project_id::text,24));
  delete from public.project_vendor_companies where id=p_company_id and project_id=p_project_id and (view_task_ids is null or cardinality(view_task_ids)=0);
  return found;
end $$;
revoke all on function public.delete_project_vendor_company(uuid,uuid) from public,anon;
grant execute on function public.delete_project_vendor_company(uuid,uuid) to authenticated;

create function public.guard_app_project_member() returns trigger
language plpgsql security definer set search_path=public set row_security=off as $$
begin
  if (tg_op='INSERT' or new.user_id<>old.user_id or new.role<>old.role) and
    not (case when new.role='vendor' then public.is_app_member_active(new.user_id) else public.is_internal_app_member(new.user_id) end) then
    raise exception 'アプリ参加中のアカウントを選択してください。' using errcode='42501';
  end if;
  return new;
end $$;
create trigger app_project_member before insert or update on public.project_members for each row execute function public.guard_app_project_member();

create or replace function public.current_vendor_company(p_project_id uuid) returns uuid
language sql volatile security definer set search_path=public set row_security=off as $$
  select vendor_company_id from public.project_members where project_id=p_project_id and user_id=auth.uid()
    and role='vendor' and public.is_app_member_active();
$$;

create function public.app_people() returns jsonb language plpgsql security definer set search_path=public set row_security=off as $$
begin
  if not public.is_internal_app_member() then raise exception 'Forbidden' using errcode='42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('user_id',m.user_id,'email',lower(u.email),'name',p.display_name,'status',m.status)),'[]')
    from public.app_members m join auth.users u on u.id=m.user_id join public.profiles p on p.id=m.user_id where m.kind='internal');
end $$;

create function public.manage_app_members(p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=public set row_security=off as $$
declare target uuid; before_row public.app_members; after_row public.app_members; invite public.app_invitations; result jsonb;
begin
  perform pg_advisory_xact_lock(280028);
  if not public.is_app_admin() then raise exception 'アプリ管理者のみ操作できます。' using errcode='42501'; end if;
  if p_action='list' then
    return jsonb_build_object('members',(select coalesce(jsonb_agg(to_jsonb(m)||jsonb_build_object('email',u.email,'name',p.display_name)),'[]') from public.app_members m join auth.users u on u.id=m.user_id join public.profiles p on p.id=m.user_id),
      'invitations',(select coalesce(jsonb_agg(to_jsonb(i)-'token_hash'),'[]') from public.app_invitations i),
      'pending_projects',(select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'email',i.email,'role',i.role,'project_id',i.project_id)),'[]') from public.pending_invites i),
      'orphaned_projects',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'owner_id',p.owner_id)),'[]') from public.projects p
        where not exists(select 1 from public.project_members pm where pm.project_id=p.id and pm.role='owner' and public.is_internal_app_member(pm.user_id))),
      'events',(select coalesce(jsonb_agg(x),'[]') from (select * from public.app_member_events order by created_at desc limit 100) x));
  elsif p_action='invite' then
    if p_data->>'role' is null or p_data->>'role' not in ('admin','member') or p_data->>'email' is null then raise exception '入力が不正です。'; end if;
    if exists(select 1 from public.app_members m join auth.users u on u.id=m.user_id where lower(u.email)=lower(btrim(p_data->>'email'))) then
      raise exception '登録済みです。停止中の場合は再開してください。';
    end if;
    update public.app_invitations set status='revoked' where email=lower(btrim(p_data->>'email')) and status='pending';
    insert into public.app_invitations(email,role,token_hash,invited_by) values(lower(btrim(p_data->>'email')),p_data->>'role',p_data->>'token_hash',auth.uid()) returning * into invite;
    result:=to_jsonb(invite)-'token_hash'; target:=invite.id;
  elsif p_action='revoke' then
    update public.app_invitations set status='revoked' where id=(p_data->>'id')::uuid and status='pending' returning * into invite;
    if not found then raise exception '有効な招待がありません。'; end if;
    result:=to_jsonb(invite)-'token_hash'; target:=invite.id;
  elsif p_action='update' then
    target:=(p_data->>'user_id')::uuid;
    select * into before_row from public.app_members where user_id=target and kind='internal' for update;
    if not found then raise exception '社内アカウントがありません。'; end if;
    update public.app_members set role=coalesce(p_data->>'role',role),status=coalesce(p_data->>'status',status),
      suspended_at=case when coalesce(p_data->>'status',status)='suspended' then coalesce(suspended_at,now()) else null end,changed_by=auth.uid()
      where user_id=target returning * into after_row;
    if not exists(select 1 from public.app_members where kind='internal' and role='admin' and status='active') then
      raise exception '最後の有効なアプリ管理者は停止・降格できません。';
    end if;
    result:=to_jsonb(after_row);
  elsif p_action='transfer' then
    target:=(p_data->>'user_id')::uuid;
    if not public.is_internal_app_member(target) then raise exception '参加中の社員を選択してください。'; end if;
    perform pg_advisory_xact_lock(hashtextextended(p_data->>'project_id',24));
    perform 1 from public.projects p where id=(p_data->>'project_id')::uuid and not exists(
      select 1 from public.project_members pm where pm.project_id=p.id and pm.role='owner' and public.is_internal_app_member(pm.user_id)) for update;
    if not found then raise exception '引継ぎ対象ではありません。'; end if;
    insert into public.project_members(project_id,user_id,role,invited_by) values((p_data->>'project_id')::uuid,target,'owner',auth.uid())
      on conflict(project_id,user_id) do update set role='owner';
    update public.projects set owner_id=target where id=(p_data->>'project_id')::uuid;
    result:=jsonb_build_object('project_id',p_data->>'project_id','user_id',target);
  else raise exception '操作が不正です。'; end if;
  insert into public.app_member_events(actor_id,operation,target_id,before_data,after_data) values(auth.uid(),p_action,target,to_jsonb(before_row),result);
  return result;
end $$;

create function public.accept_app_invitation(p_token_hash text) returns jsonb
language plpgsql security definer set search_path=public set row_security=off as $$
declare invitation public.app_invitations; account_email text;
begin
  perform pg_advisory_xact_lock(280028);
  select lower(email) into account_email from auth.users where id=auth.uid() and email_confirmed_at is not null;
  if account_email is null then raise exception 'メール確認済みのアカウントでログインしてください。' using errcode='42501'; end if;
  select * into invitation from public.app_invitations where token_hash=p_token_hash for update;
  if not found or invitation.email<>account_email or invitation.status not in ('pending','accepted') or invitation.expires_at<=now() then
    raise exception '招待が無効、期限切れ、またはメールが一致しません。' using errcode='42501';
  end if;
  if exists(select 1 from public.app_members where user_id=auth.uid() and status='suspended') then raise exception '管理者に利用再開を依頼してください。' using errcode='42501'; end if;
  if invitation.status='accepted' then
    if invitation.accepted_by<>auth.uid() then raise exception '受諾済みです。' using errcode='42501'; end if;
    return '{"success":true}';
  end if;
  insert into public.app_members(user_id,kind,role) values(auth.uid(),'internal',invitation.role) on conflict do nothing;
  update public.app_invitations set status='accepted',accepted_by=auth.uid(),accepted_at=now() where id=invitation.id;
  insert into public.app_member_events(actor_id,operation,target_id,after_data) values(auth.uid(),'accept',auth.uid(),jsonb_build_object('invitation_id',invitation.id));
  return '{"success":true}';
end $$;

-- Ownership changes are only allowed inside the checked recovery operation.
create or replace function public.guard_project_identity() returns trigger language plpgsql set search_path=public as $$
begin
  if auth.uid() is not null and (new.id is distinct from old.id or new.owner_id is distinct from old.owner_id) then
    if new.id<>old.id or not public.is_app_admin() or public.is_internal_app_member(old.owner_id)
      or not exists(select 1 from public.project_members where project_id=old.id and user_id=new.owner_id and role='owner') then
      raise exception '所有者の変更は引継ぎ操作で行ってください。' using errcode='42501';
    end if;
  end if;
  return new;
end $$;

do $$ declare fn record; body text;
begin
  for fn in select p.oid,p.proname,pg_get_functiondef(p.oid) definition from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname in ('create_snapshot','is_task_shared','manage_vendor_links','delete_owned_project','invite_member','apply_task_hierarchy','apply_vendor_task_hierarchy','create_vendor_update_request','finish_vendor_update_request') loop
    body:=regexp_replace(fn.definition,'(\mbegin\M)',$gate$begin
  if not public.is_app_member_active() then raise exception 'アプリへの参加が必要か、利用停止中です。' using errcode='42501'; end if;$gate$,'i');
    if fn.proname='invite_member' then
      body:=replace(body,'if v_user_id is null then return',$gate$if v_user_id is not null and not (case when p_role='vendor' then public.is_app_member_active(v_user_id) else public.is_internal_app_member(v_user_id) end) then raise exception 'アプリ参加中のアカウントを選択してください。' using errcode='42501'; end if;
  if v_user_id is null then return$gate$);
      body:=replace(body,$old$jsonb_build_object('error', 'User not found')$old$,$new$jsonb_build_object('error', 'App membership required')$new$);
    end if;
    if body=fn.definition then raise exception 'RPC gate was not installed: %',fn.proname; end if;
    execute body;
  end loop;
end $$;

do $$ declare body text;
begin
  select pg_get_functiondef('public.guard_vendor_company_membership()'::regprocedure) into body;
  body:=replace(body,$old$and not public.is_project_member(project,auth.uid(),array['owner']) then$old$,
    $new$and not public.is_project_member(project,auth.uid(),array['owner']) and not (tg_op='UPDATE' and new.role='owner' and old.role<>'vendor' and new.vendor_company_id is not distinct from old.vendor_company_id and public.is_app_admin() and not exists(select 1 from public.project_members pm where pm.project_id=project and pm.role='owner' and public.is_internal_app_member(pm.user_id))) then$new$);
  execute body;
end $$;

do $$ begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime') then
    alter publication supabase_realtime add table public.app_members;
  end if;
end $$;

revoke all on function public.is_app_member_active(uuid),public.is_internal_app_member(uuid),public.is_app_admin(uuid),public.app_people(),public.manage_app_members(text,jsonb),public.accept_app_invitation(text) from public,anon;
grant execute on function public.is_app_member_active(uuid),public.is_internal_app_member(uuid),public.is_app_admin(uuid),public.app_people(),public.manage_app_members(text,jsonb),public.accept_app_invitation(text) to authenticated,service_role;
revoke all on function public.guard_active_app_write(),public.guard_app_project_member() from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
