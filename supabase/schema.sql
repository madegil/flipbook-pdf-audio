-- Ejecuta este script en el SQL Editor de tu proyecto Supabase
-- 1. Tabla de libros publicados y borradores
create table if not exists public.flipbooks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  status text not null default 'published' check (status in ('published', 'draft')),
  page_count integer not null default 0,
  total_words integer not null default 0,
  cover_thumb text,
  pages_json jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Tabla de registro de actividad (lecturas, páginas, audio, gestión)
create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  event_type text not null,
  role text not null default 'user',
  book_id text,
  book_title text,
  page_number integer,
  details text,
  created_at timestamptz not null default now()
);

-- 3. Habilitar Row Level Security (acceso abierto para pruebas rápidas; restringir con Auth en producción)
alter table public.flipbooks enable row level security;
alter table public.activity_logs enable row level security;

drop policy if exists "Allow public read flipbooks" on public.flipbooks;
create policy "Allow public read flipbooks" on public.flipbooks for select using (true);

drop policy if exists "Allow public write flipbooks" on public.flipbooks;
create policy "Allow public write flipbooks" on public.flipbooks for all using (true) with check (true);

drop policy if exists "Allow public read logs" on public.activity_logs;
create policy "Allow public read logs" on public.activity_logs for select using (true);

drop policy if exists "Allow public insert logs" on public.activity_logs;
create policy "Allow public insert logs" on public.activity_logs for insert with check (true);

drop policy if exists "Allow public delete logs" on public.activity_logs;
create policy "Allow public delete logs" on public.activity_logs for delete using (true);
