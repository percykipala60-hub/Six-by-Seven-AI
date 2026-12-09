-- ============================================================
-- SIX — AVIS SUR SIX (page /avis, menu de l'icône de l'app de bureau « Envoyer un avis »)
-- À exécuter dans Supabase : SQL Editor -> New Query -> Run. Ne supprime aucune donnée, peut être relancé.
-- Une ligne par avis : note de 1 à 5 étoiles, message facultatif, d'où il vient (bureau, web, iPhone, Android).
-- Écrit seulement par le serveur de Six (clé service_role) ; personne ne le lit depuis l'app. À relire dans
-- Supabase : Table Editor -> avis (du plus récent au plus ancien).
-- ============================================================

create table if not exists public.avis (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  note smallint not null check (note between 1 and 5),
  message text not null default '' check (char_length(message) <= 2000),
  plateforme text not null default 'web' check (plateforme in ('bureau', 'web', 'ios', 'android')),
  version text not null default '' check (char_length(version) <= 40),
  cree timestamptz not null default now()
);

create index if not exists avis_cree_idx on public.avis (cree desc);

alter table public.avis enable row level security;
revoke all on table public.avis from anon, authenticated;
grant all on table public.avis to service_role;
