-- Appareils égaux (29/11) : pour retirer un autre appareil, Six demande un code à 6 chiffres par e-mail et, si le
-- compte en a un, le mot de passe du compte. Cette fonction dit seulement SI le compte a un mot de passe (jamais
-- le mot de passe lui-même). Réservée au serveur de Six (clé service_role). Relançable sans risque.
begin;

create or replace function public.six_compte_a_mot_de_passe(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select coalesce((select u.encrypted_password is not null and u.encrypted_password <> ''
                   from auth.users u where u.id = p_user), false);
$$;
revoke all on function public.six_compte_a_mot_de_passe(uuid) from public, anon, authenticated;
grant execute on function public.six_compte_a_mot_de_passe(uuid) to service_role;

commit;
