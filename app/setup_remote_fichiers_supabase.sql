-- Remote : photos et fichiers entre l'ordinateur et les téléphones du même compte (29/11).
-- 1) Stockage privé « six-remote » : chaque compte ne lit et n'écrit que son dossier (<id du compte>/…).
insert into storage.buckets (id, name, public, file_size_limit)
values ('six-remote', 'six-remote', false, 52428800)
on conflict (id) do nothing;

drop policy if exists six_remote_lire on storage.objects;
create policy six_remote_lire on storage.objects for select to authenticated
  using (bucket_id = 'six-remote' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists six_remote_ajouter on storage.objects;
create policy six_remote_ajouter on storage.objects for insert to authenticated
  with check (bucket_id = 'six-remote' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists six_remote_remplacer on storage.objects;
create policy six_remote_remplacer on storage.objects for update to authenticated
  using (bucket_id = 'six-remote' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'six-remote' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists six_remote_effacer on storage.objects;
create policy six_remote_effacer on storage.objects for delete to authenticated
  using (bucket_id = 'six-remote' and (storage.foldername(name))[1] = auth.uid()::text);

-- 2) Messages du téléphone vers l'ordinateur : ils peuvent porter des photos (aperçu + images pour Six).
alter table public.six_remote_envois add column if not exists pieces jsonb
  check (pieces is null or (jsonb_typeof(pieces) = 'array' and octet_length(pieces::text) <= 6000000));
grant insert(id, lien, texte, pieces) on public.six_remote_envois to authenticated;

drop function if exists public.six_remote_prendre(uuid);
create function public.six_remote_prendre(p_lien uuid) returns table(id uuid, texte text, pieces jsonb)
language sql volatile security definer set search_path = '' as $$
  update public.six_remote_envois t set etat='traitement', pris=now() where t.id=(
    select e.id from public.six_remote_envois e join public.six_remotes r on r.lien=e.lien
    where e.lien=p_lien and r.proprietaire=auth.uid()
      and (e.etat='attente' or (e.etat='traitement' and coalesce(e.pris, e.cree) < now() - interval '3 minutes'))
    order by e.cree,e.id limit 1 for update of e skip locked
  ) returning t.id, t.texte, t.pieces
$$;
revoke all on function public.six_remote_prendre(uuid) from public;
grant execute on function public.six_remote_prendre(uuid) to authenticated;

-- 3) Bouton Arrêter du téléphone : les messages encore en attente pour cette discussion sont abandonnés.
create or replace function public.six_remote_annuler(p_discussion text) returns void
language sql volatile security definer set search_path = '' as $$
  update public.six_remote_envois e set etat = 'echec'
  from public.six_remotes r
  where r.lien = e.lien and r.discussion = p_discussion and r.proprietaire = auth.uid() and e.etat = 'attente'
$$;
revoke all on function public.six_remote_annuler(text) from public;
grant execute on function public.six_remote_annuler(text) to authenticated;
