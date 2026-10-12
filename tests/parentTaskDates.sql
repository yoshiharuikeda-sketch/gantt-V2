begin;
do $$
declare p uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); d uuid:=gen_random_uuid(); owner uuid;
begin
 select owner_id into owner from public.projects limit 1;
 insert into public.projects(id,name,owner_id) values(p,'Date aggregation rollback test',owner);
 insert into public.tasks(id,project_id,name,start_date,end_date) values(a,p,'Parent','2000-01-01','2099-01-01');
 insert into public.tasks(id,project_id,name,parent_task_id) values(b,p,'Undated child',a);
 if exists(select 1 from public.tasks where id=a and (start_date is not null or end_date is not null)) then raise exception 'FAIL clear manual dates'; end if;
 update public.tasks set start_date='2026-01-02',end_date='2026-01-08' where id=b;
 if not exists(select 1 from public.tasks where id=a and start_date='2026-01-02' and end_date='2026-01-08') then raise exception 'FAIL child edit rollup'; end if;
 insert into public.tasks(id,project_id,name,parent_task_id,start_date,end_date) values(c,p,'Grandchild',b,'2026-02-01','2026-02-05');
 if not exists(select 1 from public.tasks where id=a and start_date='2026-02-01' and end_date='2026-02-05') then raise exception 'FAIL recursive rollup'; end if;
 insert into public.tasks(id,project_id,name,start_date,end_date) values(d,p,'Sibling','2026-01-01','2026-03-01');
 update public.tasks set parent_task_id=a where id=d;
 if not exists(select 1 from public.tasks where id=a and start_date='2026-01-01' and end_date='2026-03-01') then raise exception 'FAIL indent range'; end if;
 update public.tasks set start_date='1900-01-01',end_date='2100-01-01' where id=a;
 if not exists(select 1 from public.tasks where id=a and start_date='2026-01-01' and end_date='2026-03-01') then raise exception 'FAIL manual parent override'; end if;
 update public.tasks set parent_task_id=null where id=d;
 if not exists(select 1 from public.tasks where id=a and start_date='2026-02-01' and end_date='2026-02-05') then raise exception 'FAIL outdent rollup'; end if;
 delete from public.tasks where id=c;
 if exists(select 1 from public.tasks where id in(a,b) and (start_date is not null or end_date is not null)) then raise exception 'FAIL last child deletion'; end if;
end $$;
rollback;
select 'PASS: insert, dates, nested rollup, indent, outdent, manual override, last-child removal; rolled back' as result;
