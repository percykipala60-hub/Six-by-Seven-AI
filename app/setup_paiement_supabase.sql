-- ============================================================
-- SIX — PROFIL DE FACTURATION (page /paiement)
-- À exécuter dans Supabase : SQL Editor -> New Query -> Run. Ne supprime aucune donnée, peut être relancé.
-- Le numéro de carte n'est JAMAIS stocké ici : il reste chez le prestataire de paiement.
-- ============================================================

create table if not exists public.profils_facturation (
  user_id uuid primary key references auth.users (id) on delete cascade,
  nom text not null default '',
  ligne1 text not null default '',
  ligne2 text not null default '',
  ville text not null default '',
  region text not null default '',
  code_postal text not null default '',
  pays text not null default '' check (pays = '' or pays ~ '^[A-Z]{2}$'),
  telephone text not null default '',
  numero_fiscal text not null default '',
  maj timestamptz not null default now()
);

alter table public.profils_facturation enable row level security;
revoke all on table public.profils_facturation from anon, authenticated;
grant select on table public.profils_facturation to authenticated;

drop policy if exists "Chaque compte lit son profil de facturation" on public.profils_facturation;
create policy "Chaque compte lit son profil de facturation"
  on public.profils_facturation
  for select
  to authenticated
  using (auth.uid() = user_id);
