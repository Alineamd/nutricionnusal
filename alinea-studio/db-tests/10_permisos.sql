-- =====================================================================
-- Pruebas de permisos (RLS), flujo de estados, historial y Storage.
-- Se ejecutan con scripts/test-db.sh sobre un Postgres local.
-- Cada bloque que falla corta la ejecución (ON_ERROR_STOP).
-- =====================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
\o /dev/null

create schema tests;
grant usage on schema tests to authenticated;

create function tests.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is distinct from true then
    raise exception 'FALLO: %', msg;
  end if;
  raise notice 'ok · %', msg;
end $$;
grant execute on function tests.ok(boolean, text) to authenticated;

-- Debe fallar con permiso denegado (RLS o regla de negocio)
create function tests.denied(sql text, msg text) returns void language plpgsql as $$
begin
  begin
    execute sql;
  exception when insufficient_privilege then
    raise notice 'ok · %', msg;
    return;
  end;
  raise exception 'FALLO (se permitió): %', msg;
end $$;
grant execute on function tests.denied(text, text) to authenticated;

-- Debe fallar con cualquier error
create function tests.fails(sql text, msg text) returns void language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    raise notice 'ok · % (%)', msg, sqlerrm;
    return;
  end;
  raise exception 'FALLO (no dio error): %', msg;
end $$;
grant execute on function tests.fails(text, text) to authenticated;

-- Filas afectadas por un UPDATE/DELETE
create function tests.affected(sql text) returns integer language plpgsql as $$
declare n integer;
begin
  execute sql;
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function tests.affected(text) to authenticated;

-- ---------------------------------------------------------------------
-- Personas
-- ---------------------------------------------------------------------
\set admin   '''11111111-1111-4111-8111-111111111111'''
\set manager '''22222222-2222-4222-8222-222222222222'''
\set editor  '''33333333-3333-4333-8333-333333333333'''
\set cliente '''44444444-4444-4444-8444-444444444444'''
\set lector  '''55555555-5555-4555-8555-555555555555'''
\set yandai  '''66666666-6666-4666-8666-666666666666'''
\set ajeno   '''77777777-7777-4777-8777-777777777777'''
\set previo  '''88888888-8888-4888-8888-888888888888'''

insert into auth.users (id, email, raw_user_meta_data) values
  (:admin, 'Admin@Alinea.test', '{"full_name":"Admin ALINEA"}'),
  (:previo, 'previo@alinea.test', '{}');

select tests.ok((select count(*) from public.profiles) = 3, 'el alta crea el perfil');
select tests.ok((select email from public.profiles where id = '99999999-9999-4999-8999-999999999999') = 'antigua@agencia.test',
  'la migración crea el perfil de las cuentas que ya existían');

-- Proyecto compartido: el alta de otra app nunca debe fallar por ALINEA Studio
insert into auth.users (id, email) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null);
insert into auth.users (id, email) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'ADMIN@alinea.test');
select tests.ok(not exists (select 1 from public.profiles where id in ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')),
  'un alta sin correo o con correo repetido no se bloquea ni crea perfil');
delete from auth.users where id in ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
select tests.ok((select email from public.profiles where id = :admin) = 'admin@alinea.test', 'el correo se guarda en minúsculas');
select tests.ok(public.promote_admin('admin@alinea.test') like 'Listo%', 'promote_admin desde el SQL Editor');

\set nusal  '(select id from public.workspaces where slug = ''nusal'')'
\set yws    '(select id from public.workspaces where slug = ''yandai'')'

-- ---------------------------------------------------------------------
-- Administración invita (antes de que existan las cuentas)
-- ---------------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', :admin)::text, false);
set role authenticated;

select tests.ok(public.is_admin(), 'admin reconocido');
select tests.ok((select count(*) from public.workspaces) = 2, 'admin ve los dos espacios iniciales');
insert into public.invitations (workspace_id, email, role) values
  (:nusal, 'manager@alinea.test', 'manager'),
  (:nusal, ' Editor@Alinea.test ', 'editor'),
  (:nusal, 'cliente@nusal.test', 'client_approver'),
  (:nusal, 'lector@nusal.test', 'client_viewer'),
  (:yws,   'cliente@yandai.test', 'client_approver');
-- Invitación a una cuenta que ya existe: acceso inmediato
insert into public.invitations (workspace_id, email, role) values (:yws, 'previo@alinea.test', 'client_viewer');
select tests.ok((select accepted_at is not null from public.invitations where email = 'previo@alinea.test'),
  'invitar a una cuenta existente da acceso al momento');
select tests.ok((select role from public.workspace_members where user_id = :previo) = 'client_viewer',
  'la cuenta existente ya es miembro');
reset role;

insert into auth.users (id, email) values
  (:manager, 'manager@alinea.test'),
  (:editor,  'editor@alinea.test'),
  (:cliente, 'cliente@nusal.test'),
  (:lector,  'lector@nusal.test'),
  (:yandai,  'cliente@yandai.test'),
  (:ajeno,   'ajeno@otro.test');

select tests.ok((select count(*) from public.workspace_members) = 6, 'las invitaciones se convierten en miembros al registrarse');
select tests.ok((select count(*) from public.invitations where accepted_at is null) = 0, 'invitaciones marcadas como aceptadas');
select tests.ok((select count(*) from public.workspace_members where user_id = :ajeno) = 0, 'quien se registra sin invitación no tiene acceso');

-- ---------------------------------------------------------------------
-- Editor crea contenido
-- ---------------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', :editor)::text, false);
set role authenticated;

insert into public.content_items (workspace_id, title, format, copy, hashtags, scheduled_date)
values (:nusal, 'Reel: 3 mitos del desayuno', 'reel', 'Copy inicial', '#nutricion #desayuno', '2026-12-15');
\set pieza '(select id from public.content_items where title = ''Reel: 3 mitos del desayuno'')'

select tests.ok((select created_by from public.content_items where id = :pieza) = :editor, 'created_by lo fija el servidor');
select tests.denied($$insert into public.content_items (workspace_id, title) values ((select id from public.workspaces where slug='yandai'), 'x')$$,
  'el editor de NUSAL no puede crear en Yandai');
select tests.ok((select count(*) from public.workspaces) = 1, 'el editor solo ve su espacio');
select tests.denied($$insert into public.content_items (workspace_id, title, status) values ((select id from public.workspaces where slug='nusal'), 'Atajo', 'aprobado')$$,
  'el editor no puede crear contenido ya aprobado');
select tests.denied($$insert into public.invitations (workspace_id, email, role) values ((select id from public.workspaces where slug='nusal'), 'x@y.es', 'manager')$$,
  'el editor no puede invitar');
select tests.ok(tests.affected($$delete from public.content_items where title = 'Reel: 3 mitos del desayuno'$$) = 0,
  'el editor no puede borrar contenido');
reset role;

-- El cliente no ve la idea
select set_config('request.jwt.claims', json_build_object('sub', :cliente)::text, false);
set role authenticated;
select tests.ok((select count(*) from public.content_items) = 0, 'el cliente no ve ideas ni producción');
select tests.denied($$insert into public.content_items (workspace_id, title) values ((select id from public.workspaces where slug='nusal'), 'x')$$,
  'el cliente no puede crear contenido');
reset role;

-- Editor pasa a revisión e intenta aprobar
select set_config('request.jwt.claims', json_build_object('sub', :editor)::text, false);
set role authenticated;
update public.content_items set status = 'revision' where title = 'Reel: 3 mitos del desayuno';
select tests.denied($$update public.content_items set status = 'aprobado' where title = 'Reel: 3 mitos del desayuno'$$,
  'el editor no puede aprobar');
select tests.denied($$update public.content_items set status = 'publicado' where title = 'Reel: 3 mitos del desayuno'$$,
  'el editor no puede publicar algo sin aprobar');
insert into public.comments (content_id, body, internal) values (:pieza, 'Ojo: falta subtítulo en el segundo 4', true);
reset role;

-- ---------------------------------------------------------------------
-- Cliente revisa
-- ---------------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', :cliente)::text, false);
set role authenticated;
select tests.ok((select count(*) from public.content_items) = 1, 'el cliente ve lo que está en revisión');
select tests.ok((select count(*) from public.comments) = 0, 'el cliente no ve comentarios internos');
select tests.ok((select count(*) from public.content_events where internal) = 0, 'el cliente no ve eventos internos');
select tests.ok(tests.affected($$update public.content_items set copy = 'hackeado' where true$$) = 0,
  'el cliente no puede editar el contenido directamente');
select tests.denied($$insert into public.comments (content_id, body, internal) values ((select id from public.content_items limit 1), 'x', true)$$,
  'el cliente no puede escribir comentarios internos');
select tests.denied($$insert into public.comments (content_id, body, kind) values ((select id from public.content_items limit 1), 'x', 'approval')$$,
  'el cliente no puede fingir una aprobación con un comentario');
select tests.denied($$update public.profiles set is_admin = true where id = auth.uid()$$,
  'el cliente no puede hacerse administración');
update public.profiles set full_name = 'Cliente NUSAL' where id = auth.uid();
select tests.ok((select full_name from public.profiles where id = auth.uid()) = 'Cliente NUSAL', 'cada cual cambia su nombre');
select tests.ok((select count(*) from public.profiles where id in (:editor, :admin)) = 2, 'el cliente ve al equipo de su espacio y a administración');
select tests.ok((select count(*) from public.profiles where id = :yandai) = 0, 'el cliente no ve a clientes de otros espacios');
select tests.fails($$select public.review_content((select id from public.content_items limit 1), 'cambios', '  ')$$,
  'pedir cambios exige explicarlos');
select public.review_content(:pieza, 'aprobado', null);
select tests.ok((select status from public.content_items where id = :pieza) = 'aprobado', 'el cliente aprueba');
select tests.ok((select approved_by from public.content_items where id = :pieza) = :cliente, 'queda registrado quién aprueba');
select tests.ok((select kind from public.comments where content_id = :pieza order by created_at desc limit 1) = 'approval', 'la aprobación deja un comentario');
select tests.fails($$select public.review_content((select id from public.content_items limit 1), 'aprobado', null)$$,
  'no se puede aprobar dos veces');
select tests.denied($$select public.promote_admin('cliente@nusal.test')$$, 'promote_admin no se puede llamar desde la app');
select tests.denied($$select public.set_user_admin(auth.uid(), true)$$, 'set_user_admin solo para administración');
reset role;

-- El lector (sin permiso de aprobación) comenta pero no aprueba
select set_config('request.jwt.claims', json_build_object('sub', :lector)::text, false);
set role authenticated;
select tests.ok((select count(*) from public.content_items) = 1, 'el lector ve el contenido aprobado');
insert into public.comments (content_id, body) values (:pieza, '¡Me encanta!');
reset role;

-- Cliente de otra marca y persona ajena
select set_config('request.jwt.claims', json_build_object('sub', :yandai)::text, false);
set role authenticated;
select tests.ok((select count(*) from public.content_items) = 0, 'el cliente de Yandai no ve contenido de NUSAL');
select tests.ok((select count(*) from public.workspaces) = 1, 'el cliente de Yandai solo ve su espacio');
select tests.ok((select count(*) from public.content_events) = 0, 'el cliente de Yandai no ve historial ajeno');
select tests.fails($$select public.review_content((select id from public.content_items where title like 'Reel%'), 'aprobado', null)$$,
  'el cliente de Yandai no puede aprobar contenido de NUSAL');
reset role;

select set_config('request.jwt.claims', json_build_object('sub', :ajeno)::text, false);
set role authenticated;
select tests.ok((select count(*) from public.workspaces) + (select count(*) from public.content_items)
  + (select count(*) from public.profiles where id <> auth.uid()) = 0, 'una cuenta sin invitación no ve nada');
reset role;

-- ---------------------------------------------------------------------
-- Editar lo aprobado lo devuelve a revisión
-- ---------------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', :editor)::text, false);
set role authenticated;
update public.content_items set copy = 'Copy corregido' where id = :pieza;
select tests.ok((select status from public.content_items where id = :pieza) = 'revision', 'editar lo aprobado lo devuelve a revisión');
select tests.ok((select approved_at is null from public.content_items where id = :pieza), 'se borra la aprobación anterior');
select tests.ok(exists (select 1 from public.content_events where content_id = :pieza and action = 'status_changed'
  and changes ->> 'reason' like 'Se modificó después de aprobarse%'), 'el historial explica por qué vuelve a revisión');
select tests.ok(exists (select 1 from public.content_events where content_id = :pieza and action = 'updated'
  and changes -> 'copy' ->> 'from' = 'Copy inicial' and changes -> 'copy' ->> 'to' = 'Copy corregido'), 'el historial guarda el antes y el después');
-- Cambiar solo la fecha no exige nueva aprobación
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :cliente)::text, false);
set role authenticated;
select public.review_content(:pieza, 'cambios', 'Cambiad la foto de portada, por favor');
select tests.ok((select status from public.content_items where id = :pieza) = 'cambios', 'el cliente pide cambios');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :editor)::text, false);
set role authenticated;
update public.content_items set status = 'revision' where id = :pieza;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :cliente)::text, false);
set role authenticated;
select public.review_content(:pieza, 'aprobado', 'Perfecto');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :editor)::text, false);
set role authenticated;
update public.content_items set scheduled_date = '2026-12-17', scheduled_time = '19:30' where id = :pieza;
select tests.ok((select status from public.content_items where id = :pieza) = 'aprobado', 'mover la fecha no exige nueva aprobación');

-- ---------------------------------------------------------------------
-- Storage y materiales
-- ---------------------------------------------------------------------
create temp table ruta as
  select (workspace_id::text || '/' || id::text || '/portada.jpg') as p from public.content_items where title like 'Reel%';
reset role;
grant select on ruta to authenticated;
set role authenticated;

insert into storage.objects (bucket_id, name) select 'content-media', p from ruta;
select tests.ok((select count(*) from storage.objects) = 1, 'el editor sube un archivo');
select tests.denied($$insert into storage.objects (bucket_id, name) values ('content-media', 'nada/raro.jpg')$$,
  'rutas fuera del esquema rechazadas');
select tests.denied($$insert into storage.objects (bucket_id, name) select 'content-media', (select id::text from public.workspaces where slug='nusal') || '/' || gen_random_uuid() || '/x.jpg'$$,
  'no se puede subir a un contenido inexistente');
insert into public.content_assets (content_id, workspace_id, kind, label, storage_path, mime_type, size_bytes)
select :pieza, gen_random_uuid(), 'file', 'Portada', p, 'image/jpeg', 1000 from ruta;
select tests.ok((select workspace_id from public.content_assets limit 1) = :nusal, 'el espacio del archivo lo fija el servidor');
select tests.ok((select status from public.content_items where id = :pieza) = 'revision', 'añadir material a lo aprobado lo devuelve a revisión');
select tests.fails($$insert into public.content_assets (content_id, workspace_id, kind, storage_path) values ((select id from public.content_items limit 1), gen_random_uuid(), 'file', 'otra/ruta/x.jpg')$$,
  'un archivo con ruta ajena se rechaza');
insert into public.content_assets (content_id, workspace_id, kind, label, url)
values (:pieza, gen_random_uuid(), 'link', 'Música', 'https://example.com/audio');
select tests.fails($$insert into public.content_assets (content_id, workspace_id, kind, url) values ((select id from public.content_items limit 1), gen_random_uuid(), 'link', 'javascript:alert(1)')$$,
  'solo enlaces http(s)');
reset role;

select set_config('request.jwt.claims', json_build_object('sub', :cliente)::text, false);
set role authenticated;
select tests.ok((select count(*) from storage.objects) = 1, 'el cliente puede leer (firmar) el archivo de un contenido visible');
select tests.ok((select count(*) from public.content_assets) = 2, 'el cliente ve los materiales');
select tests.denied($$insert into storage.objects (bucket_id, name) select 'content-media', replace(p, 'portada', 'otra') from ruta$$,
  'el cliente no puede subir archivos');
select tests.ok(tests.affected($$delete from storage.objects where true$$) = 0, 'el cliente no puede borrar archivos');
reset role;

select set_config('request.jwt.claims', json_build_object('sub', :yandai)::text, false);
set role authenticated;
select tests.ok((select count(*) from storage.objects) = 0, 'el cliente de Yandai no puede leer archivos de NUSAL');
reset role;

-- Si el contenido vuelve a producción, el cliente deja de ver sus archivos
select set_config('request.jwt.claims', json_build_object('sub', :editor)::text, false);
set role authenticated;
update public.content_items set status = 'produccion' where id = :pieza;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :cliente)::text, false);
set role authenticated;
select tests.ok((select count(*) from storage.objects) + (select count(*) from public.content_assets) = 0,
  'lo que vuelve a producción deja de ser visible para el cliente');
reset role;

-- ---------------------------------------------------------------------
-- Dirección de cuenta (manager)
-- ---------------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', :manager)::text, false);
set role authenticated;
update public.content_items set status = 'revision' where id = :pieza;
update public.content_items set status = 'aprobado' where id = :pieza;
select tests.ok((select status from public.content_items where id = :pieza) = 'aprobado', 'la dirección de cuenta puede aprobar');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :editor)::text, false);
set role authenticated;
update public.content_items set status = 'publicado' where id = :pieza;
select tests.ok((select published_at is not null and approved_at is not null from public.content_items where id = :pieza),
  'el editor marca como publicado lo aprobado (se conserva la aprobación)');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :manager)::text, false);
set role authenticated;
insert into public.invitations (workspace_id, email, role) values (:nusal, 'nueva@nusal.test', 'client_viewer');
select tests.denied($$insert into public.invitations (workspace_id, email, role) values ((select id from public.workspaces where slug='yandai'), 'x@y.es', 'manager')$$,
  'la dirección de NUSAL no puede invitar en Yandai');
select tests.denied($$insert into public.workspaces (slug, name) values ('nuevo', 'Nuevo')$$, 'solo administración crea espacios');
delete from storage.objects where bucket_id = 'content-media';
select tests.ok(tests.affected($$delete from public.content_items where title like 'Reel%'$$) = 1, 'la dirección de cuenta puede borrar contenido');
reset role;
select tests.ok(exists (select 1 from public.content_events where action = 'deleted' and content_id is null),
  'el borrado queda en el historial del espacio');

-- ---------------------------------------------------------------------
-- Administración
-- ---------------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', :admin)::text, false);
set role authenticated;
select tests.fails($$select public.set_user_admin(auth.uid(), false)$$, 'no se puede quitar la última administración');
select public.set_user_admin(:manager, true);
select tests.ok((select is_admin from public.profiles where id = :manager), 'administración puede nombrar a otra persona');
insert into public.workspaces (slug, name, sector) values ('cliente-prueba', 'Cliente de prueba', 'Pruebas');
insert into public.content_items (workspace_id, title) select id, 'Borrador' from public.workspaces where slug = 'cliente-prueba';
insert into public.comments (content_id, body) select id, 'hola' from public.content_items where title = 'Borrador';
delete from public.workspaces where slug = 'cliente-prueba';
select tests.ok(not exists (select 1 from public.content_items where title = 'Borrador'), 'borrar un espacio borra su contenido sin errores');
reset role;

\o
\echo 'TODAS LAS PRUEBAS DE PERMISOS HAN PASADO'
