-- Six Reviso : les carnets de révision d'un compte (cours joints, fiches, flashcards, quiz, apprentissage guidé).
-- Chaque compte ne lit et ne modifie que ses propres carnets. Sans cette table, les carnets restent sur l'appareil.
create table if not exists public.carnets_reviso (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 64),
  donnees jsonb not null check (jsonb_typeof(donnees) = 'object'),
  maj timestamptz not null default now(),
  primary key (user_id, id)
);

-- Un carnet garde au plus douze cours de 60 000 caractères : environ 1 Mo, avec de la marge.
alter table public.carnets_reviso drop constraint if exists carnets_reviso_taille;
alter table public.carnets_reviso
  add constraint carnets_reviso_taille check (pg_column_size(donnees) < 2000000);

alter table public.carnets_reviso enable row level security;
revoke all on table public.carnets_reviso from anon;
grant select, insert, update, delete on table public.carnets_reviso to authenticated;

drop policy if exists "Chaque compte gère ses carnets" on public.carnets_reviso;
create policy "Chaque compte gère ses carnets"
  on public.carnets_reviso
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

notify pgrst, 'reload schema';
