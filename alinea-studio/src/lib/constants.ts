import type { ContentFormat, ContentStatus, Platform, WorkspaceRole } from './types';

export const STATUSES: ContentStatus[] = ['idea', 'produccion', 'revision', 'cambios', 'aprobado', 'publicado'];

export const STATUS_LABEL: Record<ContentStatus, string> = {
  idea: 'Idea',
  produccion: 'Producción',
  revision: 'Revisión',
  cambios: 'Cambios',
  aprobado: 'Aprobado',
  publicado: 'Publicado',
};

/** Cómo lo ve el cliente */
export const STATUS_LABEL_CLIENT: Record<ContentStatus, string> = {
  idea: 'Idea',
  produccion: 'En producción',
  revision: 'Pendiente de tu revisión',
  cambios: 'Aplicando tus cambios',
  aprobado: 'Aprobado',
  publicado: 'Publicado',
};

export const STATUS_HINT: Record<ContentStatus, string> = {
  idea: 'Propuesta sin desarrollar',
  produccion: 'Guion, grabación o diseño en marcha',
  revision: 'Esperando el visto bueno del cliente',
  cambios: 'El cliente ha pedido ajustes',
  aprobado: 'Listo para programar',
  publicado: 'Ya está en redes',
};

/** Lo que puede ver el cliente */
export const CLIENT_VISIBLE: ContentStatus[] = ['revision', 'cambios', 'aprobado', 'publicado'];

export const FORMATS: ContentFormat[] = ['reel', 'carrusel', 'historia', 'publicacion'];

export const FORMAT_LABEL: Record<ContentFormat, string> = {
  reel: 'Reel',
  carrusel: 'Carrusel',
  historia: 'Historia',
  publicacion: 'Publicación',
};

/** Proporción de la vista previa (ancho / alto) */
export const FORMAT_RATIO: Record<ContentFormat, string> = {
  reel: '9 / 16',
  historia: '9 / 16',
  carrusel: '4 / 5',
  publicacion: '4 / 5',
};

export const PLATFORMS: Platform[] = ['instagram', 'facebook', 'tiktok', 'linkedin', 'youtube', 'gbp', 'pinterest', 'threads', 'x'];

export const PLATFORM_LABEL: Record<Platform, string> = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  linkedin: 'LinkedIn',
  youtube: 'YouTube',
  gbp: 'Google Business',
  pinterest: 'Pinterest',
  threads: 'Threads',
  x: 'X',
};

export const ROLES: WorkspaceRole[] = ['manager', 'editor', 'client_approver', 'client_viewer'];

export const ROLE_LABEL: Record<WorkspaceRole, string> = {
  manager: 'Dirección de cuenta',
  editor: 'Equipo de producción',
  client_approver: 'Cliente · aprueba',
  client_viewer: 'Cliente · solo comenta',
};

export const ROLE_HINT: Record<WorkspaceRole, string> = {
  manager: 'Todo en este espacio: crear, editar, borrar, aprobar y gestionar el equipo.',
  editor: 'Crea y edita contenido, sube materiales y comenta. No aprueba ni borra.',
  client_approver: 'Ve lo que está listo para revisar, comenta y aprueba o pide cambios.',
  client_viewer: 'Ve lo que está listo para revisar y comenta. No aprueba.',
};

export const OBJECTIVE_SUGGESTIONS = [
  'Notoriedad',
  'Interacción',
  'Captar clientes',
  'Educar',
  'Confianza y prueba social',
  'Vender un servicio',
  'Comunidad',
  'Tráfico a la web',
];

export const WEEKDAYS_SHORT = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
export const WEEKDAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

export const WORKSPACE_COLORS = ['#2F7D5B', '#B4547C', '#2F62D8', '#C2652A', '#6B4FBB', '#0F7C8C', '#8A6D1F', '#3E4A5C'];

/** Caducidad de los enlaces temporales a archivos (segundos) */
export const SIGNED_URL_PREVIEW_TTL = 60 * 60; // 1 h para ver en la app
export const SHARE_TTL_OPTIONS = [
  { seconds: 60 * 60, label: '1 hora' },
  { seconds: 60 * 60 * 24, label: '24 horas' },
  { seconds: 60 * 60 * 24 * 7, label: '7 días' },
];
