-- Partage des discussions : gratuit pour tous les comptes, et en direct (03/12).
-- À exécuter une fois dans Supabase (SQL Editor), après setup_cloud_supabase.sql.
-- - tout compte connecté peut créer un lien de partage (plus besoin de Premium) ;
-- - la personne qui a partagé peut mettre son lien à jour : il suit la discussion à chaque réponse ;
-- - chaque mise à jour repousse l'expiration de 30 jours et note l'heure (maj_le), lue par la page du lien.

alter table public.partages add column if not exists maj_le timestamptz not null default now();

drop policy if exists "Premium : créer un partage" on public.partages;
drop policy if exists "Chaque compte crée ses partages" on public.partages;
drop policy if exists "Chaque compte met à jour ses partages" on public.partages;

create policy "Chaque compte crée ses partages"
  on public.partages for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Chaque compte met à jour ses partages"
  on public.partages for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Seuls le titre et le contenu changent ; l'heure et l'expiration sont fixées ici, pas par l'app.
revoke update on table public.partages from authenticated;
grant update (titre, contenu) on table public.partages to authenticated;

create or replace function public.partage_maj()
returns trigger
language plpgsql
as $$
begin
  new.maj_le := now();
  new.expire_le := now() + interval '30 days';
  return new;
end;
$$;

drop trigger if exists partage_maj on public.partages;
create trigger partage_maj before update on public.partages
  for each row execute function public.partage_maj();

-- La lecture par lien renvoie aussi l'heure de la dernière mise à jour.
drop function if exists public.lire_partage(uuid);
create function public.lire_partage(p_id uuid)
returns table (titre text, type text, contenu jsonb, cree_le timestamptz, expire_le timestamptz, maj_le timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select p.titre, p.type, p.contenu, p.cree_le, p.expire_le, p.maj_le
  from public.partages p
  where p.id = p_id and p.expire_le > now();
$$;

revoke all on function public.lire_partage(uuid) from public;
grant execute on function public.lire_partage(uuid) to anon, authenticated;

notify pgrst, 'reload schema';
