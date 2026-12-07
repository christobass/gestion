-- =====================================================================
-- Gestion Commandes : schéma Supabase
-- À exécuter une fois dans Supabase : SQL Editor → New query → coller → Run.
-- Le script peut être relancé sans risque (il ne supprime aucune donnée).
-- =====================================================================

-- Chaque enregistrement de l'application (client, fournisseur, commande,
-- paiement, lot d'expédition, facture/proforma/reçu, paramètres, compteurs)
-- est une ligne, rangée par compte utilisateur.
create table if not exists public.records (
  user_id     uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  collection  text        not null check (collection in ('clients', 'suppliers', 'orders', 'payments', 'shipments', 'docs', 'meta')),
  id          text        not null,
  data        jsonb       not null,
  deleted     boolean     not null default false,   -- suppression propagée aux autres appareils
  updated_at  timestamptz not null default now(),
  primary key (user_id, collection, id)
);

create index if not exists records_user_updated on public.records (user_id, updated_at);

-- L'heure de mise à jour est toujours celle du serveur (pas celle de l'appareil).
create or replace function public.records_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists records_touch on public.records;
create trigger records_touch before insert or update on public.records
  for each row execute function public.records_touch();

-- Sécurité : chaque utilisateur ne voit et ne modifie que ses propres lignes.
alter table public.records enable row level security;

drop policy if exists "lecture de ses données" on public.records;
create policy "lecture de ses données" on public.records
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "ajout de ses données" on public.records;
create policy "ajout de ses données" on public.records
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "modification de ses données" on public.records;
create policy "modification de ses données" on public.records
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "suppression de ses données" on public.records;
create policy "suppression de ses données" on public.records
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Mises à jour en direct entre appareils (téléphone ↔ ordinateur).
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'records'
  ) then
    alter publication supabase_realtime add table public.records;
  end if;
end $$;
