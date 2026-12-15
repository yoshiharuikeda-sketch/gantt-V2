begin;

create or replace function public.manage_app_members(p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=public set row_security=off as $$
declare
  target uuid;
  before_row public.app_members;
  after_row public.app_members;
  invite public.app_invitations;
  result jsonb;
  target_email text;
  target_name text;
begin
  perform pg_advisory_xact_lock(280028);
  if not public.is_app_admin() then raise exception 'アプリ管理者のみ操作できます。' using errcode='42501'; end if;
  if p_action='list' then
    return jsonb_build_object(
      'current_user_id', auth.uid(),
      'members',(select coalesce(jsonb_agg(to_jsonb(m)||jsonb_build_object('email',u.email,'name',p.display_name)),'[]') from public.app_members m join auth.users u on u.id=m.user_id join public.profiles p on p.id=m.user_id),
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
  elsif p_action='delete' then
    target:=(p_data->>'user_id')::uuid;
    if target is null or target=auth.uid() then
      raise exception '自分自身は削除できません。';
    end if;
    select * into before_row from public.app_members where user_id=target and kind='internal' for update;
    if not found then raise exception '社内アカウントがありません。'; end if;
    select lower(btrim(u.email)), coalesce(p.display_name, u.email) into target_email, target_name
      from auth.users u left join public.profiles p on p.id=u.id where u.id=target;
    delete from public.app_members where user_id=target;
    if not exists(select 1 from public.app_members where kind='internal' and role='admin' and status='active') then
      raise exception '最後の有効なアプリ管理者は削除できません。';
    end if;
    delete from public.project_members where user_id=target;
    delete from public.share_scopes where shared_with_user_id=target;
    if target_email is not null then
      delete from public.pending_invites where lower(btrim(email))=target_email;
      update public.app_invitations set status='revoked' where email=target_email and status='pending';
    end if;
    result:=jsonb_build_object('user_id',target,'email',target_email,'name',target_name,'deleted',true);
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

create or replace function public.guard_vendor_company_membership() returns trigger
language plpgsql security definer set search_path=public set row_security=off as $$
declare project uuid;
begin
  project := case when tg_op='DELETE' then old.project_id else new.project_id end;
  perform pg_advisory_xact_lock(hashtextextended(project::text,24));
  if tg_op in ('UPDATE','DELETE') and pg_trigger_depth()=1 and auth.uid() is not null
    and not public.is_project_member(project,auth.uid(),array['owner'])
    and not (tg_op='UPDATE' and new.role='owner' and old.role<>'vendor' and new.vendor_company_id is not distinct from old.vendor_company_id and public.is_app_admin() and not exists(select 1 from public.project_members pm where pm.project_id=project and pm.role='owner' and public.is_internal_app_member(pm.user_id)))
    and not (tg_op='DELETE' and public.is_app_admin() and not exists(select 1 from public.app_members am where am.user_id=old.user_id)) then
    raise exception 'メンバーの設定はオーナーのみ変更できます。' using errcode='42501';
  end if;
  if tg_op='DELETE' then return old; end if;
  if tg_op='UPDATE' and (new.project_id<>old.project_id or new.user_id<>old.user_id or new.id<>old.id) then
    raise exception 'メンバーの所属は変更できません。' using errcode='42501';
  end if;
  if (tg_op='INSERT' and new.vendor_company_id is not null)
    or (tg_op='UPDATE' and new.vendor_company_id is distinct from old.vendor_company_id) then
    if auth.uid() is not null and not public.is_project_member(project,auth.uid(),array['owner']) and not (tg_op='UPDATE' and new.role='owner' and old.role<>'vendor' and new.vendor_company_id is not distinct from old.vendor_company_id and public.is_app_admin() and not exists(select 1 from public.project_members pm where pm.project_id=project and pm.role='owner' and public.is_internal_app_member(pm.user_id))) then
      raise exception '会社への所属はオーナーのみ変更できます。' using errcode='42501';
    end if;
  end if;
  if tg_op='UPDATE' and new.role='vendor' and
    (new.vendor_phase_ids is distinct from old.vendor_phase_ids or new.vendor_view_task_ids is distinct from old.vendor_view_task_ids) then
    raise exception 'ベンダーの閲覧範囲は会社単位で設定してください。' using errcode='22023';
  end if;
  return new;
end;
$$;

notify pgrst,'reload schema';
commit;
