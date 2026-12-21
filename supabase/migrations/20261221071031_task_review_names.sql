begin;

alter table public.task_reviews add column name text not null default ''
  check (char_length(name) <= 200);
grant update (name) on public.task_reviews to authenticated;

create function public.finalize_task_review_and_prepare(
  p_project_id uuid, p_review_id uuid, p_version integer, p_review_date date,
  p_entries jsonb, p_next_entries jsonb, p_name text
)
returns jsonb
language plpgsql security invoker set search_path=public as $$
declare result jsonb; finalized public.task_reviews;
begin
  if p_name is null or char_length(p_name)>200 then
    raise exception '会議名が不正です。' using errcode='22023';
  end if;
  result:=public.finalize_task_review_and_prepare(p_project_id,p_review_id,p_version,p_review_date,p_entries,p_next_entries);
  update public.task_reviews set name=btrim(p_name)
    where project_id=p_project_id and id=p_review_id and closed and version=p_version+1
    returning * into finalized;
  if not found then raise exception '他のユーザーが更新しました。再読込してください。' using errcode='40001'; end if;
  return jsonb_set(result,'{data}',to_jsonb(finalized));
end;
$$;

revoke all on function public.finalize_task_review_and_prepare(uuid,uuid,integer,date,jsonb,jsonb,text) from public,anon;
grant execute on function public.finalize_task_review_and_prepare(uuid,uuid,integer,date,jsonb,jsonb,text) to authenticated;

create or replace function vendor_draft_private.review_data(l public.vendor_guest_links,c public.member_directory)
returns jsonb language sql stable set search_path=public as $$
  select jsonb_build_object(
    'reviews',coalesce((
      select jsonb_agg(jsonb_build_object('id',r.id,'name',r.name,'review_date',r.review_date,'closed',r.closed,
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

notify pgrst,'reload schema';
commit;
