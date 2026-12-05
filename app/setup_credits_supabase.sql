-- ============================================================
-- SIX — FORFAITS PLUS / ULTRA ET CRÉDITS D'UTILISATION
-- À exécuter dans Supabase : SQL Editor -> New Query -> Run
-- (Après setup_premium_supabase.sql. Ce script ne supprime aucune donnée et peut être relancé.)
-- ============================================================

-- 1. Paiements : accepter les abonnements Plus / Ultra et les crédits (sans durée : jours = 0).
alter table public.paiements drop constraint if exists paiements_offre_check;
alter table public.paiements add constraint paiements_offre_check check (offre in (
  '7j', '30j',
  'plus-mois', 'plus-an', 'ultra-mois', 'ultra-an', 'ultraplus-mois', 'ultraplus-an',
  'credits-5', 'credits-10', 'credits-25', 'credits-50'
));
alter table public.paiements drop constraint if exists paiements_jours_check;
alter table public.paiements add constraint paiements_jours_check check (jours >= 0);

-- 2. Solde des crédits de chaque compte, en millièmes de dollar. Lisible par son compte, écrit par le serveur seul.
create table if not exists public.credits (
  user_id uuid primary key references auth.users (id) on delete cascade,
  solde numeric not null default 0 check (solde >= 0),
  actif boolean not null default true,
  maj timestamptz not null default now()
);

alter table public.credits enable row level security;
revoke all on table public.credits from anon, authenticated;
grant select on table public.credits to authenticated;

drop policy if exists "Chaque compte lit ses crédits" on public.credits;
create policy "Chaque compte lit ses crédits"
  on public.credits
  for select
  to authenticated
  using (auth.uid() = user_id);

-- 3. Activation atomique, une seule fois par paiement : les crédits s'ajoutent au solde,
--    les autres offres prolongent le forfait comme avant.
create or replace function public.activer_paiement(p_reference text)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid;
  v_jours integer;
  v_offre text;
  v_fin timestamptz;
begin
  update public.paiements
     set statut = 'REUSSI', maj = now()
   where reference = p_reference and statut <> 'REUSSI'
   returning user_id, jours, offre into v_user, v_jours, v_offre;

  if v_user is null then
    return null;
  end if;

  if v_offre like 'credits-%' then
    -- Le montant du pack (5, 10, 25 ou 50 $), pas le prix local payé chez Apple.
    insert into public.credits as c (user_id, solde, maj)
    values (v_user, substring(v_offre from 9)::numeric * 1000, now())
    on conflict (user_id) do update
      set solde = c.solde + excluded.solde, maj = now();
    return now();
  end if;

  insert into public.premium as p (user_id, jusqu_a, maj)
  values (v_user, now() + make_interval(days => v_jours), now())
  on conflict (user_id) do update
    set jusqu_a = greatest(p.jusqu_a, now()) + make_interval(days => v_jours),
        maj = now()
  returning jusqu_a into v_fin;

  return v_fin;
end;
$$;

revoke all on function public.activer_paiement(text) from public, anon, authenticated;
grant execute on function public.activer_paiement(text) to service_role;

-- 4. Déduction d'une demande, sans jamais passer sous zéro. Renvoie le nouveau solde.
create or replace function public.depenser_credits(p_user uuid, p_montant numeric)
returns numeric
language sql
security definer
set search_path = public
as $$
  update public.credits
     set solde = greatest(0, solde - greatest(0, p_montant)), maj = now()
   where user_id = p_user
  returning solde;
$$;

revoke all on function public.depenser_credits(uuid, numeric) from public, anon, authenticated;
grant execute on function public.depenser_credits(uuid, numeric) to service_role;
