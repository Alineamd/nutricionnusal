import type {
  Asset, Comment, ContentEvent, ContentInput, ContentItem, ContentListItem, Invitation, Me, Member,
  Membership, Profile, Workspace, WorkspaceRole,
} from '@/lib/types';

export type ChangeTable = 'content_items' | 'comments' | 'content_assets';

export interface WorkspaceInput {
  name: string;
  slug: string;
  sector: string;
  color: string;
  publishing_days: number[];
  default_platforms: Workspace['default_platforms'];
  archived?: boolean;
}

/** Operaciones de la app. Hay dos implementaciones: Supabase y demostración local. */
export interface Api {
  readonly mode: 'supabase' | 'demo';

  // Sesión
  currentUserId(): Promise<string | null>;
  onAuthChange(cb: (userId: string | null, event?: string) => void): () => void;
  signInWithPassword(email: string, password: string): Promise<void>;
  sendMagicLink(email: string): Promise<void>;
  sendPasswordReset(email: string): Promise<void>;
  updatePassword(password: string): Promise<void>;
  signOut(): Promise<void>;

  // Perfil y espacios
  getMe(): Promise<Me | null>;
  updateMyName(name: string): Promise<void>;
  listWorkspaces(): Promise<Workspace[]>;
  createWorkspace(input: WorkspaceInput): Promise<Workspace>;
  updateWorkspace(id: string, patch: Partial<WorkspaceInput>): Promise<void>;

  // Equipo y permisos
  listProfiles(): Promise<Profile[]>;
  listMemberships(): Promise<Membership[]>;
  listMembers(workspaceId: string): Promise<Member[]>;
  listInvitations(workspaceId: string): Promise<Invitation[]>;
  invite(workspaceId: string, email: string, role: WorkspaceRole): Promise<{ immediate: boolean }>;
  cancelInvitation(id: string): Promise<void>;
  setMemberRole(workspaceId: string, userId: string, role: WorkspaceRole): Promise<void>;
  removeMember(workspaceId: string, userId: string): Promise<void>;
  setAdmin(userId: string, value: boolean): Promise<void>;

  // Contenido
  listContent(workspaceIds?: string[]): Promise<ContentListItem[]>;
  getContent(id: string): Promise<ContentItem | null>;
  createContent(workspaceId: string, input: ContentInput & { title: string }): Promise<ContentItem>;
  updateContent(id: string, patch: ContentInput): Promise<ContentItem>;
  deleteContent(id: string): Promise<void>;
  reviewContent(id: string, decision: 'aprobado' | 'cambios', comment?: string): Promise<void>;

  // Archivos y enlaces
  listAssets(contentId: string): Promise<Asset[]>;
  listAssetsFor(contentIds: string[]): Promise<Asset[]>;
  uploadFile(content: Pick<ContentItem, 'id' | 'workspace_id'>, file: File): Promise<Asset>;
  addLink(content: Pick<ContentItem, 'id' | 'workspace_id'>, url: string, label: string): Promise<Asset>;
  reorderAssets(contentId: string, orderedIds: string[]): Promise<void>;
  removeAsset(asset: Asset): Promise<void>;
  /** Enlace temporal a un archivo privado */
  signedUrl(path: string, expiresIn: number, download?: string): Promise<string>;
  signedUrls(paths: string[], expiresIn: number): Promise<Record<string, string>>;

  // Conversación e historial
  listComments(contentId: string): Promise<Comment[]>;
  addComment(contentId: string, body: string, internal: boolean): Promise<void>;
  deleteComment(id: string): Promise<void>;
  listEvents(contentId: string): Promise<ContentEvent[]>;
  listActivity(workspaceIds: string[] | undefined, limit: number): Promise<ContentEvent[]>;

  /** Cambios en tiempo real (otra persona aprueba, comenta…) */
  subscribe(cb: (table: ChangeTable) => void): () => void;
}
