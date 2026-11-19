begin;

create table public.vendor_update_requests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 100),
  message text check (length(message) <= 4000),
  due_date date,
  requester_id uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique(id, project_id)
);
create table public.vendor_update_recipients (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null,
  project_id uuid not null,
  vendor_id uuid not null references public.profiles(id),
  status text not null default 'pending' check (status in ('pending','completed','cancelled')),
  responded_at timestamptz,
  foreign key(request_id, project_id) references public.vendor_update_requests(id, project_id) on delete cascade,
  unique(request_id, vendor_id),
  check ((status = 'pending') = (responded_at is null))
);
-- One open request makes completion unambiguously revoke a vendor's edit grant.
create unique index vendor_one_open_request on public.vendor_update_recipients(project_id, vendor_id) where status='pending';
alter table public.vendor_update_requests enable row level security;
alter table public.vendor_update_recipients enable row level security;
create policy vendor_requests_read on public.vendor_update_requests for select to authenticated using (
  public.is_project_member(project_id, auth.uid(), array['owner','editor'])
  or exists(select 1 from public.vendor_update_recipients r where r.request_id=vendor_update_requests.id and r.vendor_id=auth.uid()
    and public.is_project_member(project_id, auth.uid(), array['vendor']))
);
create policy vendor_recipients_read on public.vendor_update_recipients for select to authenticated using (
  public.is_project_member(project_id, auth.uid(), array['owner','editor'])
  or (vendor_id=auth.uid() and public.is_project_member(project_id, auth.uid(), array['vendor']))
);
-- Writes are available only through the validated, transactional RPCs below.
revoke all on public.vendor_update_requests, public.vendor_update_recipients from anon, authenticated;
grant select on public.vendor_update_requests, public.vendor_update_recipients to authenticated;

create function public.vendor_edit_request_open(p_project_id uuid)
returns boolean language sql stable security definer set search_path=public set row_security=off as $$
  select not public.is_project_member(p_project_id, auth.uid(), array['vendor'])
    or exists(select 1 from public.vendor_update_recipients
      where project_id=p_project_id and vendor_id=auth.uid() and status='pending');
$$;
revoke all on function public.vendor_edit_request_open(uuid) from public, anon;
grant execute on function public.vendor_edit_request_open(uuid) to authenticated;

create policy vendor_request_insert_gate on public.tasks as restrictive for insert to authenticated
  with check (public.vendor_edit_request_open(project_id));
create policy vendor_request_update_gate on public.tasks as restrictive for update to authenticated
  using (public.vendor_edit_request_open(project_id)) with check (public.vendor_edit_request_open(project_id));
create policy vendor_request_delete_gate on public.tasks as restrictive for delete to authenticated
  using (public.vendor_edit_request_open(project_id));

create function public.create_vendor_update_request(p_project_id uuid, p_name text, p_vendor_ids uuid[], p_message text default null, p_due_date date default null)
returns uuid language plpgsql security definer set search_path=public set row_security=off as $$
declare request_id uuid; vendor uuid;
begin
  if auth.uid() is null or not public.is_project_member(p_project_id,auth.uid(),array['owner','editor']) then
    raise exception '更新を依頼する権限がありません。' using errcode='42501';
  end if;
  if p_name is null or length(btrim(p_name)) not between 1 and 100 or length(p_message)>4000
    or coalesce(cardinality(p_vendor_ids),0)=0 or cardinality(p_vendor_ids)>100
    or exists(select 1 from unnest(p_vendor_ids) v where v is null or not exists(
      select 1 from public.project_members where project_id=p_project_id and user_id=v and role='vendor')) then
    raise exception 'リクエスト名と、このプロジェクトのベンダーを指定してください。' using errcode='22023';
  end if;
  for vendor in select distinct v from unnest(p_vendor_ids) v order by v loop
    perform pg_advisory_xact_lock(hashtextextended(p_project_id::text||vendor::text,0));
  end loop;
  if exists(select 1 from public.vendor_update_recipients where project_id=p_project_id and vendor_id=any(p_vendor_ids) and status='pending') then
    raise exception '選択したベンダーには進行中のリクエストがあります。' using errcode='23505';
  end if;
  insert into public.vendor_update_requests(project_id,name,message,due_date,requester_id)
    values(p_project_id,btrim(p_name),nullif(btrim(p_message),''),p_due_date,auth.uid()) returning id into request_id;
  insert into public.vendor_update_recipients(request_id,project_id,vendor_id)
    select request_id,p_project_id,v from (select distinct unnest(p_vendor_ids) v) selected;
  insert into public.notifications(user_id,type,title,body,data)
    select v,'vendor_update_requested','更新依頼: '||btrim(p_name),p_message,
      jsonb_build_object('project_id',p_project_id,'vendor_update_request_id',request_id)
    from (select distinct unnest(p_vendor_ids) v) selected;
  return request_id;
end;
$$;
revoke all on function public.create_vendor_update_request(uuid,text,uuid[],text,date) from public, anon;
grant execute on function public.create_vendor_update_request(uuid,text,uuid[],text,date) to authenticated;

create function public.finish_vendor_update_request(p_recipient_id uuid, p_action text)
returns void language plpgsql security definer set search_path=public set row_security=off as $$
declare recipient public.vendor_update_recipients; request public.vendor_update_requests;
begin
  select * into recipient from public.vendor_update_recipients where id=p_recipient_id;
  if not found then raise exception '更新リクエストが見つかりません。' using errcode='22023'; end if;
  if auth.uid() is null or p_action is null or p_action not in ('complete','cancel') then
    raise exception '操作が不正です。' using errcode='22023';
  end if;
  if p_action='complete' then
    if recipient.vendor_id<>auth.uid() or not public.is_project_member(recipient.project_id,auth.uid(),array['vendor']) then
      raise exception '自分宛の更新リクエストだけ完了できます。' using errcode='42501';
    end if;
  elsif not public.is_project_member(recipient.project_id,auth.uid(),array['owner','editor']) then
    raise exception '依頼を取り消す権限がありません。' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(recipient.project_id::text||recipient.vendor_id::text,0));
  update public.vendor_update_recipients set status=case when p_action='complete' then 'completed' else 'cancelled' end,
    responded_at=now() where id=p_recipient_id and status='pending';
  if not found then raise exception 'このリクエストは既に終了しています。' using errcode='23505'; end if;
  select * into request from public.vendor_update_requests where id=recipient.request_id;
  if p_action='complete' then
    insert into public.notifications(user_id,type,title,body,data)
      select user_id,'vendor_update_completed','編集完了: '||request.name,
        coalesce((select display_name from public.profiles where id=recipient.vendor_id),'ベンダー')||'が編集を完了しました。',
        jsonb_build_object('project_id',recipient.project_id,'vendor_update_request_id',recipient.request_id)
      from public.project_members where project_id=recipient.project_id and role in ('owner','editor');
  else
    insert into public.notifications(user_id,type,title,data) values(recipient.vendor_id,'vendor_update_cancelled',
      '更新依頼の取消: '||request.name,jsonb_build_object('project_id',recipient.project_id,'vendor_update_request_id',recipient.request_id));
  end if;
end;
$$;
revoke all on function public.finish_vendor_update_request(uuid,text) from public, anon;
grant execute on function public.finish_vendor_update_request(uuid,text) to authenticated;

-- Serialize vendor writes with completion, including direct database clients.
-- Nested parent summary updates are generated by trusted triggers and must finish.
create function public.guard_vendor_update_request() returns trigger
language plpgsql security definer set search_path=public set row_security=off as $$
declare project uuid;
begin
  project := case when tg_op='DELETE' then old.project_id else new.project_id end;
  if pg_trigger_depth()=1 and public.is_project_member(project,auth.uid(),array['vendor']) then
    perform pg_advisory_xact_lock(hashtextextended(project::text||auth.uid()::text,0));
    if not exists(select 1 from public.vendor_update_recipients where project_id=project and vendor_id=auth.uid() and status='pending') then
      raise exception '編集はロックされています。更新依頼をお待ちください。' using errcode='42501';
    end if;
  end if;
  if tg_op='DELETE' then return old; else return new; end if;
end;
$$;
revoke all on function public.guard_vendor_update_request() from public, anon, authenticated;
create trigger guard_vendor_update_request before insert or update or delete on public.tasks
  for each row execute function public.guard_vendor_update_request();

drop function public.vendor_task_access(uuid);
create function public.vendor_task_access(p_project_id uuid)
returns table(id uuid, edit boolean, "create" boolean, scope boolean) language sql stable security invoker
set search_path=public as $$
  select t.id,
    public.vendor_edit_request_open(t.project_id) and t.assignee_id is null and public.in_assigned_task_scope(t.parent_task_id,t.project_id),
    public.vendor_edit_request_open(t.project_id) and public.in_assigned_task_scope(t.id,t.project_id),
    public.in_assigned_task_scope(t.id,t.project_id)
  from public.tasks t where t.project_id=p_project_id;
$$;
revoke all on function public.vendor_task_access(uuid) from public, anon;
grant execute on function public.vendor_task_access(uuid) to authenticated;
commit;
