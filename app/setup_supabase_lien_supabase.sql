-- Six applique du SQL dans un projet Supabase de la personne (environnement Cosinus relié à ce projet).
-- Le jeton d'accès Supabase est chiffré par le serveur (SIX_CHIFFREMENT_CLE) et n'est lisible que par lui.
-- Chaque script est montré à la personne et n'est exécuté qu'avec son accord. Relançable sans risque.
begin;

create table if not exists public.six_supabase_liens (
  user_id uuid primary key references auth.users (id) on delete cascade,
  jeton_chiffre text not null,
  maj timestamptz not null default now()
);
alter table public.six_supabase_liens enable row level security;
revoke all on public.six_supabase_liens from public, anon, authenticated;
grant select, insert, update, delete on public.six_supabase_liens to service_role;

-- Projet Supabase relié à un environnement cloud (référence du projet, 20 lettres).
alter table public.cosinus_environnements add column if not exists supabase_projet text;
alter table public.cosinus_environnements drop constraint if exists cosinus_env_supabase_projet;
alter table public.cosinus_environnements add constraint cosinus_env_supabase_projet
  check (supabase_projet is null or supabase_projet ~ '^[a-z]{20}$');

commit;
