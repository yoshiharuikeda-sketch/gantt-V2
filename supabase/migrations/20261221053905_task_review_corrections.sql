begin;

alter policy task_reviews_update on public.task_reviews
  using (public.is_project_member(project_id, (select auth.uid()), array['owner','editor']));

notify pgrst, 'reload schema';

commit;
