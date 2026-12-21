begin;

create schema vendor_draft_private;
revoke all on schema vendor_draft_private from public, anon, authenticated, service_role;

create table vendor_draft_private.guest_drafts (
  link_id uuid not null references public.vendor_guest_links(id) on delete cascade,
  company_id uuid not null,
  version integer not null default 1,
  operations jsonb not null default '[]' check (jsonb_typeof(operations)='array'),
  primary key(link_id,company_id)
);
revoke all on vendor_draft_private.guest_drafts from public, anon, authenticated, service_role;

create table public.vendor_review_comments (
  id uuid primary key,
  project_id uuid not null references public.projects(id) on delete cascade,
  review_id uuid references public.task_reviews(id) on delete cascade,
  task_id uuid not null,
  company_id uuid not null,
  author_contact_id uuid not null,
  author_name text not null,
  company_name text not null,
  recipient_id uuid,
  comment text not null check (char_length(btrim(comment)) between 1 and 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.vendor_review_comments(project_id,task_id,review_id,created_at);
alter table public.vendor_review_comments enable row level security;
revoke all on public.vendor_review_comments from anon,authenticated;
grant select on public.vendor_review_comments to authenticated;
grant all on public.vendor_review_comments to service_role;
create policy vendor_review_comments_read on public.vendor_review_comments for select to authenticated
  using(public.is_project_member(project_id,(select auth.uid()),array['owner','editor','viewer']));

-- Reuse the installed guest operation implementation, including its scope, session,
-- version and subtree checks. Only the private preview invocation may omit the
-- pending-request condition; preview transactions always roll back.
do $migration$
declare source text;
  signature text := 'FUNCTION public.vendor_guest_action(p_session_hash text, p_action text, p_data jsonb DEFAULT ''{}''::jsonb)';
  window_check text := 'exists(select 1 from public.vendor_update_recipients where project_id=p.id and company_id=l.company_id and status=''pending'')';
begin
  select pg_get_functiondef('public.vendor_guest_action(text,text,jsonb)'::regprocedure) into source;
  if position(signature in source)=0 or position(window_check in source)=0
    or position('insert into public.tasks(project_id,parent_task_id,phase_id,name,display_order)' in source)=0
    or position('values(p.id,parent.id,parent.phase_id,btrim(p_data->>''name'')' in source)=0
    or position('p_data - array[''parent_task_id'',''name'']' in source)=0 then
    raise exception 'Unexpected guest operation definition';
  end if;
  source:=replace(source,signature,'FUNCTION vendor_draft_private.guest_action(p_session_hash text, p_action text, p_data jsonb, p_preview boolean)');
  source:=replace(source,window_check,'(p_preview or '||window_check||')');
  source:=replace(source,'p_data - array[''parent_task_id'',''name'']','p_data - array[''id'',''parent_task_id'',''name'']');
  source:=replace(source,'insert into public.tasks(project_id,parent_task_id,phase_id,name,display_order)','insert into public.tasks(id,project_id,parent_task_id,phase_id,name,display_order)');
  source:=replace(source,'values(p.id,parent.id,parent.phase_id,btrim(p_data->>''name'')','values(coalesce((p_data->>''id'')::uuid,gen_random_uuid()),p.id,parent.id,parent.phase_id,btrim(p_data->>''name'')');
  execute source;
end;
$migration$;
revoke all on function vendor_draft_private.guest_action(text,text,jsonb,boolean) from public,anon,authenticated,service_role;

-- Keep the previous service-only entry point for already deployed clients.
create or replace function public.vendor_guest_action(p_session_hash text,p_action text,p_data jsonb default '{}')
returns jsonb language sql security definer set search_path=public as $$
  -- 更新リクエスト中のみ編集できます。
  select vendor_draft_private.guest_action(p_session_hash,p_action,p_data,false);
$$;
revoke all on function public.vendor_guest_action(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.vendor_guest_action(text,text,jsonb) to service_role;

create function vendor_draft_private.apply_comment(l public.vendor_guest_links,c public.member_directory,p_data jsonb,p_preview boolean)
returns void language plpgsql set search_path=public as $$
declare task uuid := (p_data->>'task_id')::uuid;
  review uuid := (p_data->>'review_id')::uuid;
  comment_id uuid := (p_data->>'id')::uuid;
  recipient uuid; body text := btrim(coalesce(p_data->>'comment',''));
  company text; previous public.vendor_review_comments;
begin
  if p_data-array['id','review_id','task_id','comment'] <> '{}' or comment_id is null or char_length(body) not between 1 and 10000 then
    raise exception 'コメントの入力内容を確認してください。' using errcode='22023';
  end if;
  if public.guest_task_scope(task,l.project_id,l.company_id) is null or
    (review is not null and not exists(select 1 from public.task_reviews where id=review and project_id=l.project_id)) then
    raise exception '担当範囲外のレビューです。' using errcode='42501';
  end if;
  select id into recipient from public.vendor_update_recipients
    where project_id=l.project_id and company_id=l.company_id and status='pending';
  if not p_preview and recipient is null then
    raise exception '更新リクエスト中のみ変更を確定できます。' using errcode='42501';
  end if;
  select name into company from public.project_vendor_companies where id=l.company_id and project_id=l.project_id;
  select * into previous from public.vendor_review_comments where id=comment_id for update;
  if found then
    if previous.project_id<>l.project_id or previous.company_id<>l.company_id or previous.author_contact_id<>c.id
      or previous.task_id<>task or previous.review_id is distinct from review then
      raise exception '自分のコメントだけ修正できます。' using errcode='42501';
    end if;
    update public.vendor_review_comments set comment=body,updated_at=now(),recipient_id=recipient where id=comment_id;
  else
    insert into public.vendor_review_comments(id,project_id,review_id,task_id,company_id,author_contact_id,author_name,company_name,recipient_id,comment)
      values(comment_id,l.project_id,review,task,l.company_id,c.id,c.name,company,recipient,body);
  end if;
end;
$$;

create function vendor_draft_private.review_data(l public.vendor_guest_links,c public.member_directory)
returns jsonb language sql stable set search_path=public as $$
  select jsonb_build_object(
    'reviews',coalesce((
      select jsonb_agg(jsonb_build_object('id',r.id,'review_date',r.review_date,'closed',r.closed,
        'entries',coalesce((select jsonb_object_agg(e.key,jsonb_build_object('name',e.value->'name',
          'status',e.value->'status','progress',e.value->'progress','memo',e.value->'memo','action',e.value->'action'))
          from jsonb_each(r.entries) e join public.tasks t on t.id::text=e.key and t.project_id=l.project_id
          where public.guest_task_scope(t.id,l.project_id,l.company_id) is not null),'{}'))
        order by r.review_date desc)
      from public.task_reviews r where r.project_id=l.project_id
    ),'[]'),
    'comments',coalesce((
      select jsonb_agg(jsonb_build_object('id',v.id,'review_id',v.review_id,'task_id',v.task_id,
        'author_name',v.author_name,'company_name',v.company_name,'comment',v.comment,
        'created_at',v.created_at,'updated_at',v.updated_at,'own',v.author_contact_id=c.id)
        order by v.created_at)
      from public.vendor_review_comments v
      where v.project_id=l.project_id and v.company_id=l.company_id
        and public.guest_task_scope(v.task_id,l.project_id,l.company_id) is not null
    ),'[]')
  );
$$;

create function public.vendor_guest_draft_action(p_session_hash text,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path=public set row_security=off as $$
declare l public.vendor_guest_links; c public.member_directory;
  draft vendor_draft_private.guest_drafts;
  live jsonb; result jsonb; operations jsonb; operation jsonb; kind text; payload jsonb;
  link_hash text := p_data->>'link_hash'; next_version integer; draft_error text;
begin
  -- This also acquires the project lock and validates the current share and session.
  live:=vendor_draft_private.guest_action(p_session_hash,'read',jsonb_build_object('link_hash',link_hash),true);
  select gl.* into strict l from public.vendor_guest_links gl join public.vendor_guest_sessions s on s.link_id=gl.id where s.token_hash=p_session_hash;
  select * into strict c from public.member_directory where id=l.contact_id;
  select * into draft from vendor_draft_private.guest_drafts where link_id=l.id and company_id=l.company_id for update;
  next_version:=coalesce(draft.version,0);
  operations:=coalesce(draft.operations,'[]');
  if p_action not in ('read','stage','confirm','discard','complete') then raise exception '操作が不正です。' using errcode='22023'; end if;
  if p_action<>'read' and (p_data->>'version')::integer is distinct from next_version then
    raise exception '別の画面で下書きが変更されました。再取得してください。' using errcode='40001';
  end if;
  if p_action='complete' then
    if jsonb_array_length(operations)>0 then raise exception '下書きを確定または破棄してください。' using errcode='22023'; end if;
    return vendor_draft_private.guest_action(p_session_hash,'complete',jsonb_build_object('link_hash',link_hash,'id',p_data->>'id'),false);
  elsif p_action='discard' then
    operations:='[]';
  elsif p_action='stage' then
    kind:=p_data->>'kind'; payload:=p_data->'payload';
    if kind is null or kind not in ('create','update','move','delete','restore','review_comment') or jsonb_typeof(payload) is distinct from 'object' then
      raise exception '下書きの操作が不正です。' using errcode='22023';
    end if;
    if kind in ('create','review_comment') and not (payload ? 'id') then
      payload:=payload||jsonb_build_object('id',gen_random_uuid());
    end if;
    operations:=operations||jsonb_build_array(jsonb_build_object('kind',kind,'payload',payload));
    if jsonb_array_length(operations)>500 or octet_length(operations::text)>1000000 then
      raise exception '下書きの件数または容量が上限に達しました。' using errcode='22023';
    end if;
  end if;

  if p_action='confirm' then
    if not exists(select 1 from public.vendor_update_recipients where project_id=l.project_id and company_id=l.company_id and status='pending') then
      raise exception '更新リクエスト中のみ変更を確定できます。' using errcode='42501';
    end if;
    for operation in select value from jsonb_array_elements(operations) loop
      if operation->>'kind'='review_comment' then
        perform vendor_draft_private.apply_comment(l,c,operation->'payload',false);
      else
        perform vendor_draft_private.guest_action(p_session_hash,operation->>'kind',operation->'payload'||jsonb_build_object('link_hash',link_hash),false);
      end if;
    end loop;
    operations:='[]';
    result:=vendor_draft_private.guest_action(p_session_hash,'read',jsonb_build_object('link_hash',link_hash),true)||vendor_draft_private.review_data(l,c);
  elsif jsonb_array_length(operations)>0 then
    begin
      for operation in select value from jsonb_array_elements(operations) loop
        if operation->>'kind'='review_comment' then
          perform vendor_draft_private.apply_comment(l,c,operation->'payload',true);
        else
          perform vendor_draft_private.guest_action(p_session_hash,operation->>'kind',operation->'payload'||jsonb_build_object('link_hash',link_hash),true);
        end if;
      end loop;
      result:=vendor_draft_private.guest_action(p_session_hash,'read',jsonb_build_object('link_hash',link_hash),true)||vendor_draft_private.review_data(l,c);
      -- Retain the projected JSON, while undoing every simulated row and history write.
      raise exception 'draft preview rollback' using errcode='PZ001';
    exception
      when sqlstate 'PZ001' then null;
      when others then
        if p_action='stage' then raise; end if;
        draft_error:='下書きと現在の工程表が競合しています。下書きを破棄するか、社内担当者に確認してください。';
        result:=live||vendor_draft_private.review_data(l,c);
    end;
    result:=jsonb_set(result,'{history}',live->'history');
  else
    result:=live||vendor_draft_private.review_data(l,c);
  end if;
  if p_action in ('stage','discard','confirm') then
    next_version:=next_version+1;
    insert into vendor_draft_private.guest_drafts(link_id,company_id,version,operations)
      values(l.id,l.company_id,next_version,operations)
      on conflict(link_id,company_id) do update set version=excluded.version,operations=excluded.operations;
  end if;
  return result||jsonb_build_object('draft_version',next_version,'draft_count',jsonb_array_length(operations),'draft_error',draft_error,
    'draft_comment_ids',coalesce((select jsonb_agg(value->'payload'->'id') from jsonb_array_elements(operations) where value->>'kind'='review_comment'),'[]'));
end;
$$;
revoke all on function public.vendor_guest_draft_action(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.vendor_guest_draft_action(text,text,jsonb) to service_role;

notify pgrst, 'reload schema';
commit;
