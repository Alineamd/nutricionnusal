-- =====================================================================
-- SOLO PARA PRUEBAS LOCALES (Postgres sin Supabase).
-- Imita lo mínimo de Supabase que usan las migraciones: roles, auth.users,
-- auth.uid(), storage.buckets/objects y los permisos por defecto.
-- No se ejecuta nunca en el proyecto real.
-- =====================================================================
create role anon nologin;
create role authenticated nologin;

create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb default '{}'::jsonb
);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(coalesce(current_setting('request.jwt.claim.sub', true),
                         current_setting('request.jwt.claims', true)::jsonb ->> 'sub'), '')::uuid
$$;

create schema storage;
create table storage.buckets (
  id text primary key, name text not null, public boolean default false,
  file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text not null, owner uuid default auth.uid(),
  unique (bucket_id, name)
);
alter table storage.objects enable row level security;

grant usage on schema public, auth, storage to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant select, insert, update, delete on storage.objects to authenticated;
grant select on storage.buckets to authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;

-- Una cuenta que ya existía antes de instalar ALINEA Studio (proyecto compartido)
insert into auth.users (id, email, raw_user_meta_data)
  values ('99999999-9999-4999-8999-999999999999', 'Antigua@Agencia.test', '{"full_name":"Cuenta previa"}');
