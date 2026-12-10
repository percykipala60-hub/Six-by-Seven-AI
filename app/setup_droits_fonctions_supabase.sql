-- ============================================================
-- SIX — DROITS DES FONCTIONS (audit du 10 décembre 2026)
-- À exécuter dans Supabase : SQL Editor -> New Query -> Run. Ne supprime aucune donnée, peut être relancé.
-- À relancer après les autres setup_*.sql : ils font « revoke … from public », mais Supabase donne aussi
-- le droit d'exécution directement aux rôles anon et authenticated, qui le gardent.
--
-- Restent ouvertes sans connexion, exprès : lire_partage (liens de partage), six_qr_creer / six_qr_lire /
-- six_qr_attendre (connexion par QR depuis un appareil pas encore connecté), six_remote_lire (lien public).
-- ============================================================

begin;

-- 1) Fonctions de triggers : jamais appelées directement (le droit n'est vérifié qu'à la création du trigger).
revoke execute on function public.cosinus_creer_cloud() from public, anon, authenticated;
revoke execute on function public.cosinus_verifier_place() from public, anon, authenticated;
revoke execute on function public.six_direct_menage() from public, anon, authenticated;
revoke execute on function public.six_ordinateur_menage() from public, anon, authenticated;
revoke execute on function public.partage_maj() from public, anon, authenticated;

-- 2) Fonctions réservées aux comptes connectés (elles filtrent déjà sur auth.uid()).
revoke execute on function public.six_ordinateur_appairer(uuid, text) from public, anon;
revoke execute on function public.six_ordinateur_lire_code(uuid, text) from public, anon;
revoke execute on function public.six_remote_annuler(text) from public, anon;
revoke execute on function public.six_remote_peut_ecrire(uuid) from public, anon;
revoke execute on function public.six_remote_prendre(uuid) from public, anon;
revoke execute on function public.six_remote_prolonger(uuid) from public, anon;

-- 3) search_path fixé (la fonction n'utilise que now(), toujours trouvé dans pg_catalog).
alter function public.partage_maj() set search_path = '';

commit;
