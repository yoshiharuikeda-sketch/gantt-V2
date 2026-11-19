begin;

create table public.project_vendor_companies (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null check (name=btrim(name) and length(name) between 1 and 200),
  view_task_ids uuid[],
  created_at timestamptz not null default now(),
  unique(project_id,name),
  unique(id,project_id)
);
alter table public.project_members add column vendor_company_id uuid;
alter table public.project_members add constraint member_company_project_fk
  foreign key(vendor_company_id,project_id) references public.project_vendor_companies(id,project_id);
alter table public.project_members add constraint vendor_company_role check (vendor_company_id is null or role='vendor');
alter table public.tasks add column assigned_company_id uuid;
alter table public.tasks add constraint task_company_project_fk
  foreign key(assigned_company_id,project_id) references public.project_vendor_companies(id,project_id);
alter table public.tasks add constraint task_one_assignment check (assigned_company_id is null or assignee_id is null);
create index on public.project_members(project_id,vendor_company_id);
create index on public.tasks(project_id,assigned_company_id);

-- Names from editable profiles are not trusted company memberships. Owners set
-- up project companies explicitly; old assignments/scopes remain as legacy data.
alter table public.vendor_update_recipients alter column vendor_id drop not null;
alter table public.vendor_update_recipients add column company_id uuid;
alter table public.vendor_update_recipients add column responded_by uuid references public.profiles(id) on delete set null;
alter table public.vendor_update_recipients add constraint recipient_company_project_fk
  foreign key(company_id,project_id) references public.project_vendor_companies(id,project_id);
alter table public.vendor_update_recipients add constraint recipient_one_target
  check ((vendor_id is null) <> (company_id is null));
alter table public.vendor_update_recipients add constraint recipient_company_unique unique(request_id,company_id);
insert into public.notifications(user_id,type,title,body,data)
select vendor_id,'vendor_update_cancelled','会社単位の管理への切替',
  '個人宛の更新依頼を終了しました。会社の設定後に改めて依頼されます。',
  jsonb_build_object('project_id',project_id,'vendor_update_request_id',request_id)
from public.vendor_update_recipients where status='pending';
update public.vendor_update_recipients set status='cancelled',responded_at=now() where status='pending';
create unique index company_one_open_request on public.vendor_update_recipients(project_id,company_id) where status='pending';

create function public.current_vendor_company(p_project_id uuid)
returns uuid language sql stable security definer set search_path=public set row_security=off as $$
  select vendor_company_id from public.project_members
  where project_id=p_project_id and user_id=auth.uid() and role='vendor';
$$;
revoke all on function public.current_vendor_company(uuid) from public,anon;
grant execute on function public.current_vendor_company(uuid) to authenticated;

alter table public.project_vendor_companies enable row level security;
create policy company_read on public.project_vendor_companies for select to authenticated using (
  public.is_project_member(project_id,auth.uid(),array['owner','editor','viewer','limited_viewer'])
  or id=public.current_vendor_company(project_id)
);
create policy company_insert on public.project_vendor_companies for insert to authenticated
  with check(public.is_project_member(project_id,auth.uid(),array['owner']));
create policy company_update on public.project_vendor_companies for update to authenticated
  using(public.is_project_member(project_id,auth.uid(),array['owner']))
  with check(public.is_project_member(project_id,auth.uid(),array['owner']));
revoke all on public.project_vendor_companies from anon,authenticated;
grant select,insert,update on public.project_vendor_companies to authenticated;

-- Project-wide locks cover membership/scope changes, company completion and
-- vendor saves, including writes made outside the application's API.
create function public.guard_project_vendor_company() returns trigger
language plpgsql security definer set search_path=public set row_security=off as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.project_id::text,24));
  if auth.uid() is not null and not public.is_project_member(new.project_id,auth.uid(),array['owner']) then
    raise exception '会社の設定はオーナーのみ変更できます。' using errcode='42501';
  end if;
  if tg_op='UPDATE' and (new.id<>old.id or new.project_id<>old.project_id) then
    raise exception '会社の所属は変更できません。' using errcode='42501';
  end if;
  if (tg_op='INSERT' or new.view_task_ids is distinct from old.view_task_ids)
    and new.view_task_ids is not null and exists(select 1 from unnest(new.view_task_ids) t
    where t is null or not exists(select 1 from public.tasks where id=t and project_id=new.project_id)) then
    raise exception 'このプロジェクトの工程を指定してください。' using errcode='22023';
  end if;
  return new;
end;
$$;
create trigger guard_project_vendor_company before insert or update on public.project_vendor_companies
for each row execute function public.guard_project_vendor_company();

create function public.guard_vendor_company_membership() returns trigger
language plpgsql security definer set search_path=public set row_security=off as $$
declare project uuid;
begin
  project := case when tg_op='DELETE' then old.project_id else new.project_id end;
  perform pg_advisory_xact_lock(hashtextextended(project::text,24));
  if tg_op in ('UPDATE','DELETE') and pg_trigger_depth()=1 and auth.uid() is not null
    and not public.is_project_member(project,auth.uid(),array['owner']) then
    raise exception 'メンバーの設定はオーナーのみ変更できます。' using errcode='42501';
  end if;
  if tg_op='DELETE' then return old; end if;
  if tg_op='UPDATE' and (new.project_id<>old.project_id or new.user_id<>old.user_id or new.id<>old.id) then
    raise exception 'メンバーの所属は変更できません。' using errcode='42501';
  end if;
  if (tg_op='INSERT' and new.vendor_company_id is not null)
    or (tg_op='UPDATE' and new.vendor_company_id is distinct from old.vendor_company_id) then
    if auth.uid() is not null and not public.is_project_member(project,auth.uid(),array['owner']) then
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
create trigger guard_vendor_company_membership before insert or update or delete on public.project_members
for each row execute function public.guard_vendor_company_membership();

-- The profile field is historical only. Project company names are owner-managed.
create function public.guard_profile_company_name() returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and new.vendor_company_name is distinct from old.vendor_company_name then
    raise exception '会社名はプロジェクトのオーナーが設定します。' using errcode='42501';
  end if;
  return new;
end;
$$;
create trigger guard_profile_company_name before update on public.profiles
for each row execute function public.guard_profile_company_name();

create or replace function public.in_assigned_task_scope(p_task_id uuid,p_project_id uuid)
returns boolean language sql stable security definer set search_path=public set row_security=off as $$
  with recursive ancestors as (
    select id,parent_task_id,assignee_id,assigned_company_id,array[id] path from public.tasks where id=p_task_id and project_id=p_project_id
    union all
    select t.id,t.parent_task_id,t.assignee_id,t.assigned_company_id,a.path||t.id
    from ancestors a join public.tasks t on t.id=a.parent_task_id
    where t.project_id=p_project_id and not t.id=any(a.path)
  )
  select exists(select 1 from public.project_members m where m.project_id=p_project_id and m.user_id=auth.uid()
    and exists(select 1 from ancestors a where case when m.role='vendor'
      then a.assigned_company_id=m.vendor_company_id else a.assignee_id=auth.uid() end));
$$;
create or replace function public.vendor_custom_task_visible(p_task_id uuid,p_project_id uuid)
returns boolean language sql stable security definer set search_path=public set row_security=off as $$
  with recursive ancestors as (
    select id,parent_task_id,array[id] path from public.tasks where id=p_task_id and project_id=p_project_id
    union all
    select t.id,t.parent_task_id,a.path||t.id from ancestors a join public.tasks t on t.id=a.parent_task_id
    where t.project_id=p_project_id and not t.id=any(a.path)
  )
  select exists(select 1 from public.project_vendor_companies c where c.id=public.current_vendor_company(p_project_id)
    and c.project_id=p_project_id and exists(select 1 from ancestors where id=any(c.view_task_ids)));
$$;
-- Do not retain the old per-person phase/share routes for vendor visibility.
drop policy tasks_select on public.tasks;
drop policy vendor_custom_read on public.tasks;
create policy tasks_select on public.tasks for select to authenticated using (
  case when public.is_project_member(project_id,auth.uid(),array['vendor']) then
    public.in_assigned_task_scope(id,project_id) or public.vendor_custom_task_visible(id,project_id)
  else public.is_project_member(project_id,auth.uid(),array['owner','editor','viewer'])
    or public.is_task_shared(id,phase_id,project_id,auth.uid())
    or (assignee_id=auth.uid() and public.is_project_member(project_id,auth.uid()))
    or public.in_assigned_task_scope(parent_task_id,project_id)
  end
);
-- Existing personal assignments remain readable by admins, but cannot form a
-- back door to a company-assigned row's write permissions.
drop policy tasks_update on public.tasks;
create policy tasks_update on public.tasks for update to authenticated using (
  public.is_project_member(project_id,auth.uid(),array['owner','editor'])
  or (assignee_id is null and assigned_company_id is null and public.in_assigned_task_scope(parent_task_id,project_id))
) with check (
  public.is_project_member(project_id,auth.uid(),array['owner','editor'])
  or (assignee_id is null and assigned_company_id is null and public.in_assigned_task_scope(parent_task_id,project_id))
);
drop policy tasks_delete on public.tasks;
create policy tasks_delete on public.tasks for delete to authenticated using (
  public.is_project_member(project_id,auth.uid(),array['owner','editor'])
  or (assignee_id is null and assigned_company_id is null and public.in_assigned_task_scope(parent_task_id,project_id))
);

create function public.guard_task_company_assignment() returns trigger
language plpgsql security definer set search_path=public set row_security=off as $$
declare project uuid;
begin
  project := case when tg_op='DELETE' then old.project_id else new.project_id end;
  if auth.uid() is null then
    if tg_op='DELETE' then return old; else return new; end if;
  end if;
  if pg_trigger_depth()=1 then
    perform pg_advisory_xact_lock(hashtextextended(project::text,24));
  end if;
  if tg_op<>'DELETE' and new.assignee_id is not null and
    ((tg_op='INSERT') or new.assignee_id is distinct from old.assignee_id) and exists(
      select 1 from public.project_members where project_id=project and user_id=new.assignee_id and role='vendor') then
    raise exception 'ベンダーの担当は会社を選択してください。' using errcode='22023';
  end if;
  if not public.is_project_member(project,auth.uid(),array['owner','editor']) then
    if pg_trigger_depth()=1 then
      if tg_op='INSERT' then
        if not public.in_assigned_task_scope(new.parent_task_id,project) then
          raise exception '担当範囲外です。' using errcode='42501';
        end if;
      elsif old.assignee_id is not null or old.assigned_company_id is not null
        or not public.in_assigned_task_scope(old.parent_task_id,project) then
        raise exception '担当範囲外です。' using errcode='42501';
      end if;
    end if;
    if tg_op='DELETE' then
      if exists(with recursive subtree as (
        select id,assigned_company_id from public.tasks where id=old.id
        union select t.id,t.assigned_company_id from public.tasks t join subtree s on t.parent_task_id=s.id
      ) select 1 from subtree where assigned_company_id is not null) then
        raise exception '会社の担当がある工程は管理者のみ削除できます。' using errcode='42501';
      end if;
    elsif (tg_op='INSERT' and new.assigned_company_id is not null)
      or (tg_op='UPDATE' and new.assigned_company_id is distinct from old.assigned_company_id) then
      raise exception '会社の担当は管理者のみ変更できます。' using errcode='42501';
    end if;
  end if;
  if tg_op='DELETE' then return old; else return new; end if;
end;
$$;
create trigger guard_task_company_assignment before insert or update or delete on public.tasks
for each row execute function public.guard_task_company_assignment();

create or replace function public.vendor_edit_request_open(p_project_id uuid)
returns boolean language sql stable security definer set search_path=public set row_security=off as $$
  select not public.is_project_member(p_project_id,auth.uid(),array['vendor']) or exists(
    select 1 from public.vendor_update_recipients where project_id=p_project_id
      and company_id=public.current_vendor_company(p_project_id) and status='pending');
$$;
create or replace function public.guard_vendor_update_request() returns trigger
language plpgsql security definer set search_path=public set row_security=off as $$
declare project uuid; company uuid;
begin
  project := case when tg_op='DELETE' then old.project_id else new.project_id end;
  if pg_trigger_depth()=1 and public.is_project_member(project,auth.uid(),array['vendor']) then
    perform pg_advisory_xact_lock(hashtextextended(project::text,24));
    select vendor_company_id into company from public.project_members
      where project_id=project and user_id=auth.uid() and role='vendor';
    if not exists(select 1 from public.vendor_update_recipients
      where project_id=project and company_id=company and status='pending') then
      raise exception '会社の編集は終了しています。更新依頼をお待ちください。' using errcode='42501';
    end if;
    -- Recheck scope after the lock: membership and scope may have changed while waiting.
    if tg_op='INSERT' then
      if not public.in_assigned_task_scope(new.parent_task_id,project) then
        raise exception '担当範囲外です。' using errcode='42501';
      end if;
    elsif not public.in_assigned_task_scope(old.parent_task_id,project) then
      raise exception '担当範囲外です。' using errcode='42501';
    end if;
  end if;
  if tg_op='DELETE' then return old; else return new; end if;
end;
$$;
create or replace function public.vendor_task_access(p_project_id uuid)
returns table(id uuid,edit boolean,"create" boolean,scope boolean) language sql stable security invoker set search_path=public as $$
  select t.id,
    public.vendor_edit_request_open(t.project_id) and t.assignee_id is null and t.assigned_company_id is null
      and public.in_assigned_task_scope(t.parent_task_id,t.project_id),
    public.vendor_edit_request_open(t.project_id) and public.in_assigned_task_scope(t.id,t.project_id),
    public.in_assigned_task_scope(t.id,t.project_id)
  from public.tasks t where t.project_id=p_project_id;
$$;

drop policy vendor_requests_read on public.vendor_update_requests;
drop policy vendor_recipients_read on public.vendor_update_recipients;
create policy vendor_requests_read on public.vendor_update_requests for select to authenticated using (
  public.is_project_member(project_id,auth.uid(),array['owner','editor'])
  or exists(select 1 from public.vendor_update_recipients r where r.request_id=vendor_update_requests.id
    and (r.company_id=public.current_vendor_company(project_id)
      or (r.vendor_id=auth.uid() and public.is_project_member(project_id,auth.uid(),array['vendor']))))
);
create policy vendor_recipients_read on public.vendor_update_recipients for select to authenticated using (
  public.is_project_member(project_id,auth.uid(),array['owner','editor'])
  or company_id=public.current_vendor_company(project_id)
  or (vendor_id=auth.uid() and public.is_project_member(project_id,auth.uid(),array['vendor']))
);

drop function public.create_vendor_update_request(uuid,text,uuid[],text,date);
create function public.create_vendor_update_request(p_project_id uuid,p_name text,p_company_ids uuid[],p_message text default null,p_due_date date default null)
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
      or not exists(select 1 from public.project_members where project_id=p_project_id and vendor_company_id=c and role='vendor')) then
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
revoke all on function public.create_vendor_update_request(uuid,text,uuid[],text,date) from public,anon;
grant execute on function public.create_vendor_update_request(uuid,text,uuid[],text,date) to authenticated;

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
      case when p_action='complete' then 'の編集を終了しました。' else 'への依頼を取り消しました。' end,
      jsonb_build_object('project_id',project,'vendor_update_request_id',recipient.request_id)
    from public.project_members where project_id=project and
      (role in ('owner','editor') or (role='vendor' and vendor_company_id=recipient.company_id));
end;
$$;

-- Trigger functions are not callable application endpoints.
revoke all on function public.guard_project_vendor_company(),public.guard_vendor_company_membership(),
  public.guard_profile_company_name(),public.guard_task_company_assignment() from public,anon,authenticated;
commit;
