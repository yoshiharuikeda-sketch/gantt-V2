begin;

alter table public.projects
  add column title text check (title is null or char_length(title) <= 120);

comment on column public.projects.title is '工程表のタイトル。未設定の場合はプロジェクト名を表示する。';

commit;
