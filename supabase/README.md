# NUSAL en Supabase (lo que está publicado)

- Web: https://nusal-consulta.netlify.app (proyecto de Netlify `nusal-consulta`, subida manual, no se publica al fusionar).
- Servidor: función `api-v2` del proyecto NUSAL de Supabase (`verify_jwt` desactivado: la app hace su propio control de acceso).
- La función `api` y https://app-nusal.netlify.app son la versión anterior. Usan la misma base de datos y las mismas claves, y sus dos tareas programadas (recordatorios y copia nocturna) siguen activas: no hay que duplicarlas.

Las claves no están aquí: la conexión la pone Supabase y la clave maestra está en Supabase Vault.

El correo sale de nusal@nutricionnusal.es (smtp.buzondecorreo.com, puerto 465). Su contraseña se escribe en la app, en Gestión > Correo (cuenta de administración), y se guarda en Vault como `nusal_smtp_pass`.

## Contrato de encargo de tratamiento

En Gestión > Contrato. Primero firma ALINEA (cuenta de administración) y después la consulta (cuenta de la doctora); cada firma pide la contraseña. El texto está en `src/data/contrato.data.js` y necesita la revisión de un asesor: si cambia, hay que subir `VERSION`. Los contratos firmados guardan su propia copia del texto. La tabla se crea con `sql/2026-12-26-contrato.sql`.

## Publicar una versión nueva

1. `npm ci && npm i --no-save esbuild@0.28.2`
2. `node src/scripts/build-edge.mjs /tmp/servidor` (actualiza el nombre y la huella en `functions/api-v2/index.ts`)
3. `python3 codigo-fuente/build_prod.py /tmp/web "$(cat supabase/web/config.json)"` y borrar `/tmp/web/_headers_csp.txt`
4. Copiar `/tmp/servidor/server.*.js` a `/tmp/web/_srv/Jw3nTq8ZkXv5LhR2bYc7/`. Conservar también el fichero anterior hasta terminar el paso 6.
5. Subir `/tmp/web` al proyecto `nusal-consulta` de Netlify.
6. Desplegar la función `api-v2` (`index.ts` y `deno.json`) y comprobar `/functions/v1/api-v2/health`.

Si cambia `prisma/schema.prisma`, aplicar antes la migración en Supabase, solo con cambios que añadan.
