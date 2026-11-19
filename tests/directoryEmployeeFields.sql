begin;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
set local role authenticated;
select public.import_member_directory('[{"name":"社員","email":"employee-fields@example.invalid","company_name":"","kind":"internal","name_kana":"シャイン","employee_number":"00123","employee_category":"正社員","primary_department":"技術部"}]','update');
do $$ declare row public.member_directory;
begin
  select * into row from public.member_directory where email='employee-fields@example.invalid';
  if row.name_kana<>'シャイン' or row.employee_number<>'00123' or row.employee_category<>'正社員' or row.primary_department<>'技術部' then raise exception 'Employee fields lost'; end if;
  perform public.import_member_directory('[{"name":"改名","email":"employee-fields@example.invalid","company_name":"","kind":"internal"}]','update');
  select * into row from public.member_directory where email='employee-fields@example.invalid';
  if row.name<>'改名' or row.employee_number<>'00123' or row.name_kana<>'シャイン' or row.primary_department<>'技術部' then raise exception 'Omitted fields overwritten'; end if;
  perform public.import_member_directory('[{"name":"変更不可","email":"employee-fields@example.invalid","company_name":"","kind":"internal","employee_number":"999"}]','skip');
  if (select employee_number from public.member_directory where id=row.id)<>'00123' then raise exception 'Skip overwrote employee number'; end if;
  perform public.save_member_directory(jsonb_build_object('id',row.id,'employee_number','','primary_department','設計部'));
  select * into row from public.member_directory where id=row.id;
  if row.employee_number<>'' or row.primary_department<>'設計部' or row.employee_category<>'正社員' then raise exception 'Field edit failed'; end if;
  begin
    perform public.import_member_directory(jsonb_build_array(jsonb_build_object('name','Too long','email','too-long@example.invalid','kind','internal','name_kana',repeat('あ',201))),'update');
    raise exception 'Length not validated';
  exception when check_violation then null; end;
  begin
    perform public.import_member_directory('[{"name":"Rollback","email":"rollback-fields@example.invalid","kind":"internal"},{"name":"","email":"invalid-fields@example.invalid","kind":"internal"}]','update');
    raise exception 'Invalid batch accepted';
  exception when check_violation then null; end;
  if exists(select 1 from public.member_directory where email='rollback-fields@example.invalid') then raise exception 'Partial import persisted'; end if;
end $$;
reset role;
rollback;
