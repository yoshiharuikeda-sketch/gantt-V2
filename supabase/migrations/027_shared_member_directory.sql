begin;

select pg_advisory_xact_lock(hashtextextended('shared-member-directory',27));
do $$ begin
  if exists(select 1 from public.member_directory group by email having count(*)>1) then
    raise exception '同じメールアドレスの台帳が複数あります。内容を確認してから共通台帳へ移行してください。' using errcode='23505';
  end if;
end $$;
alter table public.member_directory drop constraint member_directory_owner_id_email_key;
alter table public.member_directory add constraint member_directory_email_key unique(email);

-- Project roles are used only for this initial enrollment. Future access is
-- independent of project participation and uses confirmed Auth email addresses.
insert into public.member_directory(owner_id,name,email,company_name,kind,active)
select p.id,coalesce(nullif(btrim(p.display_name),''),lower(btrim(u.email))),lower(btrim(u.email)),'','internal',true
from public.profiles p join auth.users u on u.id=p.id where u.email is not null and (
  exists(select 1 from public.projects where owner_id=p.id)
  or exists(select 1 from public.project_members where user_id=p.id and role<>'vendor'))
on conflict(email) do update set kind='internal',active=true;

create function public.is_directory_staff(p_user_id uuid default auth.uid())
returns boolean language sql volatile security definer set search_path=public set row_security=off as $$
  select exists(select 1 from auth.users u join public.member_directory d on d.email=lower(btrim(u.email))
    where u.id=p_user_id and u.email_confirmed_at is not null and d.kind='internal' and d.active);
$$;
revoke all on function public.is_directory_staff(uuid) from public,anon;
grant execute on function public.is_directory_staff(uuid) to authenticated,service_role;

drop policy directory_owner on public.member_directory;
create policy directory_staff on public.member_directory for all to authenticated
  using(public.is_directory_staff()) with check(public.is_directory_staff());

create function public.guard_shared_directory() returns trigger
language plpgsql security definer set search_path=public set row_security=off as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('shared-member-directory',27));
  if auth.uid() is not null then
    if not public.is_directory_staff() then raise exception '社内メンバーのみ台帳を変更できます。' using errcode='42501'; end if;
    if tg_op='INSERT' and new.owner_id<>auth.uid() then raise exception '登録者が不正です。' using errcode='42501'; end if;
    if tg_op='UPDATE' then
      if new.id<>old.id or new.owner_id<>old.owner_id or new.created_at<>old.created_at then
        raise exception '登録者や台帳IDは変更できません。' using errcode='42501';
      end if;
      if old.kind='internal' and old.active and (new.kind<>'internal' or not new.active or new.email<>old.email)
        and exists(select 1 from auth.users where lower(btrim(email))=old.email and email_confirmed_at is not null)
        and not exists(select 1 from public.member_directory d join auth.users u on lower(btrim(u.email))=d.email
          where d.id<>old.id and d.kind='internal' and d.active and u.email_confirmed_at is not null) then
        raise exception '最後の社内アカウントは無効化・社外への変更・メール変更ができません。' using errcode='42501';
      end if;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.guard_shared_directory() from public,anon,authenticated;
create trigger guard_shared_directory before insert or update on public.member_directory
for each row execute function public.guard_shared_directory();

create function public.save_member_directory(p_data jsonb)
returns jsonb language plpgsql security invoker set search_path=public as $$
declare saved public.member_directory;
begin
  perform pg_advisory_xact_lock(hashtextextended('shared-member-directory',27));
  if not public.is_directory_staff() then raise exception '社内メンバーのみ台帳を変更できます。' using errcode='42501'; end if;
  if p_data-array['id','name','email','company_name','kind','active']<>'{}' then raise exception '入力項目が不正です。' using errcode='22023'; end if;
  if p_data ? 'id' then
    update public.member_directory set
      name=case when p_data ? 'name' then btrim(p_data->>'name') else name end,
      email=case when p_data ? 'email' then lower(btrim(p_data->>'email')) else email end,
      company_name=case when p_data ? 'company_name' then btrim(p_data->>'company_name') else company_name end,
      kind=case when p_data ? 'kind' then p_data->>'kind' else kind end,
      active=case when p_data ? 'active' then (p_data->>'active')::boolean else active end
      where id=(p_data->>'id')::uuid returning * into saved;
    if not found then raise exception '連絡先が見つかりません。' using errcode='22023'; end if;
  else
    insert into public.member_directory(owner_id,name,email,company_name,kind)
      values(auth.uid(),btrim(p_data->>'name'),lower(btrim(p_data->>'email')),coalesce(btrim(p_data->>'company_name'),''),p_data->>'kind') returning * into saved;
  end if;
  return to_jsonb(saved);
end;
$$;
revoke all on function public.save_member_directory(jsonb) from public,anon;
grant execute on function public.save_member_directory(jsonb) to authenticated;

create function public.import_member_directory(p_rows jsonb,p_duplicates text)
returns jsonb language plpgsql security invoker set search_path=public as $$
declare changed integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('shared-member-directory',27));
  if not public.is_directory_staff() then raise exception '社内メンバーのみ台帳を変更できます。' using errcode='42501'; end if;
  if jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows) not between 1 and 1000
    or p_duplicates not in ('skip','update') or p_duplicates is null then raise exception '取り込み内容が不正です。' using errcode='22023'; end if;
  if (select count(distinct lower(btrim(x.email))) from jsonb_to_recordset(p_rows) x(email text))<>jsonb_array_length(p_rows) then
    raise exception 'CSV内にメールアドレスの重複があります。' using errcode='22023'; end if;
  if p_duplicates='skip' then
    insert into public.member_directory(owner_id,name,email,company_name,kind)
      select auth.uid(),btrim(x.name),lower(btrim(x.email)),coalesce(btrim(x.company_name),''),x.kind
      from jsonb_to_recordset(p_rows) x(name text,email text,company_name text,kind text) on conflict(email) do nothing;
  else
    insert into public.member_directory(owner_id,name,email,company_name,kind)
      select auth.uid(),btrim(x.name),lower(btrim(x.email)),coalesce(btrim(x.company_name),''),x.kind
      from jsonb_to_recordset(p_rows) x(name text,email text,company_name text,kind text)
      on conflict(email) do update set name=excluded.name,email=excluded.email,company_name=excluded.company_name,kind=excluded.kind;
  end if;
  get diagnostics changed=row_count;
  return jsonb_build_object('count',changed,'skipped',jsonb_array_length(p_rows)-changed);
end;
$$;
revoke all on function public.import_member_directory(jsonb,text) from public,anon;
grant execute on function public.import_member_directory(jsonb,text) to authenticated;

create or replace function public.manage_vendor_links(p_project uuid,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path=public set row_security=off as $$
declare c public.member_directory; l public.vendor_guest_links; company uuid; result jsonb;
  h public.vendor_guest_history; parent public.tasks; item public.tasks;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_project::text,24));
  if not public.is_directory_staff() or not public.is_project_member(p_project,auth.uid(),array['owner']) then
    raise exception '共有の管理はオーナーのみ行えます。' using errcode='42501';
  end if;
  if p_action='history' then
    return (select coalesce(jsonb_agg(x),'[]') from (select id,email,operation,task_name,before_data,after_data,restored_at,created_at
      from public.vendor_guest_history where project_id=p_project order by created_at desc limit 100) x);
  elsif p_action='restore' then
    perform 1 from public.tasks where project_id=p_project order by id for update;
    select * into h from public.vendor_guest_history where id=(p_data->>'id')::uuid and project_id=p_project and operation='delete' and restored_at is null for update;
    if not found then raise exception '復元できる削除履歴がありません。' using errcode='22023'; end if;
    select * into parent from public.tasks where id=(h.after_data->>'parent_id')::uuid and project_id=p_project;
    if not found or parent.version<>(h.after_data->>'parent_version')::integer then raise exception 'CONFLICT' using errcode='40001'; end if;
    if exists(select 1 from jsonb_populate_recordset(null::public.tasks,h.before_data) b join public.tasks x on x.id=b.id) then raise exception 'CONFLICT' using errcode='40001'; end if;
    for item in select * from jsonb_populate_recordset(null::public.tasks,h.before_data) loop
      insert into public.tasks select (jsonb_populate_record(null::public.tasks,to_jsonb(item)||jsonb_build_object('version',item.version+1,'updated_by',auth.uid()))).*;
    end loop;
    update public.vendor_guest_history set restored_at=now() where id=h.id;
    insert into public.vendor_guest_history(project_id,link_id,email,company_id,scope_id,operation,task_name,after_data)
      values(p_project,h.link_id,(select email from public.profiles where id=auth.uid()),h.company_id,h.scope_id,'restore',h.task_name,h.before_data);
    return '{}';
  elsif p_action='list' then
    select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'contact_id',v.contact_id,'company_id',v.company_id,
      'expires_at',v.expires_at,'revoked_at',v.revoked_at,'name',d.name,'email',d.email,'active',d.active) order by d.name),'[]') into result
      from public.vendor_guest_links v join public.member_directory d on d.id=v.contact_id where v.project_id=p_project;
    return result;
  elsif p_action='revoke' then
    update public.vendor_guest_links set revoked_at=now() where id=(p_data->>'id')::uuid and project_id=p_project;
    if not found then raise exception '共有先が見つかりません。' using errcode='22023'; end if;
    delete from public.vendor_guest_sessions where link_id=(p_data->>'id')::uuid;
    return '{}';
  elsif p_action='issue' then
    select * into c from public.member_directory where id=(p_data->>'contact_id')::uuid for share;
    if not found or not c.active or c.kind<>'external' then raise exception '有効な社外メンバーを選択してください。' using errcode='22023'; end if;
    company:=(p_data->>'company_id')::uuid;
    if not exists(select 1 from public.project_vendor_companies where id=company and project_id=p_project) then
      raise exception 'このプロジェクトの会社を選択してください。' using errcode='22023'; end if;
    if (p_data->>'expires_at')::timestamptz is null or (p_data->>'expires_at')::timestamptz<=now()
      or p_data->>'token_hash' is null or length(p_data->>'token_hash')<>64 then
      raise exception '将来の利用終了日時を指定してください。' using errcode='22023'; end if;
    insert into public.vendor_guest_links(project_id,contact_id,company_id,token_hash,expires_at)
    values(p_project,c.id,company,p_data->>'token_hash',(p_data->>'expires_at')::timestamptz)
    on conflict(project_id,contact_id) do update set company_id=excluded.company_id,token_hash=excluded.token_hash,
      expires_at=excluded.expires_at,revoked_at=null returning * into l;
    delete from public.vendor_guest_sessions where link_id=l.id;
    return jsonb_build_object('id',l.id,'email',c.email,'name',c.name);
  end if;
  raise exception '操作が不正です。' using errcode='22023';
end;
$$;

create or replace function public.open_vendor_guest(p_link_hash text,p_email text,p_session_hash text)
returns jsonb language plpgsql security definer set search_path=public set row_security=off as $$
declare l public.vendor_guest_links; c public.member_directory; p public.projects;
begin
  select * into l from public.vendor_guest_links where token_hash=p_link_hash;
  if not found then raise exception 'リンクまたはメールアドレスを確認してください。' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(l.project_id::text,24));
  select * into l from public.vendor_guest_links where id=l.id for share;
  select * into c from public.member_directory where id=l.contact_id for share;
  select * into p from public.projects where id=l.project_id for share;
  if l.id is null or c.id is null or p.id is null or l.token_hash<>p_link_hash or l.revoked_at is not null or l.expires_at<=now() or not c.active
    or c.kind<>'external' or p.status<>'active' or c.email<>lower(btrim(p_email))
    or p_session_hash is null or length(p_session_hash)<>64 then
    raise exception 'リンクまたはメールアドレスを確認してください。' using errcode='42501'; end if;
  delete from public.vendor_guest_sessions where link_id=l.id and expires_at<=now();
  insert into public.vendor_guest_sessions(token_hash,link_id,email,expires_at)
    values(p_session_hash,l.id,c.email,least(l.expires_at,now()+interval '30 days'));
  return jsonb_build_object('expires_at',least(l.expires_at,now()+interval '30 days'));
end;
$$;

create or replace function public.vendor_guest_action(p_session_hash text,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path=public set row_security=off as $$
declare s public.vendor_guest_sessions; l public.vendor_guest_links; c public.member_directory; p public.projects;
  t public.tasks; parent public.tasks; saved public.tasks; item public.tasks;
  scope_id uuid; parent_scope uuid; target uuid; rows_before jsonb; rows_after jsonb; result jsonb;
  h public.vendor_guest_history; rec public.vendor_update_recipients; task_ids uuid[];
begin
  select * into s from public.vendor_guest_sessions where token_hash=p_session_hash;
  if not found then raise exception 'リンクから入り直してください。' using errcode='42501'; end if;
  select * into l from public.vendor_guest_links where id=s.link_id;
  perform pg_advisory_xact_lock(hashtextextended(l.project_id::text,24));
  select * into l from public.vendor_guest_links where id=s.link_id for share;
  select * into c from public.member_directory where id=l.contact_id for share;
  select * into p from public.projects where id=l.project_id for share;
  if l.id is null or c.id is null or p.id is null or s.expires_at<=now() or l.expires_at<=now() or l.revoked_at is not null or not c.active or c.kind<>'external'
    or p.status<>'active' or c.email<>s.email or l.token_hash is distinct from p_data->>'link_hash' then
    raise exception '共有が終了しています。' using errcode='42501'; end if;
  p_data:=p_data-'link_hash';
  if p_action='logout' then
    delete from public.vendor_guest_sessions where token_hash=p_session_hash;
    return '{}';
  end if;
  if p_action='read' then
    -- Return only allowed columns; dependencies and user IDs can identify hidden rows.
    select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'parent_task_id',v.parent_task_id,'name',v.name,
      'wbs',w.wbs,'description',v.description,'start_date',v.start_date,'end_date',v.end_date,'progress',v.progress,
      'status',v.status,'version',v.version,'display_order',v.display_order,
      'scope_id',public.guest_task_scope(v.id,p.id,l.company_id),
      'editable',v.assigned_company_id is null and v.assignee_id is null and public.guest_task_scope(v.id,p.id,l.company_id) is not null,
      'can_create',public.guest_task_scope(v.id,p.id,l.company_id) is not null) order by v.display_order,v.id),'[]') into result
    from public.tasks v left join public.guest_task_wbs(p.id) w on w.id=v.id where v.project_id=p.id and (
      public.guest_task_scope(v.id,p.id,l.company_id) is not null or exists(
        with recursive a as (select id,parent_task_id from public.tasks where id=v.id
          union select ancestor_node.id,ancestor_node.parent_task_id from public.tasks ancestor_node join a on ancestor_node.id=a.parent_task_id where ancestor_node.project_id=p.id)
        select 1 from a join public.project_vendor_companies co on co.id=l.company_id and co.project_id=p.id where a.id=any(co.view_task_ids)));
    return jsonb_build_object('project',jsonb_build_object('id',p.id,'name',p.name),'name',c.name,'email',s.email,'tasks',result,
      'requests',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'name',q.name,'message',q.message,'due_date',q.due_date,
        'status',r.status,'responded_email',r.responded_email) order by q.created_at desc),'[]') from public.vendor_update_recipients r
        join public.vendor_update_requests q on q.id=r.request_id where r.project_id=p.id and r.company_id=l.company_id),
      'history',(select coalesce(jsonb_agg(x),'[]') from (select id,email,operation,task_name,created_at,restored_at,
        operation='delete' and link_id=l.id and restored_at is null as can_restore from public.vendor_guest_history gh
        where project_id=p.id and link_id=l.id and company_id=l.company_id
          and public.guest_task_scope(gh.scope_id,p.id,l.company_id)=gh.scope_id order by created_at desc limit 30) x));
  elsif p_action='complete' then
    update public.vendor_update_recipients set status='completed',responded_at=now(),responded_email=s.email
      where id=(p_data->>'id')::uuid and project_id=p.id and company_id=l.company_id and status='pending' returning * into rec;
    if not found then raise exception '未完了の依頼が見つかりません。' using errcode='22023'; end if;
    insert into public.notifications(user_id,type,title,body,data)
      select user_id,'vendor_update_completed','更新完了の報告',c.name||' ('||s.email||') から完了報告が届きました。',jsonb_build_object('project_id',p.id)
      from public.project_members where project_id=p.id and role in ('owner','editor');
    return '{}';
  end if;
  perform 1 from public.tasks where project_id=p.id order by id for update;
  if p_action='restore' then
    select * into h from public.vendor_guest_history where id=(p_data->>'id')::uuid and link_id=l.id and project_id=p.id and company_id=l.company_id and operation='delete' and restored_at is null for update;
    if not found then raise exception '復元できる削除履歴がありません。' using errcode='22023'; end if;
    select * into parent from public.tasks where id=(h.after_data->>'parent_id')::uuid and project_id=p.id;
    if not found or parent.version<>(h.after_data->>'parent_version')::integer then raise exception 'CONFLICT: 削除後に親工程が変更されています。' using errcode='40001'; end if;
    scope_id:=public.guest_task_scope(parent.id,p.id,l.company_id);
    if scope_id is null or scope_id<>(h.after_data->>'scope_id')::uuid then raise exception '担当範囲が変わっています。' using errcode='42501'; end if;
    if exists(select 1 from jsonb_populate_recordset(null::public.tasks,h.before_data) b join public.tasks x on x.id=b.id) then raise exception 'CONFLICT'; end if;
    -- The saved subtree is ordered parent-first; original IDs remain stable.
    for item in select * from jsonb_populate_recordset(null::public.tasks,h.before_data) loop
      insert into public.tasks select (jsonb_populate_record(null::public.tasks,to_jsonb(item)||jsonb_build_object('version',item.version+1,'updated_by',null))).*;
    end loop;
    update public.vendor_guest_history set restored_at=now() where id=h.id;
    insert into public.vendor_guest_history(project_id,link_id,email,company_id,scope_id,operation,task_name,after_data)
      values(p.id,l.id,s.email,l.company_id,h.scope_id,'restore',h.task_name,h.before_data);
    return '{}';
  end if;
  if p_action not in ('create','update','move','delete') then raise exception '操作が不正です。' using errcode='22023'; end if;
  target:=(p_data->>'id')::uuid;
  if p_action<>'create' then
    select * into t from public.tasks where id=target and project_id=p.id;
    if not found then raise exception 'タスクが見つかりません。' using errcode='42501'; end if;
    if (p_data->>'version')::integer is distinct from t.version then raise exception 'CONFLICT: 他の更新が入りました。' using errcode='40001'; end if;
    scope_id:=public.guest_task_scope(t.id,p.id,l.company_id);
    if scope_id is null or scope_id=t.id or t.assigned_company_id is not null or t.assignee_id is not null then raise exception '担当工程の配下だけ変更できます。' using errcode='42501'; end if;
    rows_before:=to_jsonb(t);
  end if;
  if p_action in ('create','move') then
    select * into parent from public.tasks where id=(p_data->>'parent_task_id')::uuid and project_id=p.id;
    if not found then raise exception '担当範囲内の親工程を選択してください。' using errcode='42501'; end if;
    parent_scope:=public.guest_task_scope(parent.id,p.id,l.company_id);
    if parent_scope is null or (p_action='move' and (parent_scope<>scope_id or parent.phase_id is distinct from t.phase_id)) then raise exception '同じ担当工程の配下へだけ移動できます。' using errcode='42501'; end if;
  end if;
  if p_action in ('move','delete') then
    with recursive subtree as (select id,0 depth from public.tasks where id=t.id
      union all select x.id,b.depth+1 from public.tasks x join subtree b on x.parent_task_id=b.id where x.project_id=p.id)
      select array_agg(id order by depth,id) into task_ids from subtree;
    if exists(select 1 from public.tasks where id=any(task_ids) and (assigned_company_id is not null or assignee_id is not null)) then
      raise exception '別の担当設定を含む工程は変更できません。' using errcode='42501'; end if;
    if p_action='move' and parent.id=any(task_ids) then raise exception '自分や子孫を親にはできません。' using errcode='22023'; end if;
  end if;
  if p_action='create' then
    scope_id:=parent_scope;
    if p_data - array['parent_task_id','name'] <> '{}' then raise exception '追加項目が不正です。' using errcode='22023'; end if;
    if length(btrim(coalesce(p_data->>'name',''))) not between 1 and 200 then raise exception 'タスク名を入力してください。' using errcode='22023'; end if;
    insert into public.tasks(project_id,parent_task_id,phase_id,name,display_order)
      values(p.id,parent.id,parent.phase_id,btrim(p_data->>'name'),(select coalesce(max(display_order),0)+1 from public.tasks where project_id=p.id)) returning * into saved;
  elsif p_action='update' then
    if p_data - array['id','version','name','description','start_date','end_date','progress','status'] <> '{}' then raise exception '変更できない項目が含まれています。' using errcode='42501'; end if;
    saved:=jsonb_populate_record(t,p_data-array['id','version']);
    if length(btrim(saved.name)) not between 1 and 200 or length(saved.description)>10000 or saved.progress is null
      or saved.status is null or (saved.start_date is not null and saved.end_date is not null and saved.start_date>saved.end_date) then raise exception '入力内容を確認してください。' using errcode='22023'; end if;
    if exists(select 1 from public.tasks where parent_task_id=t.id) and (saved.progress<>t.progress or saved.start_date is distinct from t.start_date or saved.end_date is distinct from t.end_date) then
      raise exception '子を持つ工程の日付・進捗は直接変更できません。' using errcode='22023'; end if;
    update public.tasks set name=saved.name,description=saved.description,start_date=saved.start_date,end_date=saved.end_date,
      progress=saved.progress,status=saved.status,version=version+1,updated_by=null where id=t.id returning * into saved;
  elsif p_action='move' then
    update public.tasks set parent_task_id=parent.id,version=version+1,updated_by=null where id=t.id returning * into saved;
  elsif p_action='delete' then
    select jsonb_agg(to_jsonb(x) order by array_position(task_ids,x.id)) into rows_before from public.tasks x where id=any(task_ids);
    -- Parent version is checked on restore; descendant edits conflict even if
    -- they do not affect the selected row's version.
    if p_data->'subtree_versions' is distinct from (select jsonb_object_agg(id::text,version) from public.tasks where id=any(task_ids)) then raise exception 'CONFLICT: 配下のタスクが変更されています。' using errcode='40001'; end if;
    delete from public.tasks where id=t.id;
    select * into parent from public.tasks where id=t.parent_task_id;
    rows_after:=jsonb_build_object('parent_id',parent.id,'parent_version',parent.version,'scope_id',scope_id);
  end if;
  if p_action<>'delete' then rows_after:=to_jsonb(saved); end if;
  insert into public.vendor_guest_history(project_id,link_id,email,company_id,scope_id,operation,task_name,before_data,after_data)
    values(p.id,l.id,s.email,l.company_id,scope_id,p_action,coalesce(saved.name,t.name),rows_before,rows_after);
  return '{}';
end;
$$;

create or replace function public.vendor_guest_company_ids(p_project uuid)
returns uuid[] language plpgsql stable security definer set search_path=public set row_security=off as $$
begin
  if not public.is_project_member(p_project,auth.uid(),array['owner','editor']) then return '{}'; end if;
  return (select coalesce(array_agg(distinct l.company_id),'{}') from public.vendor_guest_links l
    join public.member_directory d on d.id=l.contact_id join public.projects p on p.id=l.project_id
    where l.project_id=p_project and l.revoked_at is null and l.expires_at>now() and d.active
      and d.kind='external' and p.status='active');
end;
$$;

notify pgrst, 'reload schema';
commit;
