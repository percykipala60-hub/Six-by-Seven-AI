create table if not exists public.six_connecteurs (
  user_id uuid not null references auth.users(id) on delete cascade,
  service text not null check (service in ('drive', 'vercel', 'netlify', 'canva', 'slack', 'notion', 'github')),
  jeton text not null,
  primary key (user_id, service)
);
alter table public.six_connecteurs enable row level security;
revoke all on public.six_connecteurs from public, anon, authenticated;
grant select, insert, update, delete on public.six_connecteurs to service_role;

-- 03/12/2026 : services reliés directement (Canva, Slack, Notion, GitHub). Pour une table déjà créée :
alter table public.six_connecteurs drop constraint if exists six_connecteurs_service_check;
alter table public.six_connecteurs add constraint six_connecteurs_service_check
  check (service in ('drive', 'vercel', 'netlify', 'canva', 'slack', 'notion', 'github'));
