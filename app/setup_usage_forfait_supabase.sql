-- ============================================================
-- SIX — COMPTEURS DU FORFAIT (limite des 5 heures, limite de la semaine)
-- À exécuter dans Supabase : SQL Editor -> New Query -> Run. Ne supprime aucune donnée, peut être relancé.
-- Sans eux, le serveur gardait les compteurs en mémoire : ils repartaient à zéro à chaque mise en ligne.
-- Une ligne par compteur (compte, ou adresse pour un compte gratuit) : la clé est hachée, ni l'identifiant du compte
-- ni l'adresse ne sont stockés en clair. Montants en millièmes de dollar de coût réel (lib/usage-forfait.ts).
-- Écrit et lu seulement par le serveur de Six (clé service_role) ; aucun accès depuis l'app.
-- ============================================================

create table if not exists public.usage_forfait (
  cle text primary key check (char_length(cle) = 64),
  session_debut bigint,                                  -- ms : premier message de la session de 5 h
  session_somme double precision not null default 0,
  semaine_index bigint not null default 0,               -- numéro de la semaine du compte (jour fixe par compte)
  semaine_somme double precision not null default 0,
  maj timestamptz not null default now()
);

alter table public.usage_forfait enable row level security;
revoke all on table public.usage_forfait from anon, authenticated;
grant all on table public.usage_forfait to service_role;

-- Ajout atomique d'une dépense : session remise à zéro après 5 h, semaine remise à zéro quand elle change.
create or replace function public.usage_forfait_ajouter(
  p_cle text,
  p_maintenant bigint,
  p_cout double precision,
  p_session_ms bigint,
  p_semaine bigint
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_cout is null or p_cout <= 0 then
    return;
  end if;
  insert into public.usage_forfait as u
    (cle, session_debut, session_somme, semaine_index, semaine_somme, maj)
  values (p_cle, p_maintenant, p_cout, p_semaine, p_cout, now())
  on conflict (cle) do update set
    session_debut = case
      when u.session_debut is null or p_maintenant - u.session_debut >= p_session_ms then p_maintenant
      else u.session_debut end,
    session_somme = case
      when u.session_debut is null or p_maintenant - u.session_debut >= p_session_ms then p_cout
      else u.session_somme + p_cout end,
    semaine_somme = case
      when u.semaine_index = p_semaine then u.semaine_somme + p_cout
      else p_cout end,
    semaine_index = p_semaine,
    maj = now();
end;
$$;

revoke all on function public.usage_forfait_ajouter(text, bigint, double precision, bigint, bigint)
  from public, anon, authenticated;
grant execute on function public.usage_forfait_ajouter(text, bigint, double precision, bigint, bigint)
  to service_role;
