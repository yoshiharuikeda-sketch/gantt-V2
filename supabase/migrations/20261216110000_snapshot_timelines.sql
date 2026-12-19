alter table public.snapshots add column timelines jsonb not null default '[]'::jsonb;

create function public.capture_snapshot_timelines() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.timelines := coalesce((
    select preferences -> 'timelines' from public.project_appearance
    where project_id = new.project_id
  ), '[]'::jsonb);
  return new;
end;
$$;

revoke execute on function public.capture_snapshot_timelines() from public, anon, authenticated;
create trigger capture_snapshot_timelines before insert on public.snapshots
for each row execute function public.capture_snapshot_timelines();
