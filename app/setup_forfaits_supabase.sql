-- ============================================================
-- SIX — FORFAIT DE CHAQUE ABONNÉ (Plus, Ultra, Ultra+)
-- À exécuter dans Supabase : SQL Editor -> New Query -> Run
-- (Après setup_premium_supabase.sql et setup_credits_supabase.sql. Ne supprime aucune donnée, peut être relancé.)
--
-- Avant : le forfait se déduisait du dernier paiement (Plus par défaut). Maintenant il est écrit à côté du premium :
-- les abonnés se distinguent par forfait (table premium, colonne forfait ; vue abonnes_par_forfait).
-- ============================================================

-- 1. Le forfait en cours, à côté de la date de fin du premium.
alter table public.premium
  add column if not exists forfait text;

alter table public.premium drop constraint if exists premium_forfait_valide;
alter table public.premium
  add constraint premium_forfait_valide
  check (forfait is null or forfait in ('plus', 'ultra', 'ultraplus'));

create index if not exists premium_forfait_idx on public.premium (forfait);

-- 2. Abonnés actifs par forfait (lecture par le serveur et dans le tableau de bord Supabase seulement).
create or replace view public.abonnes_par_forfait
with (security_invoker = true) as
select coalesce(forfait, 'plus') as forfait, count(*) as abonnes
  from public.premium
 where jusqu_a > now()
 group by 1;

revoke all on public.abonnes_par_forfait from public, anon, authenticated;
grant select on public.abonnes_par_forfait to service_role;

-- 3. Activation d'un paiement : comme avant, et le forfait de l'offre est enregistré (ultraplus-…, ultra-…, sinon plus).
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
  v_forfait text;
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

  v_forfait := case
    when v_offre like 'ultraplus%' then 'ultraplus'
    when v_offre like 'ultra%' then 'ultra'
    else 'plus'
  end;

  insert into public.premium as p (user_id, jusqu_a, forfait, maj)
  values (v_user, now() + make_interval(days => v_jours), v_forfait, now())
  on conflict (user_id) do update
    set jusqu_a = greatest(p.jusqu_a, now()) + make_interval(days => v_jours),
        forfait = excluded.forfait,
        maj = now()
  returning jusqu_a into v_fin;

  return v_fin;
end;
$$;

revoke all on function public.activer_paiement(text) from public, anon, authenticated;
grant execute on function public.activer_paiement(text) to service_role;
