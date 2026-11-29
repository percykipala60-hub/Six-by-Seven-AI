-- Remote : l'espace de travail de l'ordinateur visible depuis le téléphone (29/11).
-- 1) Le PC publie la liste des fichiers de l'environnement de la discussion.
alter table public.six_direct_discussions add column if not exists espace jsonb
  check (espace is null or (jsonb_typeof(espace) = 'object' and octet_length(espace::text) <= 600000));
grant insert (espace), update (espace) on public.six_direct_discussions to authenticated;

-- 2) Le téléphone demande un fichier ; le PC le dépose dans le stockage privé (six-remote) et répond.
create table if not exists public.six_espace_demandes (
  id uuid primary key default gen_random_uuid(),
  proprietaire uuid not null default auth.uid() references auth.users on delete cascade,
  discussion text not null check (length(discussion) between 1 and 100),
  chemin text not null check (length(chemin) between 1 and 1000),
  etat text not null default 'attente' check (etat in ('attente', 'pret', 'echec')),
  stockage text check (length(stockage) <= 600),
  cree timestamptz not null default now()
);
alter table public.six_espace_demandes enable row level security;
revoke all on public.six_espace_demandes from public, anon, authenticated;
grant select, delete on public.six_espace_demandes to authenticated;
grant insert (discussion, chemin), update (etat, stockage) on public.six_espace_demandes to authenticated;
drop policy if exists espace_demandes_proprietaire on public.six_espace_demandes;
create policy espace_demandes_proprietaire on public.six_espace_demandes to authenticated
  using (proprietaire = auth.uid()) with check (proprietaire = auth.uid());
create index if not exists six_espace_demandes_attente on public.six_espace_demandes (proprietaire, discussion, cree)
  where etat = 'attente';
