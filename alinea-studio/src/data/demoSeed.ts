import { addDays } from 'date-fns';
import type {
  Asset, Comment, ContentEvent, ContentItem, Invitation, Membership, Profile, Workspace,
} from '@/lib/types';
import { toDay } from '@/lib/dates';

/**
 * Datos de EJEMPLO para el modo demostración (sin Supabase).
 * Se guardan solo en el navegador. Ninguna cifra ni texto es real.
 */
export interface DemoDb {
  version: number;
  userId: string | null;
  profiles: Profile[];
  workspaces: Workspace[];
  members: Membership[];
  invitations: Invitation[];
  content: ContentItem[];
  assets: Asset[];
  comments: Comment[];
  events: ContentEvent[];
  seq: number;
}

export const DEMO_VERSION = 3;

export const DEMO_PEOPLE = {
  admin: 'd0000000-0000-4000-8000-000000000001',
  editora: 'd0000000-0000-4000-8000-000000000002',
  clienteNusal: 'd0000000-0000-4000-8000-000000000003',
  clienteYandai: 'd0000000-0000-4000-8000-000000000004',
  lectorNusal: 'd0000000-0000-4000-8000-000000000005',
};

const WS_NUSAL = 'a0000000-0000-4000-8000-00000000000a';
const WS_YANDAI = 'a0000000-0000-4000-8000-00000000000b';

/** Imagen de marcador (SVG) para que la demo tenga materiales que ver */
export function placeholderImage(label: string, color: string, tall: boolean, index = 1): string {
  const w = 1080;
  const h = tall ? 1920 : 1350;
  const safe = label.replace(/[<>&"]/g, '');
  const words = safe.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const word of words) {
    if ((cur + ' ' + word).trim().length > 18) {
      lines.push(cur.trim());
      cur = word;
    } else cur += ' ' + word;
  }
  if (cur.trim()) lines.push(cur.trim());
  const text = lines
    .slice(0, 4)
    .map((l, i) => `<text x="90" y="${h / 2 - 60 + i * 96}" font-family="Georgia, serif" font-size="84" fill="#fff">${l}</text>`)
    .join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${color}"/><stop offset="1" stop-color="#15171C"/></linearGradient></defs>
<rect width="${w}" height="${h}" fill="url(#g)"/>
<g stroke="#ffffff" stroke-opacity=".18" stroke-width="2">${Array.from({ length: 12 }, (_, i) => `<line x1="0" y1="${(i + 1) * (h / 13)}" x2="${w}" y2="${(i + 1) * (h / 13)}"/>`).join('')}</g>
<text x="90" y="160" font-family="monospace" font-size="40" fill="#D2F24A">EJEMPLO · ${String(index).padStart(2, '0')}</text>
${text}
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function buildSeed(): DemoDb {
  const now = new Date();
  const day = (offset: number) => toDay(addDays(now, offset));
  const iso = (offsetDays: number, hour = 10) => {
    const d = addDays(now, offsetDays);
    d.setHours(hour, 0, 0, 0);
    return d.toISOString();
  };
  const P = DEMO_PEOPLE;

  const profiles: Profile[] = [
    { id: P.admin, email: 'admin@ejemplo.alinea', full_name: 'Admin ALINEA', is_admin: true, created_at: iso(-60) },
    { id: P.editora, email: 'produccion@ejemplo.alinea', full_name: 'Producción ALINEA', is_admin: false, created_at: iso(-50) },
    { id: P.clienteNusal, email: 'cliente@ejemplo-nusal.es', full_name: 'Cliente NUSAL', is_admin: false, created_at: iso(-40) },
    { id: P.clienteYandai, email: 'cliente@ejemplo-yandai.es', full_name: 'Cliente Yandai', is_admin: false, created_at: iso(-40) },
    { id: P.lectorNusal, email: 'equipo@ejemplo-nusal.es', full_name: 'Equipo NUSAL', is_admin: false, created_at: iso(-30) },
  ];

  const workspaces: Workspace[] = [
    {
      id: WS_NUSAL, slug: 'nusal', name: 'NUSAL Nutrición & Salud', sector: 'Consulta de dietética y nutrición',
      color: '#2F7D5B', publishing_days: [2, 4, 6], default_platforms: ['instagram', 'facebook'], archived: false, created_at: iso(-60),
    },
    {
      id: WS_YANDAI, slug: 'yandai', name: 'Yandai Clínica de Estética', sector: 'Clínica de estética · Aguadulce',
      color: '#B4547C', publishing_days: [2, 4, 6], default_platforms: ['instagram', 'facebook'], archived: false, created_at: iso(-60),
    },
  ];

  const members: Membership[] = [
    { workspace_id: WS_NUSAL, user_id: P.editora, role: 'editor', created_at: iso(-50) },
    { workspace_id: WS_YANDAI, user_id: P.editora, role: 'editor', created_at: iso(-50) },
    { workspace_id: WS_NUSAL, user_id: P.clienteNusal, role: 'client_approver', created_at: iso(-40) },
    { workspace_id: WS_NUSAL, user_id: P.lectorNusal, role: 'client_viewer', created_at: iso(-30) },
    { workspace_id: WS_YANDAI, user_id: P.clienteYandai, role: 'client_approver', created_at: iso(-40) },
  ];

  const invitations: Invitation[] = [
    { id: 'i0000000-0000-4000-8000-000000000001', workspace_id: WS_YANDAI, email: 'recepcion@ejemplo-yandai.es', role: 'client_viewer', created_at: iso(-2), accepted_at: null },
  ];

  type Seed = Omit<ContentItem, 'id' | 'workspace_id' | 'created_by' | 'updated_by' | 'created_at' | 'updated_at' | 'approved_at' | 'approved_by' | 'published_at' | 'description' | 'objective' | 'script' | 'copy' | 'hashtags' | 'assignee_id' | 'platforms' | 'scheduled_time'> &
    Partial<ContentItem> & { ws: string; images?: number };

  const seeds: Seed[] = [
    // NUSAL
    { ws: WS_NUSAL, title: '3 mitos del desayuno', format: 'reel', status: 'revision', scheduled_date: day(2), scheduled_time: '19:30',
      objective: 'Educar', description: 'Reel corto desmontando tres creencias habituales sobre el desayuno.',
      script: 'Gancho (0-3 s): «¿Saltarte el desayuno engorda?»\nMito 1 …\nMito 2 …\nMito 3 …\nCierre: invitación a pedir cita.',
      copy: '¿Te han dicho alguna vez que el desayuno es la comida más importante del día? Hoy desmontamos tres mitos.\n\nGuárdalo para tenerlo a mano.',
      hashtags: 'nutricion desayuno dietista habitossaludables', images: 1, assignee_id: P.editora },
    { ws: WS_NUSAL, title: 'Carrusel: cómo leer una etiqueta', format: 'carrusel', status: 'cambios', scheduled_date: day(4), scheduled_time: '13:00',
      objective: 'Educar', description: 'Paso a paso para entender la tabla nutricional.',
      copy: 'Desliza → aprende a leer una etiqueta en 5 pasos.', hashtags: 'etiquetado nutricion consejos', images: 4, assignee_id: P.editora },
    { ws: WS_NUSAL, title: 'Presentación de la consulta', format: 'publicacion', status: 'aprobado', scheduled_date: day(6), scheduled_time: '10:00',
      objective: 'Confianza y prueba social', description: 'Foto del espacio de consulta con texto de bienvenida.',
      copy: 'Te presentamos nuestra consulta. [NECESITO: texto de bienvenida validado por NUSAL]', hashtags: 'nutricion consulta', images: 1 },
    { ws: WS_NUSAL, title: 'Receta de cena rápida', format: 'reel', status: 'produccion', scheduled_date: day(9),
      objective: 'Interacción', description: 'Grabación en cocina, 30–40 s.', script: 'Plano cenital, ingredientes, montaje, resultado.', assignee_id: P.editora },
    { ws: WS_NUSAL, title: 'Historia: pregunta de la semana', format: 'historia', status: 'idea', scheduled_date: day(11),
      objective: 'Comunidad', description: 'Caja de preguntas para recoger dudas de seguidores.' },
    { ws: WS_NUSAL, title: 'Hidratación en invierno', format: 'carrusel', status: 'publicado', scheduled_date: day(-3), scheduled_time: '12:00',
      objective: 'Educar', copy: 'En invierno también hay que beber agua. Te contamos por qué.', hashtags: 'hidratacion invierno', images: 3 },
    { ws: WS_NUSAL, title: 'Ideas de menú navideño', format: 'reel', status: 'idea', scheduled_date: null, objective: 'Interacción' },

    // Yandai
    { ws: WS_YANDAI, title: 'Antes y después: tratamiento facial', format: 'carrusel', status: 'revision', scheduled_date: day(1), scheduled_time: '18:00',
      objective: 'Confianza y prueba social', description: 'Fotos con consentimiento firmado de la clienta. [NECESITO: confirmar consentimiento]',
      copy: 'Resultados reales tras 4 sesiones. Pide tu valoración gratuita.', hashtags: 'estetica aguadulce facial', images: 2, assignee_id: P.editora },
    { ws: WS_YANDAI, title: 'Rutina de cuidado nocturno', format: 'reel', status: 'revision', scheduled_date: day(3), scheduled_time: '20:00',
      objective: 'Educar', script: 'Paso 1 limpieza · Paso 2 sérum · Paso 3 hidratante.', copy: 'Tu piel también descansa de noche. 3 pasos fáciles.',
      hashtags: 'skincare rutina estetica', images: 1, assignee_id: P.editora },
    { ws: WS_YANDAI, title: 'Promoción de diciembre', format: 'historia', status: 'aprobado', scheduled_date: day(5), scheduled_time: '11:00',
      objective: 'Vender un servicio', copy: '[NECESITO: condiciones de la promoción]', images: 1 },
    { ws: WS_YANDAI, title: 'Conoce al equipo', format: 'publicacion', status: 'produccion', scheduled_date: day(8), objective: 'Confianza y prueba social' },
    { ws: WS_YANDAI, title: 'Mitos de la depilación láser', format: 'reel', status: 'idea', scheduled_date: day(13), objective: 'Educar' },
    { ws: WS_YANDAI, title: 'Tarjeta regalo', format: 'publicacion', status: 'publicado', scheduled_date: day(-5), scheduled_time: '10:30',
      objective: 'Vender un servicio', copy: 'Regala bienestar estas fiestas.', hashtags: 'tarjetaregalo navidad estetica', images: 1 },
  ];

  const content: ContentItem[] = [];
  const assets: Asset[] = [];
  const comments: Comment[] = [];
  const events: ContentEvent[] = [];
  let seq = 1;

  seeds.forEach((s, i) => {
    const id = `c0000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`;
    const created = iso(-20 + i);
    const ws = workspaces.find((w) => w.id === s.ws)!;
    const item: ContentItem = {
      id,
      workspace_id: s.ws,
      title: s.title,
      description: s.description ?? '',
      objective: s.objective ?? '',
      format: s.format,
      status: s.status,
      scheduled_date: s.scheduled_date,
      scheduled_time: s.scheduled_time ?? null,
      platforms: s.platforms ?? ws.default_platforms,
      script: s.script ?? '',
      copy: s.copy ?? '',
      hashtags: s.hashtags ?? '',
      assignee_id: s.assignee_id ?? null,
      created_by: P.editora,
      updated_by: P.editora,
      created_at: created,
      updated_at: created,
      approved_at: s.status === 'aprobado' || s.status === 'publicado' ? iso(-2) : null,
      approved_by: s.status === 'aprobado' || s.status === 'publicado' ? (s.ws === WS_NUSAL ? P.clienteNusal : P.clienteYandai) : null,
      published_at: s.status === 'publicado' ? iso(-1) : null,
    };
    content.push(item);
    events.push({ id: seq++, content_id: id, workspace_id: s.ws, actor_id: P.editora, action: 'created', changes: { title: s.title, status: 'idea', format: s.format }, internal: false, created_at: created });
    if (s.status !== 'idea') {
      events.push({ id: seq++, content_id: id, workspace_id: s.ws, actor_id: P.editora, action: 'status_changed', changes: { from: 'idea', to: s.status }, internal: false, created_at: iso(-3 + (i % 3)) });
    }
    for (let n = 0; n < (s.images ?? 0); n++) {
      const tall = s.format === 'reel' || s.format === 'historia';
      assets.push({
        id: `f0000000-0000-4000-8000-${String(i * 10 + n + 1).padStart(12, '0')}`,
        content_id: id,
        workspace_id: s.ws,
        kind: 'file',
        label: `${s.format === 'carrusel' ? `Diapositiva ${n + 1}` : 'Pieza final'} (ejemplo).svg`,
        url: null,
        storage_path: `demo:${placeholderImage(s.title, ws.color, tall, n + 1)}`,
        mime_type: 'image/svg+xml',
        size_bytes: 2048,
        position: n,
        created_by: P.editora,
        created_at: created,
      });
    }
  });

  const byTitle = (t: string) => content.find((c) => c.title === t)!;
  const reel = byTitle('3 mitos del desayuno');
  const carrusel = byTitle('Carrusel: cómo leer una etiqueta');
  const facial = byTitle('Antes y después: tratamiento facial');

  assets.push({
    id: 'f0000000-0000-4000-8000-000000000999', content_id: reel.id, workspace_id: reel.workspace_id, kind: 'link',
    label: 'Música de referencia', url: 'https://example.com/musica-referencia', storage_path: null, mime_type: null,
    size_bytes: null, position: 5, created_by: P.editora, created_at: iso(-2),
  });

  const addComment = (c: ContentItem, author: string, body: string, internal = false, kind: Comment['kind'] = 'comment', at = iso(-1, 12)) => {
    comments.push({ id: `m${seq}`, content_id: c.id, workspace_id: c.workspace_id, author_id: author, body, internal, kind, created_at: at });
    events.push({ id: seq++, content_id: c.id, workspace_id: c.workspace_id, actor_id: author, action: 'comment_added', changes: { excerpt: body.slice(0, 160), kind, internal }, internal, created_at: at });
  };
  addComment(reel, P.editora, 'Subtítulos revisados. Falta confirmar la música con el cliente.', true, 'comment', iso(-1, 9));
  addComment(reel, P.editora, 'Os dejamos el montaje para revisar. ¿Os encaja el gancho del principio?', false, 'comment', iso(-1, 10));
  addComment(carrusel, P.clienteNusal, 'La diapositiva 3 tiene demasiado texto. ¿Podemos dividirla en dos?', false, 'changes_request', iso(-1, 17));
  addComment(facial, P.editora, 'Pendiente: confirmar que el consentimiento está firmado antes de publicar.', true, 'comment', iso(0, 9));

  return {
    version: DEMO_VERSION,
    userId: null,
    profiles,
    workspaces,
    members,
    invitations,
    content,
    assets,
    comments,
    events,
    seq,
  };
}
