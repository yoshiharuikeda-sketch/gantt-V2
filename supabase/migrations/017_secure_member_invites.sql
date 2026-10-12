begin;

-- Normalize existing reservations without discarding any invitations.
update public.pending_invites set email = lower(btrim(email));

create or replace function public.invite_member(p_project_id uuid, p_email text, p_role text)
returns jsonb language plpgsql security definer
set search_path = public set row_security = off as $$
declare
  v_user_id uuid;
  v_member_id uuid;
  v_email text := lower(btrim(p_email));
  v_owner boolean;
begin
  if auth.uid() is null then
    raise exception 'Unauthorized' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('owner', 'editor', 'viewer', 'limited_viewer', 'vendor') then
    return jsonb_build_object('error', 'Invalid role');
  end if;
  v_owner := public.is_project_member(p_project_id, auth.uid(), array['owner']);
  -- A non-owner may only accept their own existing reservation, with its exact role.
  if not coalesce(v_owner, false) and not coalesce((
    v_email = lower(auth.email()) and exists (
      select 1 from public.pending_invites i
      where i.project_id = p_project_id and i.email = v_email and i.role = p_role
    )
  ), false) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  select id into v_user_id from auth.users where lower(email) = v_email;
  if not coalesce(v_owner, false) and v_user_id is distinct from auth.uid() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if v_user_id is null then return jsonb_build_object('error', 'User not found'); end if;
  insert into public.project_members(project_id, user_id, role, invited_by, vendor_phase_ids)
    values(p_project_id, v_user_id, p_role, auth.uid(),
      case when p_role = 'vendor' then '{}'::uuid[] else null end)
    on conflict (project_id, user_id) do nothing returning id into v_member_id;
  if v_member_id is null then return jsonb_build_object('error', 'Already a member'); end if;
  insert into public.notifications(user_id, type, title, body, data)
    values(v_user_id, 'project_invitation', 'プロジェクトに追加されました',
      'プロジェクトに参加できるようになりました。',
      jsonb_build_object('project_id', p_project_id, 'role', p_role));
  delete from public.pending_invites where project_id = p_project_id and email = v_email;
  return jsonb_build_object('success', true, 'member_id', v_member_id);
end;
$$;
revoke all on function public.invite_member(uuid, text, text) from public, anon;
grant execute on function public.invite_member(uuid, text, text) to authenticated;
commit;
