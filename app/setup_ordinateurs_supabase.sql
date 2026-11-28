-- Cosinus sur téléphone et web : il travaille à travers un ordinateur du compte (l'app de bureau Six).
-- 1. Chaque app de bureau connectée se signale (nom, environnements, vu à…).
-- 2. Le téléphone choisit un ordinateur et lui demande d'afficher un grand code QR ; il le scanne : appairé.
-- 3. Ensuite, le téléphone envoie ses tâches à cet ordinateur (demandes « tache »).
-- Tout est limité au propriétaire du compte (RLS) ; diffusion en direct par Supabase Realtime. Relançable sans risque.
begin;

create table if not exists public.six_ordinateurs (
  proprietaire uuid not null default auth.uid() references auth.users on delete cascade,
  appareil text not null check (char_length(appareil) between 8 and 64),
  nom text not null default '' check (char_length(nom) <= 120),
  environnements jsonb not null default '[]'
    check (jsonb_typeof(environnements) = 'array' and octet_length(environnements::text) <= 20000),
  vu timestamptz not null default now(),
  primary key (proprietaire, appareil)
);
alter table public.six_ordinateurs enable row level security;
revoke all on public.six_ordinateurs from public, anon, authenticated;
grant select, delete on public.six_ordinateurs to authenticated;
grant insert (appareil, nom, environnements, vu), update (appareil, nom, environnements, vu)
  on public.six_ordinateurs to authenticated;
drop policy if exists ordinateurs_proprietaire on public.six_ordinateurs;
create policy ordinateurs_proprietaire on public.six_ordinateurs to authenticated
  using (proprietaire = auth.uid()) with check (proprietaire = auth.uid());

-- Demandes du téléphone à un ordinateur : « qr » (afficher le code d'appairage) ou « tache » (lancer une tâche).
create table if not exists public.six_ordinateur_demandes (
  id uuid primary key default gen_random_uuid(),
  proprietaire uuid not null default auth.uid() references auth.users on delete cascade,
  appareil text not null check (char_length(appareil) between 8 and 64),
  genre text not null check (genre in ('qr', 'tache')),
  donnees jsonb not null default '{}' check (octet_length(donnees::text) <= 40000),
  code text,
  etat text not null default 'attente' check (etat in ('attente', 'pris', 'fini', 'refuse')),
  cree timestamptz not null default now(),
  expire timestamptz not null default now() + interval '3 minutes'
);
create index if not exists six_ordinateur_demandes_cible
  on public.six_ordinateur_demandes (proprietaire, appareil, cree);
alter table public.six_ordinateur_demandes enable row level security;
revoke all on public.six_ordinateur_demandes from public, anon, authenticated;
grant select, delete on public.six_ordinateur_demandes to authenticated;
grant insert (appareil, genre, donnees) on public.six_ordinateur_demandes to authenticated;
grant update (etat) on public.six_ordinateur_demandes to authenticated;
drop policy if exists ordinateur_demandes_proprietaire on public.six_ordinateur_demandes;
create policy ordinateur_demandes_proprietaire on public.six_ordinateur_demandes to authenticated
  using (proprietaire = auth.uid()) with check (proprietaire = auth.uid());

-- Code d'appairage : six chiffres tirés par la base, valables 3 minutes, une seule fois. Téléphone et ordinateur
-- sont sur le même compte : le code prouve surtout qu'on est bien devant l'ordinateur choisi.
create or replace function public.six_ordinateur_code() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.genre = 'qr' then
    new.code := lpad((floor(random() * 1000000))::int::text, 6, '0');
  end if;
  return new;
end $$;
drop trigger if exists six_ordinateur_code on public.six_ordinateur_demandes;
create trigger six_ordinateur_code before insert on public.six_ordinateur_demandes
  for each row execute function public.six_ordinateur_code();

-- L'ordinateur lit le code de SA demande pour l'afficher.
create or replace function public.six_ordinateur_lire_code(p_id uuid, p_appareil text) returns text
language sql stable security definer set search_path = '' as $$
  select d.code from public.six_ordinateur_demandes d
  where d.id = p_id and d.appareil = p_appareil and d.proprietaire = auth.uid()
    and d.genre = 'qr' and d.etat = 'attente' and d.expire > now()
$$;
revoke all on function public.six_ordinateur_lire_code(uuid, text) from public;
grant execute on function public.six_ordinateur_lire_code(uuid, text) to authenticated;

-- Le téléphone présente le code scanné : renvoie l'ordinateur appairé, ou rien.
create or replace function public.six_ordinateur_appairer(p_id uuid, p_code text) returns text
language sql volatile security definer set search_path = '' as $$
  update public.six_ordinateur_demandes d set etat = 'fini'
  where d.id = p_id and d.proprietaire = auth.uid() and d.genre = 'qr' and d.etat = 'attente'
    and d.expire > now() and d.code = p_code
  returning d.appareil
$$;
revoke all on function public.six_ordinateur_appairer(uuid, text) from public;
grant execute on function public.six_ordinateur_appairer(uuid, text) to authenticated;

-- Ménage : demandes de plus d'un jour.
create or replace function public.six_ordinateur_menage() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.six_ordinateur_demandes where cree < now() - interval '1 day';
  return null;
end $$;
revoke all on function public.six_ordinateur_menage() from public;
drop trigger if exists six_ordinateur_menage on public.six_ordinateur_demandes;
create trigger six_ordinateur_menage after insert on public.six_ordinateur_demandes
  for each statement execute function public.six_ordinateur_menage();

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
                 and schemaname = 'public' and tablename = 'six_ordinateurs') then
    alter publication supabase_realtime add table public.six_ordinateurs;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
                 and schemaname = 'public' and tablename = 'six_ordinateur_demandes') then
    alter publication supabase_realtime add table public.six_ordinateur_demandes;
  end if;
end $$;

commit;
