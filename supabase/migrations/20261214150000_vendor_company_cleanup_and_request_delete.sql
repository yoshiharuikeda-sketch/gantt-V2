begin;

alter table public.vendor_update_recipients add column if not exists company_name text;
alter table public.vendor_update_recipients drop constraint if exists recipient_one_target;
alter table public.vendor_update_recipients add constraint recipient_one_target check (
  (vendor_id is not null and company_id is null and company_name is null)
  or (
    vendor_id is null
    and (company_id is not null or nullif(btrim(company_name), '') is not null)
    and (company_name is null or length(company_name) <= 200)
  )
);

create or replace function public.has_vendor_company_participants(p_project_id uuid, p_company_id uuid)
returns boolean language sql stable security definer set search_path = public set row_security = off as $$
  select exists(
    select 1 from public.project_members
    where project_id = p_project_id and vendor_company_id = p_company_id
  ) or exists(
    select 1 from public.vendor_guest_links l
    join public.member_directory d on d.id = l.contact_id
    join public.projects p on p.id = l.project_id
    where l.project_id = p_project_id and l.company_id = p_company_id
      and l.revoked_at is null and l.expires_at > now()
      and d.active and d.kind = 'external'
      and d.owner_id = p.owner_id and p.status = 'active'
  );
$$;
revoke all on function public.has_vendor_company_participants(uuid, uuid) from public, anon, authenticated;

create or replace function public.delete_project_vendor_company(p_project_id uuid, p_company_id uuid)
returns boolean language plpgsql security definer set search_path = public set row_security = off as $$
declare
  v_company_name text;
begin
  if auth.uid() is null or not public.is_project_member(p_project_id, auth.uid(), array['owner']) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_project_id::text, 24));
  select name into v_company_name
  from public.project_vendor_companies
  where id = p_company_id and project_id = p_project_id;
  if not found then
    return false;
  end if;
  if public.has_vendor_company_participants(p_project_id, p_company_id) then
    raise exception '所属メンバーまたは有効な共有リンクがある会社は削除できません。' using errcode = '23503';
  end if;
  update public.tasks
  set assigned_company_id = null
  where project_id = p_project_id and assigned_company_id = p_company_id;
  update public.vendor_update_recipients
  set company_name = coalesce(company_name, v_company_name),
      company_id = null,
      status = case when status = 'pending' then 'cancelled' else status end,
      responded_at = case when status = 'pending' then coalesce(responded_at, now()) else responded_at end
  where project_id = p_project_id and company_id = p_company_id;
  delete from public.vendor_guest_links
  where project_id = p_project_id and company_id = p_company_id;
  delete from public.project_vendor_companies
  where id = p_company_id and project_id = p_project_id;
  return found;
end;
$$;
revoke all on function public.delete_project_vendor_company(uuid, uuid) from public, anon;
grant execute on function public.delete_project_vendor_company(uuid, uuid) to authenticated;

create or replace function public.cleanup_unused_vendor_company(p_project_id uuid, p_company_id uuid)
returns boolean language plpgsql security definer set search_path = public set row_security = off as $$
begin
  if auth.uid() is null or not public.is_project_member(p_project_id, auth.uid(), array['owner']) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_project_id::text, 24));
  if public.has_vendor_company_participants(p_project_id, p_company_id) then
    return false;
  end if;
  return public.delete_project_vendor_company(p_project_id, p_company_id);
end;
$$;
revoke all on function public.cleanup_unused_vendor_company(uuid, uuid) from public, anon;
grant execute on function public.cleanup_unused_vendor_company(uuid, uuid) to authenticated;

create or replace function public.delete_vendor_update_requests(p_project_id uuid, p_request_ids uuid[])
returns integer language plpgsql security definer set search_path = public set row_security = off as $$
declare
  deleted_count integer;
begin
  if auth.uid() is null or not public.is_project_member(p_project_id, auth.uid(), array['owner']) then
    raise exception '更新依頼履歴の削除はオーナーのみ行えます。' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_project_id::text, 24));
  if coalesce(cardinality(p_request_ids), 0) = 0 or cardinality(p_request_ids) > 200
    or exists(select 1 from unnest(p_request_ids) r where r is null) then
    raise exception '削除する更新依頼を選択してください。' using errcode = '22023';
  end if;
  delete from public.vendor_update_requests
  where project_id = p_project_id and id = any(p_request_ids);
  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;
revoke all on function public.delete_vendor_update_requests(uuid, uuid[]) from public, anon;
grant execute on function public.delete_vendor_update_requests(uuid, uuid[]) to authenticated;

notify pgrst, 'reload schema';
commit;
