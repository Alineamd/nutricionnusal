export type ContentFormat = 'reel' | 'carrusel' | 'historia' | 'publicacion';
export type ContentStatus = 'idea' | 'produccion' | 'revision' | 'cambios' | 'aprobado' | 'publicado';
export type WorkspaceRole = 'manager' | 'editor' | 'client_approver' | 'client_viewer';
export type Platform =
  | 'instagram' | 'facebook' | 'tiktok' | 'linkedin' | 'youtube' | 'gbp' | 'pinterest' | 'threads' | 'x';

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  is_admin: boolean;
  created_at: string;
}

export interface Workspace {
  id: string;
  slug: string;
  name: string;
  sector: string;
  color: string;
  publishing_days: number[];
  default_platforms: Platform[];
  archived: boolean;
  created_at: string;
}

export interface Membership {
  workspace_id: string;
  user_id: string;
  role: WorkspaceRole;
  created_at: string;
}

export interface Member extends Membership {
  profile: Profile | null;
}

export interface Invitation {
  id: string;
  workspace_id: string;
  email: string;
  role: WorkspaceRole;
  created_at: string;
  accepted_at: string | null;
}

export interface Me {
  profile: Profile;
  memberships: Membership[];
}

export interface ContentItem {
  id: string;
  workspace_id: string;
  title: string;
  description: string;
  objective: string;
  format: ContentFormat;
  status: ContentStatus;
  scheduled_date: string | null; // yyyy-MM-dd
  scheduled_time: string | null; // HH:mm[:ss]
  platforms: Platform[];
  script: string;
  copy: string;
  hashtags: string;
  assignee_id: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  approved_at: string | null;
  approved_by: string | null;
  published_at: string | null;
}

/** Contenido en listados: con portada y número de comentarios */
export interface ContentListItem extends ContentItem {
  cover: { storage_path: string; mime_type: string | null } | null;
  asset_count: number;
  comment_count: number;
}

export type ContentInput = Partial<
  Pick<
    ContentItem,
    | 'title' | 'description' | 'objective' | 'format' | 'status' | 'scheduled_date' | 'scheduled_time'
    | 'platforms' | 'script' | 'copy' | 'hashtags' | 'assignee_id'
  >
>;

export interface Asset {
  id: string;
  content_id: string;
  workspace_id: string;
  kind: 'file' | 'link';
  label: string;
  url: string | null;
  storage_path: string | null;
  mime_type: string | null;
  size_bytes: number | null;
  position: number;
  created_by: string | null;
  created_at: string;
}

export interface Comment {
  id: string;
  content_id: string;
  workspace_id: string;
  author_id: string | null;
  body: string;
  internal: boolean;
  kind: 'comment' | 'approval' | 'changes_request';
  created_at: string;
}

export type EventAction =
  | 'created' | 'updated' | 'status_changed' | 'deleted' | 'asset_added' | 'asset_removed' | 'comment_added';

export interface ContentEvent {
  id: number;
  content_id: string | null;
  workspace_id: string;
  actor_id: string | null;
  action: EventAction;
  changes: Record<string, unknown>;
  internal: boolean;
  created_at: string;
  content_title?: string | null;
}
