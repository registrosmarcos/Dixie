-- App-Dixie: Esquema SQL para Supabase (PostgreSQL + Storage)
-- Pega este script en el "SQL Editor" de tu proyecto Supabase y pulsa Run.

create table if not exists public.dixie_settings (
  family_code text primary key,
  pet_name text not null default 'Dixie',
  currency text not null default '€',
  home_lat double precision,
  home_lng double precision,
  home_label text,
  tracking_start_date text,
  reminders_enabled boolean not null default true,
  child_warning_time text not null default '19:30',
  parent_report_time text not null default '21:00',
  child_ultimatum_time text not null default '21:45',
  ntfy_topic_prefix text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.dixie_members (
  id text primary key,
  family_code text not null,
  member_key text not null,
  name text not null,
  role text not null check (role in ('child', 'parent')),
  monthly_allowance integer not null default 0,
  daily_penalty integer not null default 0,
  pin text not null default '0000',
  color text not null default '#2563EB',
  soft_bg text not null default '#DBEAFE',
  avatar_emoji text not null default '🙂',
  exempt_weekdays integer[] not null default '{}'
);

create index if not exists idx_dixie_members_family
  on public.dixie_members (family_code);

create table if not exists public.dixie_walks (
  id text primary key,
  family_code text not null,
  member_id text not null,
  date_key text not null,
  created_at timestamptz not null default now(),
  lat double precision,
  lng double precision,
  accuracy integer,
  is_simulated_gps boolean not null default false,
  distance_meters integer,
  status text not null default 'valid' check (status in ('valid', 'rejected')),
  note text not null default '',
  photo_url text,
  manual_entry boolean not null default false
);

create index if not exists idx_dixie_walks_lookup
  on public.dixie_walks (family_code, member_id, date_key);

create table if not exists public.dixie_exemptions (
  id text primary key,
  family_code text not null,
  member_id text not null,
  date_key text not null,
  reason text not null default '',
  created_by text not null default 'parent',
  created_at timestamptz not null default now()
);

create index if not exists idx_dixie_exemptions_lookup
  on public.dixie_exemptions (family_code, member_id, date_key);

-- Permisos explícitos para la API pública (anon / authenticated)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.dixie_settings to anon, authenticated;
grant select, insert, update, delete on table public.dixie_members to anon, authenticated;
grant select, insert, update, delete on table public.dixie_walks to anon, authenticated;
grant select, insert, update, delete on table public.dixie_exemptions to anon, authenticated;

-- Habilitar RLS con políticas abiertas filtradas por código familiar (uso familiar sencillo)
alter table public.dixie_settings enable row level security;
alter table public.dixie_members enable row level security;
alter table public.dixie_walks enable row level security;
alter table public.dixie_exemptions enable row level security;

drop policy if exists "family_all_settings" on public.dixie_settings;
create policy "family_all_settings" on public.dixie_settings for all using (true) with check (true);

drop policy if exists "family_all_members" on public.dixie_members;
create policy "family_all_members" on public.dixie_members for all using (true) with check (true);

drop policy if exists "family_all_walks" on public.dixie_walks;
create policy "family_all_walks" on public.dixie_walks for all using (true) with check (true);

drop policy if exists "family_all_exemptions" on public.dixie_exemptions;
create policy "family_all_exemptions" on public.dixie_exemptions for all using (true) with check (true);

-- Bucket público para las fotografías de paseos
insert into storage.buckets (id, name, public)
values ('walk-photos', 'walk-photos', true)
on conflict (id) do nothing;

drop policy if exists "walk_photos_select" on storage.objects;
create policy "walk_photos_select" on storage.objects
  for select using (bucket_id = 'walk-photos');

drop policy if exists "walk_photos_insert" on storage.objects;
create policy "walk_photos_insert" on storage.objects
  for insert with check (bucket_id = 'walk-photos');

drop policy if exists "walk_photos_update" on storage.objects;
create policy "walk_photos_update" on storage.objects
  for update using (bucket_id = 'walk-photos');

drop policy if exists "walk_photos_delete" on storage.objects;
create policy "walk_photos_delete" on storage.objects
  for delete using (bucket_id = 'walk-photos');
