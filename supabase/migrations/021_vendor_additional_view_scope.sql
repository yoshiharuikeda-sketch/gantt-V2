begin;
-- Manual scope only adds read access. Existing assignment and sharing policies
-- remain authoritative for default access and all write permissions.
drop policy vendor_view_select_limit on public.tasks;
drop policy vendor_view_update_limit on public.tasks;
drop policy vendor_view_delete_limit on public.tasks;
drop policy vendor_view_insert_limit on public.tasks;
commit;
