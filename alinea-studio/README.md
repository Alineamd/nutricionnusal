# ALINEA Studio

Aplicación de ALINEA Marketing Digital para **producir, revisar y aprobar contenido de redes sociales** de varios clientes (NUSAL, Yandai y los que vengan), cada uno en su propio espacio.

- **Agencia:** panel, tablero Kanban, calendario editorial, lista con filtros, ficha de cada pieza (guion, copy, hashtags, materiales, conversación e historial), equipo y permisos.
- **Cliente:** portal sencillo para ver lo que está listo, comentar y **aprobar o pedir cambios**.
- **Exportación:** CSV para la importación masiva de Metricool y paquete ZIP con textos y materiales.
- **No publica nada** en redes. Es intencionado: la programación se hace en Metricool.

Stack: React 19 + TypeScript + Vite · Supabase (Postgres con RLS, Auth, Storage privado, Realtime) · TanStack Query · dnd-kit · date-fns.

> Esta carpeta es independiente de la app de NUSAL que vive en la raíz del repositorio. Tiene su propio `package.json`, su propio `netlify.toml` y **debe usar su propio proyecto de Supabase** (nunca la base de datos clínica de NUSAL).

### Dónde está desplegada (13/12/2026)

- **App:** https://alinea-studio-app.netlify.app (sitio `alinea-studio-app` del equipo de Netlify de ALINEA, subido desde esta carpeta; aún no está conectado al repositorio).
- **Supabase:** instalada en el proyecto `control-redes-alinea` (`zoibbnhkwbubqqcxubvo`), el mismo de la app de control de redes, porque el plan gratuito no admite un tercer proyecto activo. Sus tablas son distintas (`workspaces`, `content_items`… frente a `clientes`, `contenido`…) y no se ven entre sí:
  - una cuenta de cliente de Studio **no** tiene acceso a los datos de la agencia, porque esos datos exigen estar en `miembros`;
  - una persona de `miembros` no ve nada en Studio hasta que se la invita a un espacio.
  - Comparten la base de usuarios y la configuración de correos de acceso.
  - Si un día se pasa a un proyecto propio, basta con aplicar las migraciones allí y cambiar las dos variables de Netlify.

---

## 1. Probarla sin configurar nada (modo demo)

```bash
cd alinea-studio
npm install
npm run dev          # http://localhost:5173
```

Sin variables de Supabase arranca en **modo demostración**: eliges una persona de ejemplo (administración, producción, cliente que aprueba, cliente que solo comenta…) y ves la app desde su punto de vista. Los datos son de ejemplo, van marcados como tales y se guardan solo en ese navegador. «Restablecer los datos de ejemplo» los devuelve al estado inicial.

## 2. Ponerla en marcha con Supabase

1. **Crea un proyecto nuevo** en Supabase (recomendado: región UE, p. ej. Frankfurt, por RGPD).
2. **Aplica las migraciones**, en orden:
   - Con la CLI: `supabase link --project-ref <ref>` y `supabase db push`.
   - O a mano: pega en el *SQL Editor*, en orden, los tres archivos de `supabase/migrations/`. `…000002_espacios_iniciales.sql` crea los espacios de NUSAL y Yandai.
   - Se puede instalar en un proyecto que ya tenga otra app: no toca sus tablas, crea el perfil de las cuentas que ya existían y el alta de usuarios nunca falla por culpa de Studio.
3. **Auth → URL Configuration:** *Site URL* = la dirección de la app; en *Redirect URLs* añade `https://TU-DOMINIO/**` (y `http://localhost:5173/**` para desarrollo).
4. **Correo:** configura un SMTP propio (Auth → SMTP). El de serie de Supabase solo sirve para pruebas y envía muy pocos correos por hora.
5. **Variables** (archivo `.env` en local o variables del sitio en Netlify):
   ```
   VITE_SUPABASE_URL=https://TU-PROYECTO.supabase.co
   VITE_SUPABASE_ANON_KEY=tu-clave-publica-anon
   ```
   Solo la clave pública (*anon / publishable*). **Nunca** la `service_role`: la seguridad la ponen las políticas RLS.
6. **Primera persona administradora:** entra en la app con tu correo (enlace de acceso) y luego, en el *SQL Editor*:
   ```sql
   select public.promote_admin('tu@correo.es');
   ```
   Esta función no se puede llamar desde la app; solo desde el panel de Supabase.

### Cómo entra cada persona

- Desde «Equipo» de un cliente se **guarda una invitación** (correo + permiso). La app no envía correos por su cuenta: pásale tú el enlace de acceso (`https://TU-DOMINIO/acceso`).
- Al entrar con ese correo (enlace mágico o contraseña), la invitación se convierte sola en acceso a ese espacio. Si la persona ya tenía cuenta, el acceso es inmediato.
- Alguien que se registre sin invitación entra, pero **no ve nada**: RLS solo muestra los espacios de los que forma parte.

## 3. Permisos

| | Dirección de cuenta | Producción | Cliente · aprueba | Cliente · solo comenta |
|---|:-:|:-:|:-:|:-:|
| Ver ideas y piezas en producción | ✓ | ✓ | – | – |
| Crear y editar contenido, subir materiales | ✓ | ✓ | – | – |
| Notas internas (el cliente no las ve) | ✓ | ✓ | – | – |
| Ver lo que está en revisión, aprobado o publicado | ✓ | ✓ | ✓ | ✓ |
| Comentar | ✓ | ✓ | ✓ | ✓ |
| Aprobar o pedir cambios | ✓ | – | ✓ | – |
| Marcar como publicado | ✓ | solo si está aprobado | – | – |
| Borrar contenido · gestionar el equipo | ✓ | – | – | – |

Además, la **administración** de ALINEA ve y gestiona todos los espacios.

Reglas que aplica la base de datos (no solo la pantalla):

- El cliente solo ve `revisión`, `cambios`, `aprobado` y `publicado`; nunca ideas, producción, notas internas ni el registro interno.
- Si se edita una pieza **aprobada** (título, descripción, objetivo, formato, guion, copy, hashtags) o se cambian sus materiales, **vuelve sola a revisión** y queda anotado el motivo. Mover la fecha no la devuelve.
- El cliente aprueba o pide cambios con la función `review_content`, que deja el comentario y el cambio de estado juntos en el historial.
- Cada cambio queda en `content_events` (quién, cuándo, qué campo, valor anterior y nuevo).

Estados: **Idea → Producción → Revisión → Cambios / Aprobado → Publicado**.

## 4. Archivos

- Bucket **privado** `content-media`, ruta `<espacio>/<contenido>/<archivo>`. Las políticas de Storage usan esa ruta para decidir quién puede ver o subir.
- Nunca hay enlaces públicos fijos: la app genera **enlaces temporales** (1 hora para verlos dentro de la app; 1 h, 24 h o 7 días al compartir o exportar).
- Tipos admitidos: imagen, vídeo, audio y PDF. Máximo **50 MB** por archivo (en la app y en el bucket). El plan de Supabase tiene además su propio límite global.
- También se pueden añadir **enlaces** externos (Drive, Canva, música de referencia…).

## 5. Exportar para Metricool

En «Exportar» se eligen clientes, fechas y estados (por defecto, lo aprobado de los próximos 30 días):

- **CSV para Metricool**: una fila por pieza, con texto (copy + hashtags), fecha, hora, redes, hasta 10 imágenes o vídeos como enlaces temporales y el tipo de publicación de Instagram. Todo entra como **borrador** (`Draft = true`).
- **Paquete ZIP**: el mismo CSV, un `resumen.csv` para Excel y una carpeta por pieza con `texto-para-publicar.txt`, `ficha.md`, guion, enlaces y los archivos numerados en orden.
- **Copiar todos los textos** y, una vez programado, **marcar la selección como publicada**.

⚠️ **Comprobar antes del primer uso.** Las cabeceras del CSV (`Text`, `Date`, `Time`, `Draft`, una columna por red, `Picture Url 1…10`, `Instagram Post Type`, `Instagram Show Reel On Feed`) siguen la documentación pública de Metricool, pero no se han podido contrastar con una plantilla descargada de una cuenta real. Descarga la plantilla desde Metricool (Planificación → Importar CSV) y compárala; si algo cambia, se ajusta en un solo archivo: `src/lib/export/metricool.ts`.

Referencias: [Metricool · programar en bloque con CSV](https://help.metricool.com/es/como-programar-publicaciones-en-bloque-con-un-archivo-csv-en-metricool-3zwxj) · [versión en inglés](https://help.metricool.com/how-to-schedule-posts-in-batch-with-a-csv-file-3zwxj) · [metricool.com/import-csv-for-scheduling](https://metricool.com/import-csv-for-scheduling/).

## 6. Desplegar en Netlify

Un sitio **nuevo**, separado del de NUSAL, conectado a este mismo repositorio:

- *Base directory*: `alinea-studio` (así Netlify lee `alinea-studio/netlify.toml`).
- *Build command*: `npm run build` · *Publish directory*: `dist` (ya están en `netlify.toml`).
- Variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.

`netlify.toml` incluye la redirección de la SPA y cabeceras de seguridad (CSP, HSTS, `X-Frame-Options`, `noindex`…). Si usas un dominio propio para Supabase, añádelo a la CSP.

## 7. Pruebas

```bash
npm run typecheck   # TypeScript estricto
npm test            # 16 pruebas: exportación CSV/ZIP, filtros, reglas de estado
npm run test:db     # 73 comprobaciones de permisos (RLS, Storage, triggers) en un PostgreSQL 16 local temporal
npm run build
```

`test:db` necesita los binarios de PostgreSQL 16 (`initdb`, `pg_ctl`, `psql`). Usa simulaciones mínimas de `auth` y `storage` de Supabase que están en `db-tests/` y **no** se aplican a ningún proyecto real.

QA en navegador (modo demo, 20 pantallas a 390, 768 y 1440 px): 0 errores de consola, 0 desbordes horizontales y 0 incidencias de axe. Lighthouse móvil en la pantalla de acceso: Rendimiento 91 · Accesibilidad 100 · Buenas prácticas 100 · SEO 63 (bajo a propósito: la app lleva `noindex` porque es privada).

## 8. Estructura

```
alinea-studio/
  supabase/migrations/   esquema, RLS, Storage, triggers y espacios iniciales
  db-tests/              pruebas de permisos (solo local)
  src/
    lib/                 tipos, permisos, fechas, filtros, exportación (CSV, ZIP, ficha)
    data/                capa de datos: Supabase y demo con la misma interfaz
    components/          piezas de interfaz (materiales, conversación, historial…)
    auth/                acceso
    views/agency/        panel, tablero, calendario, lista, ficha, equipo, exportar…
    views/client/        portal del cliente
    styles/              identidad (tokens) y estilos
```

## 9. Pendiente

- `[NECESITO: logo y colores oficiales de ALINEA]` — la marca actual es provisional (marca en `src/components/ui.tsx`, colores en `src/styles/tokens.css`).
- Colores de NUSAL y Yandai: supuestos; se cambian en «Ajustes» de cada cliente.
- Validar la plantilla CSV con una cuenta real de Metricool (ver apartado 5).
- **Supabase → Authentication → URL Configuration** del proyecto `control-redes-alinea`:
  - Añadir `https://alinea-studio-app.netlify.app/**` en *Redirect URLs*.
  - No cambiar la *Site URL*, que es la de la app de control de redes. Sin esta línea, los enlaces de acceso llevan a esa otra app.
- SMTP propio (Auth → SMTP) antes de invitar a clientes. El correo de serie de Supabase solo envía a las direcciones del equipo de la organización.
- Las plantillas de correo de acceso son las mismas para las dos apps: conviene redactarlas de forma neutra («ALINEA Marketing Digital»).
- Conectar el sitio de Netlify al repositorio (base `alinea-studio`) para que cada cambio se publique solo.
- Primera administración: entrar en la app y ejecutar `select public.promote_admin('correo');` en el SQL Editor.
- Dominio definitivo, si se quiere (p. ej. un subdominio de alineamd.es).
