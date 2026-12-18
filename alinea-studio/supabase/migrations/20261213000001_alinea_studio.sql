-- =====================================================================
-- ALINEA Studio · esquema principal
-- Producción y aprobación de contenido digital para varios clientes.
--
-- Modelo de permisos
--   · profiles.is_admin  → administración de la agencia (todo, en todos los espacios)
--   · workspace_members.role, por espacio de cliente:
--       manager          agencia: todo dentro del espacio (borrar, aprobar, equipo)
--       editor           agencia: crear y editar contenido, subir archivos, comentar
--       client_approver  cliente: ver lo que está listo, comentar, aprobar o pedir cambios
--       client_viewer    cliente: ver lo que está listo y comentar
--   · El cliente solo ve el contenido en revisión, cambios, aprobado o publicado,
--     nunca las ideas ni lo que está en producción, ni los comentarios internos.
--
-- Todo se aplica con RLS: la app solo usa la clave pública (anon) y la sesión
-- del usuario. Las funciones SECURITY DEFINER fijan search_path = ''.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------
create type public.content_format as enum ('reel', 'carrusel', 'historia', 'publicacion');
create type public.content_status as enum ('idea', 'produccion', 'revision', 'cambios', 'aprobado', 'publicado');
create type public.workspace_role as enum ('manager', 'editor', 'client_approver', 'client_viewer');
create type public.asset_kind as enum ('file', 'link');

-- ---------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  full_name   text not null default '' check (length(full_name) <= 120),
  is_admin    boolean not null default false,
  created_at  timestamptz not null default now()
);
create unique index profiles_email_key on public.profiles (lower(email));

create table public.workspaces (
  id                 uuid primary key default gen_random_uuid(),
  slug               text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 60),
  name               text not null check (length(trim(name)) between 1 and 80),
  sector             text not null default '' check (length(sector) <= 120),
  color              text not null default '#3B6FE0' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  -- Días habituales de publicación (ISO: 1 = lunes … 7 = domingo)
  publishing_days    smallint[] not null default '{2,4,6}' check (publishing_days <@ '{1,2,3,4,5,6,7}'::smallint[]),
  default_platforms  text[] not null default '{instagram}',
  archived           boolean not null default false,
  created_by         uuid references public.profiles (id) on delete set null,
  created_at         timestamptz not null default now()
);

create table public.workspace_members (
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  role          public.workspace_role not null,
  created_at    timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index workspace_members_user_idx on public.workspace_members (user_id);

create table public.invitations (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  email         text not null check (email = lower(trim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role          public.workspace_role not null,
  invited_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  accepted_at   timestamptz,
  unique (workspace_id, email)
);
create index invitations_email_idx on public.invitations (email) where accepted_at is null;

create table public.content_items (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references public.workspaces (id) on delete cascade,
  title           text not null check (length(trim(title)) between 1 and 160),
  description     text not null default '' check (length(description) <= 5000),
  objective       text not null default '' check (length(objective) <= 300),
  format          public.content_format not null default 'publicacion',
  status          public.content_status not null default 'idea',
  scheduled_date  date,
  scheduled_time  time,
  platforms       text[] not null default '{instagram}'
                  check (platforms <@ '{instagram,facebook,tiktok,linkedin,youtube,gbp,pinterest,threads,x}'::text[]),
  script          text not null default '' check (length(script) <= 20000),
  copy            text not null default '' check (length(copy) <= 5000),
  hashtags        text not null default '' check (length(hashtags) <= 2000),
  assignee_id     uuid references public.profiles (id) on delete set null,
  created_by      uuid references public.profiles (id) on delete set null,
  updated_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  approved_at     timestamptz,
  approved_by     uuid references public.profiles (id) on delete set null,
  published_at    timestamptz
);
create index content_items_ws_status_idx on public.content_items (workspace_id, status);
create index content_items_ws_date_idx on public.content_items (workspace_id, scheduled_date);
create index content_items_assignee_idx on public.content_items (assignee_id);

-- Archivos (en Storage privado) y enlaces externos de cada contenido
create table public.content_assets (
  id            uuid primary key default gen_random_uuid(),
  content_id    uuid not null references public.content_items (id) on delete cascade,
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  kind          public.asset_kind not null,
  label         text not null default '' check (length(label) <= 200),
  url           text check (url is null or (url ~* '^https?://' and length(url) <= 2000)),
  storage_path  text unique,
  mime_type     text,
  size_bytes    bigint check (size_bytes is null or size_bytes >= 0),
  position      integer not null default 0,
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  check (
    (kind = 'link' and url is not null and storage_path is null)
    or (kind = 'file' and storage_path is not null and url is null)
  )
);
create index content_assets_content_idx on public.content_assets (content_id, position);

create table public.comments (
  id            uuid primary key default gen_random_uuid(),
  content_id    uuid not null references public.content_items (id) on delete cascade,
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  author_id     uuid references public.profiles (id) on delete set null,
  body          text not null check (length(trim(body)) between 1 and 5000),
  internal      boolean not null default false,
  kind          text not null default 'comment' check (kind in ('comment', 'approval', 'changes_request')),
  created_at    timestamptz not null default now()
);
create index comments_content_idx on public.comments (content_id, created_at);

-- Registro de modificaciones (solo lo escriben los disparadores)
create table public.content_events (
  id            bigint generated always as identity primary key,
  content_id    uuid references public.content_items (id) on delete cascade,
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  actor_id      uuid references public.profiles (id) on delete set null,
  action        text not null check (action in (
                  'created', 'updated', 'status_changed', 'deleted',
                  'asset_added', 'asset_removed', 'comment_added')),
  changes       jsonb not null default '{}'::jsonb,
  internal      boolean not null default false,
  created_at    timestamptz not null default now()
);
create index content_events_content_idx on public.content_events (content_id, created_at desc);
create index content_events_ws_idx on public.content_events (workspace_id, created_at desc);

-- ---------------------------------------------------------------------
-- Funciones de permisos (usadas por las políticas RLS)
-- ---------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false);
$$;

create or replace function public.my_role(ws uuid)
returns public.workspace_role language sql stable security definer set search_path = '' as $$
  select m.role from public.workspace_members m where m.workspace_id = ws and m.user_id = auth.uid();
$$;

create or replace function public.is_member(ws uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_admin() or public.my_role(ws) is not null;
$$;

create or replace function public.is_agency(ws uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_admin() or coalesce(public.my_role(ws) in ('manager', 'editor'), false);
$$;

create or replace function public.is_manager(ws uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_admin() or coalesce(public.my_role(ws) = 'manager', false);
$$;

create or replace function public.can_approve(ws uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_admin() or coalesce(public.my_role(ws) in ('manager', 'client_approver'), false);
$$;

-- Estados que el cliente puede ver
create or replace function public.client_visible(s public.content_status)
returns boolean language sql immutable set search_path = '' as $$
  select s in ('revision', 'cambios', 'aprobado', 'publicado');
$$;

create or replace function public.can_view_content(cid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.content_items c
    where c.id = cid
      and (public.is_agency(c.workspace_id)
           or (public.is_member(c.workspace_id) and public.client_visible(c.status)))
  );
$$;

-- ¿Comparte el usuario actual algún espacio con este perfil? (para ver nombres)
create or replace function public.can_see_profile(pid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select pid = auth.uid()
    or public.is_admin()
    or exists (
      select 1 from public.workspace_members m1
      join public.workspace_members m2 on m2.workspace_id = m1.workspace_id
      where m1.user_id = auth.uid() and m2.user_id = pid)
    -- El equipo de administración de la agencia es visible para cualquier miembro
    or (exists (select 1 from public.profiles p where p.id = pid and p.is_admin)
        and exists (select 1 from public.workspace_members m where m.user_id = auth.uid()));
$$;

-- Ruta de Storage: <workspace_id>/<content_id>/<archivo>
create or replace function public.media_path_ok(p_name text, p_write boolean)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  parts text[];
  ws uuid;
  cid uuid;
  uuid_re constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  parts := string_to_array(p_name, '/');
  if coalesce(array_length(parts, 1), 0) <> 3 or parts[1] !~ uuid_re or parts[2] !~ uuid_re
     or length(parts[3]) = 0 or parts[3] like '.%' then
    return false;
  end if;
  ws := parts[1]::uuid;
  cid := parts[2]::uuid;
  if not exists (select 1 from public.content_items c where c.id = cid and c.workspace_id = ws) then
    return false;
  end if;
  if p_write then
    return public.is_agency(ws);
  end if;
  return public.can_view_content(cid);
end;
$$;

-- ---------------------------------------------------------------------
-- Disparadores
-- ---------------------------------------------------------------------

-- Alta de usuario: crea el perfil y aplica las invitaciones pendientes
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Cuentas sin correo (teléfono, anónimas): no son de ALINEA Studio
  if coalesce(trim(new.email), '') = '' then
    return new;
  end if;

  insert into public.profiles (id, email, full_name)
  values (new.id, lower(new.email),
          left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)), 120))
  on conflict do nothing;

  insert into public.workspace_members (workspace_id, user_id, role)
  select i.workspace_id, new.id, i.role
  from public.invitations i
  where i.email = lower(new.email) and i.accepted_at is null
  on conflict (workspace_id, user_id) do update set role = excluded.role;

  update public.invitations set accepted_at = now()
  where email = lower(new.email) and accepted_at is null;
  return new;
exception when others then
  -- Si el proyecto de Supabase es compartido con otra app, un fallo aquí
  -- no debe impedir que nadie se registre: se avisa en el log y se sigue.
  raise warning 'ALINEA Studio · handle_new_user (%): %', new.id, sqlerrm;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Cuentas que ya existían antes de instalar ALINEA Studio
insert into public.profiles (id, email, full_name)
select u.id, lower(u.email),
       left(coalesce(nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''), split_part(u.email, '@', 1)), 120)
from auth.users u
where coalesce(trim(u.email), '') <> ''
on conflict do nothing;

-- Invitación a alguien que ya tiene cuenta: se le da acceso al momento
create or replace function public.invitation_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
begin
  new.email := lower(trim(new.email));
  new.invited_by := coalesce(auth.uid(), new.invited_by);
  new.created_at := now();
  new.accepted_at := null;
  select p.id into v_user from public.profiles p where lower(p.email) = new.email;
  if v_user is not null then
    insert into public.workspace_members (workspace_id, user_id, role)
    values (new.workspace_id, v_user, new.role)
    on conflict (workspace_id, user_id) do update set role = excluded.role;
    new.accepted_at := now();
  end if;
  return new;
end;
$$;

create trigger invitations_before_insert
  before insert on public.invitations
  for each row execute function public.invitation_before_insert();

-- Reglas de estado y campos protegidos del contenido
create or replace function public.content_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(v_uid, new.created_by);
    new.updated_by := v_uid;
    new.created_at := now();
    new.updated_at := now();
    new.approved_at := null;
    new.approved_by := null;
    new.published_at := null;
    if v_uid is not null and new.status in ('aprobado', 'publicado') and not public.is_manager(new.workspace_id) then
      raise exception 'Solo la dirección de la cuenta puede crear contenido ya aprobado o publicado'
        using errcode = '42501';
    end if;
    if new.status in ('aprobado', 'publicado') then
      new.approved_at := now();
      new.approved_by := v_uid;
    end if;
    if new.status = 'publicado' then
      new.published_at := now();
    end if;
    return new;
  end if;

  -- UPDATE
  if new.workspace_id <> old.workspace_id then
    raise exception 'El contenido no puede cambiar de espacio' using errcode = '42501';
  end if;
  new.id := old.id;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.updated_at := now();
  new.updated_by := coalesce(v_uid, old.updated_by);
  new.approved_at := old.approved_at;
  new.approved_by := old.approved_by;
  new.published_at := old.published_at;

  -- Lo aprobado que se modifica vuelve a revisión: la aprobación era sobre otra versión
  if old.status = 'aprobado' and new.status = 'aprobado' and (
       new.title is distinct from old.title
    or new.description is distinct from old.description
    or new.objective is distinct from old.objective
    or new.format is distinct from old.format
    or new.script is distinct from old.script
    or new.copy is distinct from old.copy
    or new.hashtags is distinct from old.hashtags) then
    new.status := 'revision';
    perform set_config('alinea.status_reason', 'Se modificó después de aprobarse: necesita una nueva revisión', true);
  end if;

  if new.status is distinct from old.status then
    if v_uid is not null then
      if new.status = 'aprobado' and not public.can_approve(new.workspace_id) then
        raise exception 'No tienes permiso para aprobar contenido' using errcode = '42501';
      end if;
      if new.status = 'publicado' and old.status <> 'aprobado' and not public.is_manager(new.workspace_id) then
        raise exception 'Solo el contenido aprobado puede marcarse como publicado' using errcode = '42501';
      end if;
      if not public.is_agency(new.workspace_id)
         and not (old.status = 'revision' and new.status in ('aprobado', 'cambios')) then
        raise exception 'No tienes permiso para cambiar este estado' using errcode = '42501';
      end if;
    end if;

    if new.status = 'aprobado' then
      new.approved_at := now();
      new.approved_by := v_uid;
    elsif new.status <> 'publicado' then
      new.approved_at := null;
      new.approved_by := null;
    end if;
    if new.status = 'publicado' then
      new.published_at := now();
    else
      new.published_at := null;
    end if;
  end if;
  return new;
end;
$$;

create trigger content_items_before_write
  before insert or update on public.content_items
  for each row execute function public.content_before_write();

-- Historial del contenido
create or replace function public.content_log()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_old jsonb;
  v_new jsonb;
  v_changes jsonb := '{}'::jsonb;
  v_reason text;
  f text;
begin
  if tg_op = 'INSERT' then
    insert into public.content_events (content_id, workspace_id, actor_id, action, changes)
    values (new.id, new.workspace_id, v_uid, 'created',
            jsonb_build_object('title', new.title, 'status', new.status, 'format', new.format));
    return new;
  elsif tg_op = 'DELETE' then
    -- Si se borra el espacio entero no queda dónde anotarlo
    if exists (select 1 from public.workspaces w where w.id = old.workspace_id) then
      insert into public.content_events (content_id, workspace_id, actor_id, action, changes, internal)
      values (null, old.workspace_id, v_uid, 'deleted', jsonb_build_object('title', old.title), true);
    end if;
    return old;
  end if;

  v_old := to_jsonb(old);
  v_new := to_jsonb(new);
  foreach f in array array['title', 'description', 'objective', 'format', 'scheduled_date', 'scheduled_time',
                           'platforms', 'script', 'copy', 'hashtags', 'assignee_id'] loop
    if v_old -> f is distinct from v_new -> f then
      v_changes := v_changes || jsonb_build_object(f, jsonb_build_object('from', v_old -> f, 'to', v_new -> f));
    end if;
  end loop;
  if v_changes <> '{}'::jsonb then
    insert into public.content_events (content_id, workspace_id, actor_id, action, changes)
    values (new.id, new.workspace_id, v_uid, 'updated', v_changes);
  end if;

  if new.status is distinct from old.status then
    v_reason := nullif(current_setting('alinea.status_reason', true), '');
    perform set_config('alinea.status_reason', '', true);
    insert into public.content_events (content_id, workspace_id, actor_id, action, changes)
    values (new.id, new.workspace_id, v_uid, 'status_changed',
            jsonb_strip_nulls(jsonb_build_object('from', old.status, 'to', new.status, 'reason', v_reason)));
  end if;
  return new;
end;
$$;

create trigger content_items_log
  after insert or update or delete on public.content_items
  for each row execute function public.content_log();

-- Archivos y enlaces: espacio heredado del contenido y ruta de Storage válida
create or replace function public.asset_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select c.workspace_id into new.workspace_id from public.content_items c where c.id = new.content_id;
  new.created_by := coalesce(auth.uid(), new.created_by);
  new.created_at := now();
  if new.kind = 'file' and (
       new.storage_path is null
    or new.storage_path not like new.workspace_id::text || '/' || new.content_id::text || '/%'
    or (auth.uid() is not null and not public.media_path_ok(new.storage_path, true))) then
    raise exception 'Ruta de archivo no válida' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger content_assets_before_insert
  before insert on public.content_assets
  for each row execute function public.asset_before_insert();

create or replace function public.asset_log()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  r public.content_assets;
  v_status public.content_status;
begin
  r := case when tg_op = 'DELETE' then old else new end;
  select c.status into v_status from public.content_items c
  join public.workspaces w on w.id = c.workspace_id
  where c.id = r.content_id;
  if v_status is null then
    return r; -- el contenido (o el espacio) se está borrando
  end if;
  insert into public.content_events (content_id, workspace_id, actor_id, action, changes)
  values (r.content_id, r.workspace_id, auth.uid(),
          case when tg_op = 'DELETE' then 'asset_removed' else 'asset_added' end,
          jsonb_build_object('kind', r.kind, 'label', coalesce(nullif(r.label, ''), r.url, r.storage_path)));
  if v_status = 'aprobado' then
    perform set_config('alinea.status_reason', 'Se cambiaron los materiales después de aprobarse: necesita una nueva revisión', true);
    update public.content_items set status = 'revision' where id = r.content_id;
  end if;
  return r;
end;
$$;

create trigger content_assets_log
  after insert or delete on public.content_assets
  for each row execute function public.asset_log();

-- Comentarios: autor y espacio fijados por el servidor
create or replace function public.comment_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select c.workspace_id into new.workspace_id from public.content_items c where c.id = new.content_id;
  new.author_id := coalesce(auth.uid(), new.author_id);
  new.body := trim(new.body);
  new.created_at := now();
  return new;
end;
$$;

create trigger comments_before_insert
  before insert on public.comments
  for each row execute function public.comment_before_insert();

create or replace function public.comment_log()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.content_events (content_id, workspace_id, actor_id, action, changes, internal)
  values (new.content_id, new.workspace_id, new.author_id, 'comment_added',
          jsonb_build_object('excerpt', left(new.body, 160), 'kind', new.kind, 'internal', new.internal),
          new.internal);
  return new;
end;
$$;

create trigger comments_log
  after insert on public.comments
  for each row execute function public.comment_log();

-- ---------------------------------------------------------------------
-- Funciones RPC
-- ---------------------------------------------------------------------

-- Revisión del cliente (o de la dirección de la cuenta): aprobar o pedir cambios
create or replace function public.review_content(p_content_id uuid, p_decision public.content_status, p_comment text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  c public.content_items;
  v_comment text := nullif(trim(coalesce(p_comment, '')), '');
begin
  if auth.uid() is null then
    raise exception 'Sesión no válida' using errcode = '42501';
  end if;
  select * into c from public.content_items where id = p_content_id for update;
  if not found or not public.can_view_content(p_content_id) then
    raise exception 'Contenido no encontrado' using errcode = 'P0002';
  end if;
  if p_decision not in ('aprobado', 'cambios') then
    raise exception 'Decisión no válida' using errcode = '22023';
  end if;
  if not public.can_approve(c.workspace_id) then
    raise exception 'No tienes permiso para aprobar o pedir cambios' using errcode = '42501';
  end if;
  if c.status <> 'revision' then
    raise exception 'Este contenido ya no está pendiente de revisión' using errcode = '55000';
  end if;
  if p_decision = 'cambios' and v_comment is null then
    raise exception 'Explica qué cambios necesitas' using errcode = '22023';
  end if;
  if length(coalesce(v_comment, '')) > 5000 then
    raise exception 'El comentario es demasiado largo' using errcode = '22023';
  end if;

  update public.content_items set status = p_decision where id = p_content_id;

  insert into public.comments (content_id, workspace_id, author_id, body, internal, kind)
  values (p_content_id, c.workspace_id, auth.uid(),
          coalesce(v_comment, 'Aprobado'), false,
          case when p_decision = 'aprobado' then 'approval' else 'changes_request' end);
end;
$$;

-- Administración: dar o quitar el rol de administración de la agencia
create or replace function public.set_user_admin(p_user uuid, p_value boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Solo la administración puede cambiar este permiso' using errcode = '42501';
  end if;
  if not p_value and (select count(*) from public.profiles where is_admin and id <> p_user) = 0 then
    raise exception 'Debe quedar al menos una persona con administración' using errcode = '55000';
  end if;
  update public.profiles set is_admin = p_value where id = p_user;
end;
$$;

-- Arranque: convertir en administración a la primera cuenta.
-- Ejecutar SOLO desde el SQL Editor de Supabase:  select public.promote_admin('tu@correo.es');
create or replace function public.promote_admin(p_email text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  update public.profiles set is_admin = true where lower(email) = lower(trim(p_email));
  get diagnostics n = row_count;
  if n = 0 then
    return 'No hay ninguna cuenta con ese correo: entra primero en la app con él.';
  end if;
  return 'Listo: ' || lower(trim(p_email)) || ' ya tiene administración.';
end;
$$;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.profiles          enable row level security;
alter table public.workspaces        enable row level security;
alter table public.workspace_members enable row level security;
alter table public.invitations       enable row level security;
alter table public.content_items     enable row level security;
alter table public.content_assets    enable row level security;
alter table public.comments          enable row level security;
alter table public.content_events    enable row level security;

-- profiles
create policy "perfiles: ver los del mismo espacio" on public.profiles
  for select to authenticated using (public.can_see_profile(id));
create policy "perfiles: editar el propio" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- workspaces
create policy "espacios: ver los propios" on public.workspaces
  for select to authenticated using (public.is_member(id));
create policy "espacios: crear (administración)" on public.workspaces
  for insert to authenticated with check (public.is_admin());
create policy "espacios: editar (dirección de cuenta)" on public.workspaces
  for update to authenticated using (public.is_manager(id)) with check (public.is_manager(id));
create policy "espacios: borrar (administración)" on public.workspaces
  for delete to authenticated using (public.is_admin());

-- workspace_members
create policy "miembros: ver los del espacio" on public.workspace_members
  for select to authenticated using (public.is_member(workspace_id));
create policy "miembros: añadir (dirección de cuenta)" on public.workspace_members
  for insert to authenticated with check (public.is_manager(workspace_id));
create policy "miembros: cambiar rol (dirección de cuenta)" on public.workspace_members
  for update to authenticated using (public.is_manager(workspace_id)) with check (public.is_manager(workspace_id));
create policy "miembros: quitar (dirección de cuenta)" on public.workspace_members
  for delete to authenticated using (public.is_manager(workspace_id));

-- invitations
create policy "invitaciones: ver (dirección de cuenta)" on public.invitations
  for select to authenticated using (public.is_manager(workspace_id));
create policy "invitaciones: crear (dirección de cuenta)" on public.invitations
  for insert to authenticated with check (public.is_manager(workspace_id));
create policy "invitaciones: actualizar (dirección de cuenta)" on public.invitations
  for update to authenticated using (public.is_manager(workspace_id)) with check (public.is_manager(workspace_id));
create policy "invitaciones: borrar (dirección de cuenta)" on public.invitations
  for delete to authenticated using (public.is_manager(workspace_id));

-- content_items
create policy "contenido: ver" on public.content_items
  for select to authenticated using (
    public.is_agency(workspace_id)
    or (public.is_member(workspace_id) and public.client_visible(status)));
create policy "contenido: crear (agencia)" on public.content_items
  for insert to authenticated with check (public.is_agency(workspace_id));
create policy "contenido: editar (agencia)" on public.content_items
  for update to authenticated using (public.is_agency(workspace_id)) with check (public.is_agency(workspace_id));
create policy "contenido: borrar (dirección de cuenta)" on public.content_items
  for delete to authenticated using (public.is_manager(workspace_id));

-- content_assets
create policy "materiales: ver" on public.content_assets
  for select to authenticated using (public.can_view_content(content_id));
create policy "materiales: añadir (agencia)" on public.content_assets
  for insert to authenticated with check (public.is_agency(workspace_id));
create policy "materiales: editar (agencia)" on public.content_assets
  for update to authenticated using (public.is_agency(workspace_id)) with check (public.is_agency(workspace_id));
create policy "materiales: borrar (agencia)" on public.content_assets
  for delete to authenticated using (public.is_agency(workspace_id));

-- comments
create policy "comentarios: ver" on public.comments
  for select to authenticated using (
    public.can_view_content(content_id) and (not internal or public.is_agency(workspace_id)));
create policy "comentarios: escribir" on public.comments
  for insert to authenticated with check (
    author_id = (select auth.uid())
    and kind = 'comment'
    and public.can_view_content(content_id)
    and (not internal or public.is_agency(workspace_id)));
create policy "comentarios: borrar los propios o dirección" on public.comments
  for delete to authenticated using (
    (author_id = (select auth.uid()) and kind = 'comment') or public.is_manager(workspace_id));

-- content_events (solo lectura; los escriben los disparadores)
create policy "historial: ver" on public.content_events
  for select to authenticated using (
    public.is_agency(workspace_id)
    or (content_id is not null and not internal and public.can_view_content(content_id)));

-- ---------------------------------------------------------------------
-- Permisos de tabla y de funciones
-- ---------------------------------------------------------------------
revoke all on table public.profiles, public.workspaces, public.workspace_members, public.invitations,
  public.content_items, public.content_assets, public.comments, public.content_events from anon;

grant select, insert, update, delete on table public.workspaces, public.workspace_members, public.invitations,
  public.content_items, public.content_assets, public.comments to authenticated;
grant select on table public.content_events to authenticated;
revoke insert, update, delete, truncate on table public.content_events from authenticated;

-- En profiles solo se puede cambiar el nombre (ni el correo ni la administración)
grant select on table public.profiles to authenticated;
revoke insert, update, delete, truncate on table public.profiles from authenticated;
grant update (full_name) on table public.profiles to authenticated;

revoke execute on function
  public.is_admin(), public.my_role(uuid), public.is_member(uuid), public.is_agency(uuid),
  public.is_manager(uuid), public.can_approve(uuid), public.client_visible(public.content_status),
  public.can_view_content(uuid), public.can_see_profile(uuid), public.media_path_ok(text, boolean),
  public.review_content(uuid, public.content_status, text), public.set_user_admin(uuid, boolean),
  public.promote_admin(text),
  public.handle_new_user(), public.invitation_before_insert(), public.content_before_write(),
  public.content_log(), public.asset_before_insert(), public.asset_log(),
  public.comment_before_insert(), public.comment_log()
from public, anon;

grant execute on function
  public.is_admin(), public.my_role(uuid), public.is_member(uuid), public.is_agency(uuid),
  public.is_manager(uuid), public.can_approve(uuid), public.client_visible(public.content_status),
  public.can_view_content(uuid), public.can_see_profile(uuid), public.media_path_ok(text, boolean),
  public.review_content(uuid, public.content_status, text), public.set_user_admin(uuid, boolean)
to authenticated;

-- promote_admin: nadie desde la app (solo el SQL Editor, como propietario)
revoke execute on function public.promote_admin(text) from authenticated;

-- ---------------------------------------------------------------------
-- Storage privado: bucket "content-media"
--   · sin acceso público: los archivos se sirven con enlaces firmados temporales
--   · la ruta decide los permisos: <workspace_id>/<content_id>/<archivo>
-- ---------------------------------------------------------------------
--   · máximo 50 MB por archivo (igual que MAX_UPLOAD_MB en la app). El plan de
--     Supabase también tiene su propio límite global: el menor de los dos manda.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('content-media', 'content-media', false, 52428800,
        array['image/*', 'video/*', 'audio/*', 'application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "alinea: ver materiales" on storage.objects
  for select to authenticated
  using (bucket_id = 'content-media' and public.media_path_ok(name, false));
create policy "alinea: subir materiales" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'content-media' and public.media_path_ok(name, true));
create policy "alinea: actualizar materiales" on storage.objects
  for update to authenticated
  using (bucket_id = 'content-media' and public.media_path_ok(name, true))
  with check (bucket_id = 'content-media' and public.media_path_ok(name, true));
create policy "alinea: borrar materiales" on storage.objects
  for delete to authenticated
  using (bucket_id = 'content-media' and public.media_path_ok(name, true));

-- ---------------------------------------------------------------------
-- Tiempo real (Supabase Realtime respeta RLS)
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['content_items', 'comments', 'content_assets'] loop
      if not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end;
$$;
