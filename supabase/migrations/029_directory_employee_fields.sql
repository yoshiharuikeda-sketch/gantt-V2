begin;

alter table public.member_directory add column name_kana text not null default '' check(length(name_kana)<=200);
alter table public.member_directory add column employee_number text not null default '' check(length(employee_number)<=200);
alter table public.member_directory add column employee_category text not null default '' check(length(employee_category)<=200);
alter table public.member_directory add column primary_department text not null default '' check(length(primary_department)<=200);

create or replace function public.save_member_directory(p_data jsonb)
returns jsonb language plpgsql security invoker set search_path=public as $$
declare saved public.member_directory;
begin
  perform pg_advisory_xact_lock(hashtextextended('shared-member-directory',27));
  if not public.is_directory_staff() then raise exception '社内メンバーのみ台帳を変更できます。' using errcode='42501'; end if;
  if p_data-array['id','name','email','company_name','kind','active','name_kana','employee_number','employee_category','primary_department']<>'{}' then raise exception '入力項目が不正です。' using errcode='22023'; end if;
  if p_data ? 'id' then
    update public.member_directory set
      name=case when p_data ? 'name' then btrim(p_data->>'name') else name end,
      email=case when p_data ? 'email' then lower(btrim(p_data->>'email')) else email end,
      company_name=case when p_data ? 'company_name' then btrim(p_data->>'company_name') else company_name end,
      name_kana=case when p_data ? 'name_kana' then btrim(p_data->>'name_kana') else name_kana end,
      employee_number=case when p_data ? 'employee_number' then btrim(p_data->>'employee_number') else employee_number end,
      employee_category=case when p_data ? 'employee_category' then btrim(p_data->>'employee_category') else employee_category end,
      primary_department=case when p_data ? 'primary_department' then btrim(p_data->>'primary_department') else primary_department end,
      kind=case when p_data ? 'kind' then p_data->>'kind' else kind end,
      active=case when p_data ? 'active' then (p_data->>'active')::boolean else active end
      where id=(p_data->>'id')::uuid returning * into saved;
    if not found then raise exception '連絡先が見つかりません。' using errcode='22023'; end if;
  else
    insert into public.member_directory(owner_id,name,email,company_name,kind,name_kana,employee_number,employee_category,primary_department)
      values(auth.uid(),btrim(p_data->>'name'),lower(btrim(p_data->>'email')),coalesce(btrim(p_data->>'company_name'),''),p_data->>'kind',coalesce(btrim(p_data->>'name_kana'),''),coalesce(btrim(p_data->>'employee_number'),''),coalesce(btrim(p_data->>'employee_category'),''),coalesce(btrim(p_data->>'primary_department'),'')) returning * into saved;
  end if;
  return to_jsonb(saved);
end;
$$;
revoke all on function public.save_member_directory(jsonb) from public,anon;
grant execute on function public.save_member_directory(jsonb) to authenticated;

create or replace function public.import_member_directory(p_rows jsonb,p_duplicates text)
returns jsonb language plpgsql security invoker set search_path=public as $$
declare item jsonb; existing_id uuid; changed integer:=0; skipped integer:=0;
begin
  perform pg_advisory_xact_lock(hashtextextended('shared-member-directory',27));
  if not public.is_directory_staff() then raise exception '社内メンバーのみ台帳を変更できます。' using errcode='42501'; end if;
  if jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows) not between 1 and 1000
    or p_duplicates not in ('skip','update') or p_duplicates is null then raise exception '取り込み内容が不正です。' using errcode='22023'; end if;
  if (select count(distinct lower(btrim(x.email))) from jsonb_to_recordset(p_rows) x(email text))<>jsonb_array_length(p_rows) then
    raise exception 'CSV内にメールアドレスの重複があります。' using errcode='22023'; end if;
  for item in select value from jsonb_array_elements(p_rows) loop
    if item ? 'id' or item ? 'active' then raise exception '取り込み項目が不正です。' using errcode='22023'; end if;
    select id into existing_id from public.member_directory where email=lower(btrim(item->>'email'));
    if existing_id is not null and p_duplicates='skip' then skipped:=skipped+1; continue; end if;
    perform public.save_member_directory(item || case when existing_id is null then '{}'::jsonb else jsonb_build_object('id',existing_id) end);
    changed:=changed+1;
  end loop;
  return jsonb_build_object('count',changed,'skipped',skipped);
end $$;
notify pgrst,'reload schema';
commit;
