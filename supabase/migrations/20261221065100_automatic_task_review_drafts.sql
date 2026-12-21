begin;

grant update (review_date) on public.task_reviews to authenticated;

create function public.ensure_task_review_draft(p_project_id uuid, p_entries jsonb)
returns public.task_reviews
language plpgsql security invoker set search_path=public as $$
declare draft public.task_reviews;
  draft_date date;
begin
  if not public.is_project_member(p_project_id,auth.uid(),array['owner','editor']) then
    raise exception '会議を編集する権限がありません。' using errcode='42501';
  end if;
  if jsonb_typeof(p_entries) is distinct from 'object' then
    raise exception '記録が不正です。' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_project_id::text,24));

  select * into draft from public.task_reviews
    where project_id=p_project_id and not closed order by review_date desc limit 1;
  if found then return draft; end if;

  select greatest((now() at time zone 'Asia/Tokyo')::date,coalesce(max(review_date)+1,(now() at time zone 'Asia/Tokyo')::date))
    into draft_date from public.task_reviews where project_id=p_project_id;
  insert into public.task_reviews(project_id,review_date,entries)
    values(p_project_id,draft_date,p_entries)
    on conflict(project_id,review_date) do nothing returning * into draft;
  if not found then
    select * into draft from public.task_reviews where project_id=p_project_id and not closed order by review_date desc limit 1;
    if not found then raise exception '他のユーザーが更新しました。再読込してください。' using errcode='40001'; end if;
  end if;
  return draft;
end;
$$;

create function public.finalize_task_review_and_prepare(
  p_project_id uuid, p_review_id uuid, p_version integer, p_review_date date,
  p_entries jsonb, p_next_entries jsonb
)
returns jsonb
language plpgsql security invoker set search_path=public as $$
declare finalized public.task_reviews; next_draft public.task_reviews;
begin
  if not public.is_project_member(p_project_id,auth.uid(),array['owner','editor']) then
    raise exception '会議を編集する権限がありません。' using errcode='42501';
  end if;
  if p_review_date is null or p_version is null or jsonb_typeof(p_entries) is distinct from 'object' or jsonb_typeof(p_next_entries) is distinct from 'object' then
    raise exception '会議記録が不正です。' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_project_id::text,24));
  update public.task_reviews set entries=p_entries,review_date=p_review_date,
    closed=true,version=version+1
    where project_id=p_project_id and id=p_review_id and version=p_version and not closed
    returning * into finalized;
  if not found then raise exception '他のユーザーが更新しました。再読込してください。' using errcode='40001'; end if;
  next_draft:=public.ensure_task_review_draft(p_project_id,p_next_entries);
  return jsonb_build_object('data',to_jsonb(finalized),'nextDraft',to_jsonb(next_draft));
end;
$$;

revoke all on function public.ensure_task_review_draft(uuid,jsonb),public.finalize_task_review_and_prepare(uuid,uuid,integer,date,jsonb,jsonb) from public,anon;
grant execute on function public.ensure_task_review_draft(uuid,jsonb),public.finalize_task_review_and_prepare(uuid,uuid,integer,date,jsonb,jsonb) to authenticated;

notify pgrst,'reload schema';
commit;
