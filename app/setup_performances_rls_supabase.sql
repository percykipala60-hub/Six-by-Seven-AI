-- ============================================================
-- SIX — PERFORMANCES DES POLICIES RLS (audit du 10 décembre 2026)
-- À exécuter dans Supabase : SQL Editor -> New Query -> Run. Ne supprime aucune donnée, peut être relancé.
-- À relancer après les autres setup_*.sql (ils recréent les policies avec auth.uid() nu).
--
-- auth.uid() / auth.jwt() écrits nus dans une policy sont recalculés pour chaque ligne lue.
-- Entourés de (select …), Postgres les calcule une seule fois par requête. Le résultat est le même,
-- seule la vitesse change sur les grandes tables.
-- ALTER POLICY garde le nom, les rôles et la commande : la table n'est jamais sans policy.
-- Postgres réécrit les policies sous la forme « (auth.uid() = x) » ou « x = auth.uid() » ; celles déjà
-- corrigées s'écrivent « ( SELECT auth.uid() AS uid) » et ne correspondent pas au motif.
-- ============================================================

do $$
declare
  p record;
  motif constant text := '(\(|= )auth\.(uid|jwt|role)\(\)';
  q text;
  c text;
begin
  for p in
    select tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (coalesce(qual, '') ~ motif or coalesce(with_check, '') ~ motif)
  loop
    q := regexp_replace(p.qual, motif, '\1(select auth.\2())', 'g');
    c := regexp_replace(p.with_check, motif, '\1(select auth.\2())', 'g');
    if q is distinct from p.qual then
      execute format('alter policy %I on public.%I using (%s)', p.policyname, p.tablename, q);
    end if;
    if c is distinct from p.with_check then
      execute format('alter policy %I on public.%I with check (%s)', p.policyname, p.tablename, c);
    end if;
  end loop;
end $$;

-- Clés étrangères sans index (signalées par Supabase).
create index if not exists avis_user_id_idx on public.avis(user_id);
create index if not exists six_connexions_qr_user_id_idx on public.six_connexions_qr(user_id);
