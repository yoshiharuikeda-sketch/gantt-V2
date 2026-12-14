begin;
create or replace function public.vendor_edit_request_open(p_project_id uuid)
returns boolean language sql stable security definer set search_path=public set row_security=off as $$
  select not public.is_project_member(p_project_id,auth.uid(),array['vendor']) or exists(
    select 1 from public.vendor_update_recipients where project_id=p_project_id
      and company_id=public.current_vendor_company(p_project_id) and status='pending');
$$;
create or replace function public.guard_vendor_update_request() returns trigger
language plpgsql security definer set search_path=public set row_security=off as $$
declare project uuid;
begin
  project:=case when tg_op='DELETE' then old.project_id else new.project_id end;
  if pg_trigger_depth()=1 and public.is_project_member(project,auth.uid(),array['vendor']) then
    perform pg_advisory_xact_lock(hashtextextended(project::text,24));
    if not exists(select 1 from public.vendor_update_recipients
      where project_id=project and company_id=public.current_vendor_company(project) and status='pending') then
      raise exception '更新リクエスト中のみ編集できます。' using errcode='42501';
    end if;
    if (tg_op='INSERT' and not public.in_assigned_task_scope(new.parent_task_id,project))
      or (tg_op<>'INSERT' and not public.in_assigned_task_scope(old.parent_task_id,project)) then
      raise exception '担当範囲外です。' using errcode='42501'; end if;
  end if;
  if tg_op='DELETE' then return old; else return new; end if;
end $$;
-- Extend the installed RPC without replacing its session, scope and version checks.
do $$
declare source text;
begin
  select pg_get_functiondef('public.vendor_guest_action(text,text,jsonb)'::regprocedure) into source;
  if position('''editable'',v.assigned_company_id' in source)=0 or position('perform 1 from public.tasks where project_id=p.id' in source)=0 then raise exception 'Unexpected guest RPC'; end if;
  source:=replace(source,'''editable'',v.assigned_company_id', '''editable'',exists(select 1 from public.vendor_update_recipients where project_id=p.id and company_id=l.company_id and status=''pending'') and v.assigned_company_id');
  source:=replace(source,'''can_create'',public.guest_task_scope', '''can_create'',exists(select 1 from public.vendor_update_recipients where project_id=p.id and company_id=l.company_id and status=''pending'') and public.guest_task_scope');
  source:=replace(source,'operation=''delete'' and link_id=l.id and restored_at is null as can_restore', 'operation=''delete'' and link_id=l.id and restored_at is null and exists(select 1 from public.vendor_update_recipients where project_id=p.id and company_id=l.company_id and status=''pending'') as can_restore');
  source:=replace(source,'  perform 1 from public.tasks where project_id=p.id', '  if not exists(select 1 from public.vendor_update_recipients where project_id=p.id and company_id=l.company_id and status=''pending'') then raise exception ''更新リクエスト中のみ編集できます。'' using errcode=''42501''; end if;
  perform 1 from public.tasks where project_id=p.id');
  execute source;
  select pg_get_functiondef('public.apply_vendor_task_hierarchy(uuid,jsonb,jsonb)'::regprocedure) into source;
  if position('company:=public.current_vendor_company(p_project_id);' in source)=0 then raise exception 'Unexpected hierarchy RPC'; end if;
  source:=replace(source,'company:=public.current_vendor_company(p_project_id);','company:=public.current_vendor_company(p_project_id);
  if not exists(select 1 from public.vendor_update_recipients where project_id=p_project_id and company_id=company and status=''pending'') then raise exception ''更新リクエスト中のみ編集できます。'' using errcode=''42501''; end if;');
  execute source;
end $$;
notify pgrst, 'reload schema';
commit;
