begin;

create table public.member_directory (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id),
  name text not null check(length(btrim(name)) between 1 and 200),
  email text not null check(email=lower(btrim(email)) and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  company_name text not null default '' check(length(company_name)<=200),
  kind text not null check(kind in ('internal','external')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique(owner_id,email), unique(id,owner_id)
);
alter table public.member_directory enable row level security;
create policy directory_owner on public.member_directory for all to authenticated
  using(owner_id=auth.uid()) with check(owner_id=auth.uid());
revoke all on public.member_directory from anon,authenticated;
grant select,insert,update on public.member_directory to authenticated;

create table public.vendor_guest_links (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  contact_id uuid not null references public.member_directory(id),
  company_id uuid not null,
  token_hash text not null unique check(length(token_hash)=64),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key(company_id,project_id) references public.project_vendor_companies(id,project_id),
  unique(project_id,contact_id)
);
create table public.vendor_guest_sessions (
  token_hash text primary key check(length(token_hash)=64),
  link_id uuid not null references public.vendor_guest_links(id) on delete cascade,
  email text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create table public.vendor_guest_history (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  link_id uuid references public.vendor_guest_links(id) on delete set null,
  email text not null,
  company_id uuid not null,
  scope_id uuid,
  operation text not null,
  task_name text not null,
  before_data jsonb,
  after_data jsonb,
  restored_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.vendor_update_recipients add column responded_email text;
create index on public.vendor_guest_history(project_id,created_at desc);
create index on public.vendor_guest_links(company_id,project_id);
alter table public.vendor_guest_links enable row level security;
alter table public.vendor_guest_sessions enable row level security;
alter table public.vendor_guest_history enable row level security;
revoke all on public.vendor_guest_links,public.vendor_guest_sessions,public.vendor_guest_history from anon,authenticated;
create policy guest_history_owner on public.vendor_guest_history for select to authenticated
  using(public.is_project_member(project_id,auth.uid(),array['owner','editor']));
grant select on public.vendor_guest_history to authenticated;

-- The nearest explicit assignment is the boundary. Nested assignments never
-- grant their parent's vendor write access, even when they name the same company.
create function public.guest_task_scope(p_task uuid,p_project uuid,p_company uuid)
returns uuid language sql stable security definer set search_path=public set row_security=off as $$
  with recursive a as (
    select id,parent_task_id,assigned_company_id,assignee_id,0 depth,array[id] path from public.tasks where id=p_task and project_id=p_project
    union all
    select t.id,t.parent_task_id,t.assigned_company_id,t.assignee_id,a.depth+1,a.path||t.id
    from a join public.tasks t on t.id=a.parent_task_id where t.project_id=p_project and not t.id=any(a.path)
  ) select case when assigned_company_id=p_company then id end from a
    where assigned_company_id is not null or assignee_id is not null order by depth limit 1;
$$;
revoke all on function public.guest_task_scope(uuid,uuid,uuid) from public,anon,authenticated;

create function public.manage_vendor_links(p_project uuid,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path=public set row_security=off as $$
declare c public.member_directory; l public.vendor_guest_links; company uuid; result jsonb;
  h public.vendor_guest_history; parent public.tasks; item public.tasks;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_project::text,24));
  if auth.uid() is null or not public.is_project_member(p_project,auth.uid(),array['owner']) then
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
    select * into c from public.member_directory where id=(p_data->>'contact_id')::uuid and owner_id=auth.uid() for share;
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
revoke all on function public.manage_vendor_links(uuid,text,jsonb) from public,anon;
grant execute on function public.manage_vendor_links(uuid,text,jsonb) to authenticated;

create function public.open_vendor_guest(p_link_hash text,p_email text,p_session_hash text)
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
    or c.kind<>'external' or p.status<>'active' or c.owner_id<>p.owner_id or c.email<>lower(btrim(p_email))
    or p_session_hash is null or length(p_session_hash)<>64 then
    raise exception 'リンクまたはメールアドレスを確認してください。' using errcode='42501'; end if;
  delete from public.vendor_guest_sessions where link_id=l.id and expires_at<=now();
  insert into public.vendor_guest_sessions(token_hash,link_id,email,expires_at)
    values(p_session_hash,l.id,c.email,least(l.expires_at,now()+interval '30 days'));
  return jsonb_build_object('expires_at',least(l.expires_at,now()+interval '30 days'));
end;
$$;
revoke all on function public.open_vendor_guest(text,text,text) from public,anon,authenticated;
grant execute on function public.open_vendor_guest(text,text,text) to service_role;

create function public.guest_task_wbs(p_project uuid)
returns table(id uuid,wbs text) language sql stable security definer set search_path=public set row_security=off as $$
  with recursive ranked as (
    select t.id,t.parent_task_id,row_number() over(partition by t.parent_task_id order by t.display_order,t.id)::text n
    from public.tasks t where t.project_id=p_project
  ), tree as (
    select r.id,r.n wbs,array[r.id] path from ranked r where r.parent_task_id is null
    union all select r.id,tree.wbs||'.'||r.n,tree.path||r.id from ranked r join tree on r.parent_task_id=tree.id where not r.id=any(tree.path)
  ) select id,wbs from tree;
$$;
revoke all on function public.guest_task_wbs(uuid) from public,anon,authenticated;

create function public.vendor_guest_action(p_session_hash text,p_action text,p_data jsonb default '{}')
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
    or p.status<>'active' or c.owner_id<>p.owner_id or c.email<>s.email or l.token_hash is distinct from p_data->>'link_hash' then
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
revoke all on function public.vendor_guest_action(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.vendor_guest_action(text,text,jsonb) to service_role;

-- Requests track work and completion; they no longer grant/revoke edit access.
create or replace function public.vendor_edit_request_open(p_project_id uuid)
returns boolean language sql stable security definer set search_path=public as $$ select true; $$;
create or replace function public.guard_vendor_update_request() returns trigger
language plpgsql security definer set search_path=public set row_security=off as $$
declare project uuid;
begin
  project:=case when tg_op='DELETE' then old.project_id else new.project_id end;
  if pg_trigger_depth()=1 and public.is_project_member(project,auth.uid(),array['vendor']) then
    perform pg_advisory_xact_lock(hashtextextended(project::text,24));
    if (tg_op='INSERT' and not public.in_assigned_task_scope(new.parent_task_id,project))
      or (tg_op<>'INSERT' and not public.in_assigned_task_scope(old.parent_task_id,project)) then
      raise exception '担当範囲外です。' using errcode='42501'; end if;
  end if;
  if tg_op='DELETE' then return old; else return new; end if;
end;
$$;
create or replace function public.create_vendor_update_request(p_project_id uuid,p_name text,p_company_ids uuid[],p_message text default null,p_due_date date default null)
returns uuid language plpgsql security definer set search_path=public set row_security=off as $$
declare request_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_project_id::text,24));
  if auth.uid() is null or not public.is_project_member(p_project_id,auth.uid(),array['owner','editor']) then
    raise exception '更新を依頼する権限がありません。' using errcode='42501';
  end if;
  if p_name is null or length(btrim(p_name)) not between 1 and 100 or length(p_message)>4000
    or coalesce(cardinality(p_company_ids),0)=0 or cardinality(p_company_ids)>100
    or exists(select 1 from unnest(p_company_ids) c where c is null or not exists(
      select 1 from public.project_vendor_companies where id=c and project_id=p_project_id)
      or (not exists(select 1 from public.project_members where project_id=p_project_id and vendor_company_id=c and role='vendor')
        and not exists(select 1 from public.vendor_guest_links l join public.member_directory d on d.id=l.contact_id
          where l.project_id=p_project_id and l.company_id=c and l.revoked_at is null and l.expires_at>now() and d.active and d.kind='external'))) then
    raise exception 'リクエスト名と、参加者のいる会社を指定してください。' using errcode='22023';
  end if;
  if exists(select 1 from public.vendor_update_recipients where project_id=p_project_id and company_id=any(p_company_ids) and status='pending') then
    raise exception '選択した会社には進行中のリクエストがあります。' using errcode='23505';
  end if;
  insert into public.vendor_update_requests(project_id,name,message,due_date,requester_id)
    values(p_project_id,btrim(p_name),nullif(btrim(p_message),''),p_due_date,auth.uid()) returning id into request_id;
  insert into public.vendor_update_recipients(request_id,project_id,company_id)
    select request_id,p_project_id,c from (select distinct unnest(p_company_ids) c) selected;
  insert into public.notifications(user_id,type,title,body,data)
    select user_id,'vendor_update_requested','更新依頼: '||btrim(p_name),p_message,
      jsonb_build_object('project_id',p_project_id,'vendor_update_request_id',request_id)
    from public.project_members where project_id=p_project_id and role='vendor' and vendor_company_id=any(p_company_ids);
  return request_id;
end;
$$;

create function public.vendor_guest_company_ids(p_project uuid)
returns uuid[] language plpgsql stable security definer set search_path=public set row_security=off as $$
begin
  if not public.is_project_member(p_project,auth.uid(),array['owner','editor']) then return '{}'; end if;
  return (select coalesce(array_agg(distinct l.company_id),'{}') from public.vendor_guest_links l
    join public.member_directory d on d.id=l.contact_id join public.projects p on p.id=l.project_id
    where l.project_id=p_project and l.revoked_at is null and l.expires_at>now() and d.active
      and d.kind='external' and d.owner_id=p.owner_id and p.status='active');
end;
$$;
revoke all on function public.vendor_guest_company_ids(uuid) from public,anon;
grant execute on function public.vendor_guest_company_ids(uuid) to authenticated;

create or replace function public.in_assigned_task_scope(p_task_id uuid,p_project_id uuid)
returns boolean language sql stable security definer set search_path=public set row_security=off as $$
  with recursive ancestors as (
    select id,parent_task_id,assignee_id,assigned_company_id,array[id] path from public.tasks where id=p_task_id and project_id=p_project_id
    union all
    select t.id,t.parent_task_id,t.assignee_id,t.assigned_company_id,a.path||t.id
    from ancestors a join public.tasks t on t.id=a.parent_task_id
    where t.project_id=p_project_id and not t.id=any(a.path)
  )
  select case when public.is_project_member(p_project_id,auth.uid(),array['vendor']) then
    public.guest_task_scope(p_task_id,p_project_id,public.current_vendor_company(p_project_id)) is not null
  else exists(select 1 from public.project_members m where m.project_id=p_project_id and m.user_id=auth.uid()
    and exists(select 1 from ancestors a where case when m.role='vendor'
      then a.assigned_company_id=m.vendor_company_id else a.assignee_id=auth.uid() end)) end;
$$;

create or replace function public.finish_vendor_update_request(p_recipient_id uuid,p_action text)
returns void language plpgsql security definer set search_path=public set row_security=off as $$
declare recipient public.vendor_update_recipients; request public.vendor_update_requests; project uuid;
begin
  select project_id into project from public.vendor_update_recipients where id=p_recipient_id;
  if not found then raise exception '更新リクエストが見つかりません。' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(project::text,24));
  select * into recipient from public.vendor_update_recipients where id=p_recipient_id;
  if auth.uid() is null or p_action is null or p_action not in ('complete','cancel') then
    raise exception '操作が不正です。' using errcode='22023';
  end if;
  if p_action='complete' then
    if recipient.company_id is null or recipient.company_id is distinct from public.current_vendor_company(project) then
      raise exception '自分の会社宛の依頼だけ完了できます。' using errcode='42501';
    end if;
  elsif not public.is_project_member(project,auth.uid(),array['owner','editor']) then
    raise exception '依頼を取り消す権限がありません。' using errcode='42501';
  end if;
  update public.vendor_update_recipients set status=case when p_action='complete' then 'completed' else 'cancelled' end,
    responded_at=now(),responded_by=auth.uid() where id=p_recipient_id and status='pending';
  if not found then raise exception 'このリクエストは既に終了しています。' using errcode='23505'; end if;
  select * into request from public.vendor_update_requests where id=recipient.request_id;
  insert into public.notifications(user_id,type,title,body,data)
    select user_id,case when p_action='complete' then 'vendor_update_completed' else 'vendor_update_cancelled' end,
      case when p_action='complete' then '編集完了: ' else '更新依頼の取消: ' end||request.name,
      coalesce((select name from public.project_vendor_companies where id=recipient.company_id),'ベンダー')||
      case when p_action='complete' then 'が更新完了を報告しました。' else 'への依頼を取り消しました。' end,
      jsonb_build_object('project_id',project,'vendor_update_request_id',recipient.request_id)
    from public.project_members where project_id=project and
      (role in ('owner','editor') or (role='vendor' and vendor_company_id=recipient.company_id));
end;
$$;


create or replace function public.guard_task_responsibility()
returns trigger language plpgsql security definer
set search_path = public set row_security = off as $$
declare admin boolean; assignment_changed boolean;
begin
  -- Administrative migrations and service-role maintenance have no user JWT.
  if auth.uid() is null then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  admin := public.is_project_member(
    case when tg_op = 'DELETE' then old.project_id else new.project_id end,
    auth.uid(), array['owner','editor']);
  if tg_op = 'DELETE' then
    if not admin and exists (
      with recursive subtree as (
        select id, assignee_id from public.tasks where id = old.id
        union
        select t.id,t.assignee_id from public.tasks t join subtree s on t.parent_task_id = s.id
      ) select 1 from subtree where assignee_id is not null
    ) then raise exception '担当が設定されたタスクは管理者だけが削除できます。' using errcode='42501'; end if;
    return old;
  end if;
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id or new.project_id is distinct from old.project_id then
      raise exception 'タスクの所属は変更できません。' using errcode='42501';
    end if;
    if not admin and (new.phase_id is distinct from old.phase_id or new.assignee_id is distinct from old.assignee_id
      or new.vendor_id is distinct from old.vendor_id) then
      raise exception '担当は管理者だけが変更できます。' using errcode='42501';
    end if;
    if not admin and new.parent_task_id is distinct from old.parent_task_id then
      if not public.is_project_member(new.project_id,auth.uid(),array['vendor'])
        or old.assignee_id is not null or old.assigned_company_id is not null
        or public.guest_task_scope(old.id,old.project_id,public.current_vendor_company(old.project_id)) is null
        or public.guest_task_scope(old.id,old.project_id,public.current_vendor_company(old.project_id)) is distinct from
          public.guest_task_scope(new.parent_task_id,new.project_id,public.current_vendor_company(new.project_id)) then
        raise exception '同じ担当工程の配下へだけ移動できます。' using errcode='42501';
      end if;
      if exists(with recursive subtree as (
        select id,assignee_id,assigned_company_id from public.tasks where id=old.id
        union select x.id,x.assignee_id,x.assigned_company_id from public.tasks x join subtree b on x.parent_task_id=b.id
      ) select 1 from subtree where id=new.parent_task_id or assignee_id is not null or assigned_company_id is not null) then
        raise exception '担当工程を含む移動や循環する移動はできません。' using errcode='42501';
      end if;
    end if;
    assignment_changed := new.assignee_id is distinct from old.assignee_id;
  else
    assignment_changed := new.assignee_id is not null;
    if not admin and (new.assignee_id is not null or new.vendor_id is not null) then
      raise exception '担当は管理者だけが変更できます。' using errcode='42501';
    end if;
  end if;
  if new.parent_task_id is not null and not exists (
    select 1 from public.tasks p where p.id = new.parent_task_id and p.project_id = new.project_id
      and p.id <> new.id and p.phase_id is not distinct from new.phase_id
  ) then raise exception '親タスクの所属が不正です。'; end if;
  if assignment_changed then
    if not admin then raise exception '担当は管理者だけが変更できます。' using errcode='42501'; end if;
    if new.assignee_id is not null then
      if not exists(select 1 from public.project_members where project_id=new.project_id and user_id=new.assignee_id) then
        raise exception 'プロジェクト参加者を選択してください。';
      end if;
    end if;
  end if;
  return new;
end;
$$;

create function public.apply_vendor_task_hierarchy(p_project_id uuid,p_positions jsonb,p_versions jsonb)
returns setof public.tasks language plpgsql security definer set search_path=public set row_security=off as $$
declare company uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_project_id::text,24));
  if not public.is_project_member(p_project_id,auth.uid(),array['vendor']) then raise exception '担当範囲外です。' using errcode='42501'; end if;
  company:=public.current_vendor_company(p_project_id);
  perform 1 from public.tasks where project_id=p_project_id order by id for update;
  if jsonb_typeof(p_positions)<>'array' or jsonb_typeof(p_versions)<>'array' then raise exception '階層データが不正です。'; end if;
  if exists(select 1 from jsonb_to_recordset(p_positions) x(id uuid,parent_task_id uuid,display_order integer)
    left join public.tasks t on t.id=x.id and t.project_id=p_project_id
    where t.id is null or x.display_order is null or x.display_order<0
      or not (public.guest_task_scope(t.id,p_project_id,company) is not null or public.vendor_custom_task_visible(t.id,p_project_id))) then
    raise exception '担当範囲外です。' using errcode='42501';
  end if;
  if (select count(distinct x.id) from jsonb_to_recordset(p_positions) x(id uuid))<>jsonb_array_length(p_positions)
    or (select count(distinct x.id) from jsonb_to_recordset(p_versions) x(id uuid))<>jsonb_array_length(p_versions)
    or jsonb_array_length(p_positions)<>jsonb_array_length(p_versions)
    or exists(select 1 from jsonb_to_recordset(p_positions) x(id uuid) left join jsonb_to_recordset(p_versions) v(id uuid,version integer) on v.id=x.id
      join public.tasks t on t.id=x.id where v.version is distinct from t.version) then raise exception 'CONFLICT'; end if;
  if exists(select 1 from jsonb_to_recordset(p_positions) x(id uuid,parent_task_id uuid)
    join public.tasks t on t.id=x.id where t.parent_task_id is distinct from x.parent_task_id and (
      t.assignee_id is not null or t.assigned_company_id is not null or public.guest_task_scope(t.id,p_project_id,company) is null
      or public.guest_task_scope(t.id,p_project_id,company) is distinct from public.guest_task_scope(x.parent_task_id,p_project_id,company))) then
    raise exception '担当工程の配下だけ変更できます。' using errcode='42501';
  end if;
  -- Validate the proposed graph as a whole, including rows omitted by the client.
  if exists(with recursive positions as (
    select t.id,case when x.id is not null then x.parent_task_id else t.parent_task_id end parent_task_id
    from public.tasks t left join jsonb_to_recordset(p_positions) x(id uuid,parent_task_id uuid) on x.id=t.id where t.project_id=p_project_id
  ), walk as (
    select id,parent_task_id,array[id] path,false cycle from positions
    union all select w.id,p.parent_task_id,w.path||p.id,p.id=any(w.path) from walk w join positions p on p.id=w.parent_task_id where not w.cycle
  ) select 1 from walk where cycle) then raise exception '階層が循環しています。' using errcode='22023'; end if;
  update public.tasks t set parent_task_id=x.parent_task_id,display_order=x.display_order,version=t.version+1,updated_by=auth.uid()
    from jsonb_to_recordset(p_positions) x(id uuid,parent_task_id uuid,display_order integer)
    where t.id=x.id and t.project_id=p_project_id and t.assignee_id is null and t.assigned_company_id is null
      and public.guest_task_scope(t.id,p_project_id,company) is not null
      and (t.parent_task_id is distinct from x.parent_task_id or t.display_order<>x.display_order);
  return query select t.* from public.tasks t where t.project_id=p_project_id and
    (public.guest_task_scope(t.id,p_project_id,company) is not null or public.vendor_custom_task_visible(t.id,p_project_id)) order by t.display_order;
end;
$$;
revoke all on function public.apply_vendor_task_hierarchy(uuid,jsonb,jsonb) from public,anon;
grant execute on function public.apply_vendor_task_hierarchy(uuid,jsonb,jsonb) to authenticated;

create or replace function public.apply_task_hierarchy(p_project_id uuid, p_positions jsonb, p_versions jsonb)
returns setof public.tasks
language plpgsql security definer set search_path = public
as $$
declare total integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_project_id::text,24));
  if public.is_project_member(p_project_id,auth.uid(),array['vendor']) then
    return query select * from public.apply_vendor_task_hierarchy(p_project_id,p_positions,p_versions);
    return;
  end if;
  if auth.uid() is null or not public.is_project_member(p_project_id, auth.uid(), array['owner','editor']) then
    raise exception '階層を変更する権限がありません。' using errcode = '42501';
  end if;
  perform 1 from public.projects where id = p_project_id for update;
  perform 1 from public.tasks where project_id = p_project_id order by id for update;
  select count(*) into total from public.tasks where project_id = p_project_id;
  if jsonb_typeof(p_positions) <> 'array' or jsonb_typeof(p_versions) <> 'array'
    or jsonb_array_length(p_positions) <> total or jsonb_array_length(p_versions) <> total then
    raise exception 'CONFLICT';
  end if;
  if (select count(distinct x.id) from jsonb_to_recordset(p_versions) as x(id uuid, version integer)) <> total
    or exists (select 1 from jsonb_to_recordset(p_versions) as x(id uuid, version integer)
      left join public.tasks t on t.id = x.id and t.project_id = p_project_id
      where t.id is null or x.version is distinct from t.version) then raise exception 'CONFLICT'; end if;
  if (select count(distinct x.id) from jsonb_to_recordset(p_positions) as x(id uuid)) <> total
    or (select count(distinct x.display_order) from jsonb_to_recordset(p_positions) as x(display_order integer)) <> total then
    raise exception '階層データが重複しています。';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_positions) as x(id uuid, parent_task_id uuid, display_order integer)
    left join public.tasks t on t.id = x.id and t.project_id = p_project_id
    left join public.tasks p on p.id = x.parent_task_id and p.project_id = p_project_id
    where t.id is null or x.display_order is null or x.display_order < 0 or x.display_order >= total
      or (x.parent_task_id is not null and (p.id is null or p.id = t.id or p.phase_id is distinct from t.phase_id))
  ) then raise exception '親タスクまたは表示順が不正です。'; end if;
  if exists (
    with recursive positions as (
      select * from jsonb_to_recordset(p_positions) as x(id uuid, parent_task_id uuid)
    ), walk as (
      select id, parent_task_id, array[id] as path, false as cycle from positions
      union all
      select w.id, p.parent_task_id, w.path || p.id, p.id = any(w.path)
      from walk w join positions p on p.id = w.parent_task_id where not w.cycle
    ) select 1 from walk where cycle
  ) then raise exception '親子関係が循環しています。'; end if;
  update public.tasks t set parent_task_id = x.parent_task_id, display_order = x.display_order,
    version = t.version + 1, updated_by = auth.uid()
  from jsonb_to_recordset(p_positions) as x(id uuid, parent_task_id uuid, display_order integer)
  where t.id = x.id and t.project_id = p_project_id
    and (t.parent_task_id is distinct from x.parent_task_id or t.display_order <> x.display_order);
  return query select * from public.tasks where project_id = p_project_id order by display_order;
end;
$$;

commit;
