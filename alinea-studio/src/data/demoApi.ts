import type { Api, ChangeTable, WorkspaceInput } from './api';
import { buildSeed, DEMO_VERSION, type DemoDb } from './demoSeed';
import type {
  Asset, Comment, ContentEvent, ContentInput, ContentItem, ContentListItem, ContentStatus,
} from '@/lib/types';
import {
  canApprove, canDelete, canManageTeam, canView, canWriteInternal, checkMove, isAgency, isManager, type Access,
} from '@/lib/permissions';
import { MAX_UPLOAD_MB } from '@/lib/config';

/**
 * Modo demostración: imita el servidor (permisos, estados, historial) con datos
 * guardados en localStorage. Sirve para enseñar la app sin configurar Supabase.
 */
const KEY = 'alinea-studio-demo';
const ERR = (message: string, code = '42501') => Object.assign(new Error(message), { code });

const blobUrls = new Map<string, string>();

function load(): DemoDb {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const db = JSON.parse(raw) as DemoDb;
      if (db.version === DEMO_VERSION) return db;
    }
  } catch {
    /* datos corruptos: se regeneran */
  }
  return buildSeed();
}

export function resetDemo() {
  localStorage.removeItem(KEY);
}

export function createDemoApi(): Api {
  let db = load();
  const authListeners = new Set<(uid: string | null, event?: string) => void>();
  const changeListeners = new Set<(t: ChangeTable) => void>();

  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(db));
    } catch {
      /* sin espacio: se mantiene en memoria */
    }
  };
  const emit = (t: ChangeTable) => changeListeners.forEach((cb) => cb(t));
  const wait = () => new Promise((r) => setTimeout(r, 80));
  const now = () => new Date().toISOString();
  const uid = () => db.userId;

  const me = () => db.profiles.find((p) => p.id === db.userId) ?? null;
  const access = (wsId: string): Access => ({
    isAdmin: !!me()?.is_admin,
    role: db.members.find((m) => m.workspace_id === wsId && m.user_id === db.userId)?.role ?? null,
  });
  const requireUser = () => {
    if (!db.userId) throw ERR('Sesión no válida');
  };
  const visible = (c: ContentItem) => canView(access(c.workspace_id), c.status);
  const findContent = (id: string) => {
    const c = db.content.find((x) => x.id === id);
    if (!c || !visible(c)) throw ERR('Contenido no encontrado', 'P0002');
    return c;
  };
  const log = (e: Omit<ContentEvent, 'id' | 'created_at' | 'actor_id'> & { actor_id?: string | null }) => {
    db.events.push({ actor_id: uid(), ...e, id: db.seq++, created_at: now() });
  };

  const TRACKED: (keyof ContentItem)[] = [
    'title', 'description', 'objective', 'format', 'scheduled_date', 'scheduled_time', 'platforms', 'script', 'copy', 'hashtags', 'assignee_id',
  ];
  const APPROVAL_FIELDS: (keyof ContentItem)[] = ['title', 'description', 'objective', 'format', 'script', 'copy', 'hashtags'];

  function applyStatus(c: ContentItem, to: ContentStatus, reason?: string) {
    const from = c.status;
    if (from === to) return;
    c.status = to;
    if (to === 'aprobado') {
      c.approved_at = now();
      c.approved_by = uid();
    } else if (to !== 'publicado') {
      c.approved_at = null;
      c.approved_by = null;
    }
    c.published_at = to === 'publicado' ? now() : null;
    log({ content_id: c.id, workspace_id: c.workspace_id, action: 'status_changed', changes: reason ? { from, to, reason } : { from, to }, internal: false });
  }

  function backToReview(c: ContentItem, reason: string) {
    if (c.status === 'aprobado') applyStatus(c, 'revision', reason);
  }

  const api: Api = {
    mode: 'demo',

    async currentUserId() {
      return db.userId;
    },
    onAuthChange(cb) {
      authListeners.add(cb);
      return () => authListeners.delete(cb);
    },
    /** En demo, "email" es el id de la persona elegida */
    async signInWithPassword(personId) {
      await wait();
      if (!db.profiles.some((p) => p.id === personId)) throw ERR('Persona de ejemplo no encontrada', '22023');
      db.userId = personId;
      save();
      authListeners.forEach((cb) => cb(personId, 'SIGNED_IN'));
    },
    async sendMagicLink() {
      throw ERR('En el modo demostración no se envían correos.', '22023');
    },
    async sendPasswordReset() {
      throw ERR('En el modo demostración no se envían correos.', '22023');
    },
    async updatePassword() {
      /* no aplica */
    },
    async signOut() {
      db.userId = null;
      save();
      authListeners.forEach((cb) => cb(null, 'SIGNED_OUT'));
    },

    async getMe() {
      await wait();
      const profile = me();
      if (!profile) return null;
      return { profile, memberships: db.members.filter((m) => m.user_id === profile.id) };
    },
    async updateMyName(name) {
      const p = me();
      if (p) p.full_name = name.trim();
      save();
    },
    async listWorkspaces() {
      await wait();
      return db.workspaces
        .filter((w) => access(w.id).isAdmin || access(w.id).role !== null)
        .sort((a, b) => a.name.localeCompare(b.name, 'es'));
    },
    async createWorkspace(input: WorkspaceInput) {
      requireUser();
      if (!me()?.is_admin) throw ERR('Solo administración puede crear espacios.');
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(input.slug)) throw ERR('La dirección solo admite minúsculas, números y guiones.', '22023');
      if (db.workspaces.some((w) => w.slug === input.slug)) throw ERR('Ya existe un espacio con esa dirección. Elige otra.', '22023');
      const ws = { ...input, id: crypto.randomUUID(), archived: false, created_at: now() };
      db.workspaces.push(ws);
      save();
      return ws;
    },
    async updateWorkspace(id, patch) {
      if (!isManager(access(id))) throw ERR('No tienes permiso para cambiar este espacio.');
      const ws = db.workspaces.find((w) => w.id === id);
      if (ws) Object.assign(ws, patch);
      save();
    },

    async listProfiles() {
      const mine = new Set(db.members.filter((m) => m.user_id === uid()).map((m) => m.workspace_id));
      const isAdmin = !!me()?.is_admin;
      return db.profiles.filter(
        (p) => isAdmin || p.id === uid() || p.is_admin || db.members.some((m) => m.user_id === p.id && mine.has(m.workspace_id)),
      );
    },
    async listMemberships() {
      const isAdmin = !!me()?.is_admin;
      return db.members.filter((m) => isAdmin || access(m.workspace_id).role !== null);
    },
    async listMembers(workspaceId) {
      await wait();
      return db.members
        .filter((m) => m.workspace_id === workspaceId)
        .map((m) => ({ ...m, profile: db.profiles.find((p) => p.id === m.user_id) ?? null }));
    },
    async listInvitations(workspaceId) {
      if (!canManageTeam(access(workspaceId))) return [];
      return db.invitations.filter((i) => i.workspace_id === workspaceId && !i.accepted_at);
    },
    async invite(workspaceId, email, role) {
      if (!canManageTeam(access(workspaceId))) throw ERR('No tienes permiso para invitar en este espacio.');
      const clean = email.trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) throw ERR('Escribe un correo válido.', '22023');
      const existing = db.profiles.find((p) => p.email === clean);
      db.invitations = db.invitations.filter((i) => !(i.workspace_id === workspaceId && i.email === clean));
      db.invitations.push({
        id: crypto.randomUUID(), workspace_id: workspaceId, email: clean, role, created_at: now(),
        accepted_at: existing ? now() : null,
      });
      if (existing) {
        db.members = db.members.filter((m) => !(m.workspace_id === workspaceId && m.user_id === existing.id));
        db.members.push({ workspace_id: workspaceId, user_id: existing.id, role, created_at: now() });
      }
      save();
      return { immediate: !!existing };
    },
    async cancelInvitation(id) {
      const inv = db.invitations.find((i) => i.id === id);
      if (inv && !canManageTeam(access(inv.workspace_id))) throw ERR('No tienes permiso.');
      db.invitations = db.invitations.filter((i) => i.id !== id);
      save();
    },
    async setMemberRole(workspaceId, userId, role) {
      if (!canManageTeam(access(workspaceId))) throw ERR('No tienes permiso.');
      const m = db.members.find((x) => x.workspace_id === workspaceId && x.user_id === userId);
      if (m) m.role = role;
      save();
    },
    async removeMember(workspaceId, userId) {
      if (!canManageTeam(access(workspaceId))) throw ERR('No tienes permiso.');
      db.members = db.members.filter((m) => !(m.workspace_id === workspaceId && m.user_id === userId));
      save();
    },
    async setAdmin(userId, value) {
      if (!me()?.is_admin) throw ERR('Solo la administración puede cambiar este permiso');
      if (!value && db.profiles.filter((p) => p.is_admin && p.id !== userId).length === 0) {
        throw ERR('Debe quedar al menos una persona con administración', '55000');
      }
      const p = db.profiles.find((x) => x.id === userId);
      if (p) p.is_admin = value;
      save();
    },

    async listContent(workspaceIds) {
      await wait();
      return db.content
        .filter((c) => (!workspaceIds || workspaceIds.includes(c.workspace_id)) && visible(c))
        .map((c): ContentListItem => {
          const own = db.assets.filter((a) => a.content_id === c.id).sort((a, b) => a.position - b.position);
          const cover = own.find((a) => a.kind === 'file' && /^(image|video)\//.test(a.mime_type ?? ''));
          const agency = isAgency(access(c.workspace_id));
          return {
            ...c,
            cover: cover ? { storage_path: cover.storage_path!, mime_type: cover.mime_type } : null,
            asset_count: own.length,
            comment_count: db.comments.filter((m) => m.content_id === c.id && (agency || !m.internal)).length,
          };
        })
        .sort((a, b) => (a.scheduled_date ?? '9999').localeCompare(b.scheduled_date ?? '9999') || a.created_at.localeCompare(b.created_at));
    },
    async getContent(id) {
      await wait();
      const c = db.content.find((x) => x.id === id);
      return c && visible(c) ? { ...c } : null;
    },
    async createContent(workspaceId, input) {
      requireUser();
      const a = access(workspaceId);
      if (!isAgency(a)) throw ERR('No tienes permiso para crear contenido aquí.');
      const status = input.status ?? 'idea';
      if ((status === 'aprobado' || status === 'publicado') && !isManager(a)) {
        throw ERR('Solo la dirección de la cuenta puede crear contenido ya aprobado o publicado');
      }
      const ws = db.workspaces.find((w) => w.id === workspaceId)!;
      const item: ContentItem = {
        id: crypto.randomUUID(), workspace_id: workspaceId, title: input.title.trim(), description: input.description ?? '',
        objective: input.objective ?? '', format: input.format ?? 'publicacion', status, scheduled_date: input.scheduled_date ?? null,
        scheduled_time: input.scheduled_time ?? null, platforms: input.platforms ?? ws.default_platforms, script: input.script ?? '',
        copy: input.copy ?? '', hashtags: input.hashtags ?? '', assignee_id: input.assignee_id ?? null, created_by: uid(),
        updated_by: uid(), created_at: now(), updated_at: now(), approved_at: null, approved_by: null, published_at: null,
      };
      db.content.push(item);
      log({ content_id: item.id, workspace_id: workspaceId, action: 'created', changes: { title: item.title, status, format: item.format }, internal: false });
      save();
      emit('content_items');
      return item;
    },
    async updateContent(id, patch: ContentInput) {
      requireUser();
      const c = findContent(id);
      const a = access(c.workspace_id);
      if (!isAgency(a)) throw ERR('No tienes permiso para editar este contenido.');
      if (patch.title !== undefined && !patch.title.trim()) throw ERR('El título no puede quedar vacío.', '22023');
      const targetStatus = patch.status ?? c.status;
      const before = { ...c };
      const { status: _s, ...fields } = patch;
      Object.assign(c, fields);

      const changes: Record<string, unknown> = {};
      for (const f of TRACKED) {
        if (JSON.stringify(before[f]) !== JSON.stringify(c[f])) changes[f] = { from: before[f], to: c[f] };
      }
      if (Object.keys(changes).length) log({ content_id: c.id, workspace_id: c.workspace_id, action: 'updated', changes, internal: false });

      const touchedApproved = APPROVAL_FIELDS.some((f) => JSON.stringify(before[f]) !== JSON.stringify(c[f]));
      if (before.status === 'aprobado' && targetStatus === 'aprobado' && touchedApproved) {
        applyStatus(c, 'revision', 'Se modificó después de aprobarse: necesita una nueva revisión');
      } else if (targetStatus !== before.status) {
        const why = checkMove(a, before.status, targetStatus);
        if (why) {
          Object.assign(c, before);
          throw ERR(why);
        }
        applyStatus(c, targetStatus);
      }
      c.updated_at = now();
      c.updated_by = uid();
      save();
      emit('content_items');
      return { ...c };
    },
    async deleteContent(id) {
      const c = findContent(id);
      if (!canDelete(access(c.workspace_id))) throw ERR('Solo la dirección de la cuenta puede borrar contenido.');
      db.content = db.content.filter((x) => x.id !== id);
      db.assets = db.assets.filter((x) => x.content_id !== id);
      db.comments = db.comments.filter((x) => x.content_id !== id);
      db.events = db.events.filter((x) => x.content_id !== id);
      log({ content_id: null, workspace_id: c.workspace_id, action: 'deleted', changes: { title: c.title }, internal: true });
      save();
      emit('content_items');
    },
    async reviewContent(id, decision, comment) {
      requireUser();
      const c = findContent(id);
      if (!canApprove(access(c.workspace_id))) throw ERR('No tienes permiso para aprobar o pedir cambios');
      if (c.status !== 'revision') throw ERR('Este contenido ya no está pendiente de revisión', '55000');
      const text = (comment ?? '').trim();
      if (decision === 'cambios' && !text) throw ERR('Explica qué cambios necesitas', '22023');
      applyStatus(c, decision);
      const body = text || 'Aprobado';
      const kind = decision === 'aprobado' ? 'approval' : 'changes_request';
      db.comments.push({ id: crypto.randomUUID(), content_id: id, workspace_id: c.workspace_id, author_id: uid(), body, internal: false, kind, created_at: now() });
      log({ content_id: id, workspace_id: c.workspace_id, action: 'comment_added', changes: { excerpt: body.slice(0, 160), kind, internal: false }, internal: false });
      save();
      emit('content_items');
      emit('comments');
    },

    async listAssets(contentId) {
      findContent(contentId);
      return db.assets.filter((a) => a.content_id === contentId).sort((a, b) => a.position - b.position);
    },
    async listAssetsFor(contentIds) {
      return db.assets
        .filter((a) => contentIds.includes(a.content_id))
        .filter((a) => {
          const c = db.content.find((x) => x.id === a.content_id);
          return !!c && visible(c);
        })
        .sort((a, b) => a.position - b.position);
    },
    async uploadFile(content, file) {
      const c = findContent(content.id);
      if (!isAgency(access(c.workspace_id))) throw ERR('No tienes permiso para subir archivos.');
      if (!/^(image|video|audio)\/|^application\/pdf$/.test(file.type)) {
        throw ERR('Ese tipo de archivo no está permitido (imágenes, vídeos, audio o PDF).', '22023');
      }
      if (file.size > MAX_UPLOAD_MB * 1024 * 1024) throw ERR(`El archivo supera ${MAX_UPLOAD_MB} MB.`, '22023');
      const id = crypto.randomUUID();
      let path: string;
      if (file.size < 1_500_000) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result));
          r.onerror = () => reject(r.error);
          r.readAsDataURL(file);
        });
        path = `demo:${dataUrl}`;
      } else {
        blobUrls.set(id, URL.createObjectURL(file));
        path = `demo-blob:${id}`;
      }
      const asset: Asset = {
        id, content_id: c.id, workspace_id: c.workspace_id, kind: 'file', label: file.name, url: null, storage_path: path,
        mime_type: file.type, size_bytes: file.size, position: db.assets.filter((a) => a.content_id === c.id).length,
        created_by: uid(), created_at: now(),
      };
      db.assets.push(asset);
      log({ content_id: c.id, workspace_id: c.workspace_id, action: 'asset_added', changes: { kind: 'file', label: file.name }, internal: false });
      backToReview(c, 'Se cambiaron los materiales después de aprobarse: necesita una nueva revisión');
      save();
      emit('content_assets');
      return asset;
    },
    async addLink(content, url, label) {
      const c = findContent(content.id);
      if (!isAgency(access(c.workspace_id))) throw ERR('No tienes permiso para añadir enlaces.');
      if (!/^https?:\/\//i.test(url.trim())) throw ERR('El enlace debe empezar por https://', '22023');
      const asset: Asset = {
        id: crypto.randomUUID(), content_id: c.id, workspace_id: c.workspace_id, kind: 'link', label: label.trim(), url: url.trim(),
        storage_path: null, mime_type: null, size_bytes: null, position: db.assets.filter((a) => a.content_id === c.id).length,
        created_by: uid(), created_at: now(),
      };
      db.assets.push(asset);
      log({ content_id: c.id, workspace_id: c.workspace_id, action: 'asset_added', changes: { kind: 'link', label: label || url }, internal: false });
      backToReview(c, 'Se cambiaron los materiales después de aprobarse: necesita una nueva revisión');
      save();
      emit('content_assets');
      return asset;
    },
    async reorderAssets(contentId, orderedIds) {
      const c = findContent(contentId);
      if (!isAgency(access(c.workspace_id))) throw ERR('No tienes permiso.');
      orderedIds.forEach((id, i) => {
        const a = db.assets.find((x) => x.id === id);
        if (a) a.position = i;
      });
      save();
      emit('content_assets');
    },
    async removeAsset(asset) {
      const c = findContent(asset.content_id);
      if (!isAgency(access(c.workspace_id))) throw ERR('No tienes permiso.');
      db.assets = db.assets.filter((a) => a.id !== asset.id);
      log({ content_id: c.id, workspace_id: c.workspace_id, action: 'asset_removed', changes: { kind: asset.kind, label: asset.label || asset.url }, internal: false });
      backToReview(c, 'Se cambiaron los materiales después de aprobarse: necesita una nueva revisión');
      save();
      emit('content_assets');
    },
    async signedUrl(path) {
      if (path.startsWith('demo:')) return path.slice(5);
      if (path.startsWith('demo-blob:')) {
        const url = blobUrls.get(path.slice(10));
        if (url) return url;
      }
      throw ERR('El archivo de ejemplo ya no está disponible (se pierde al recargar la demo).', 'P0002');
    },
    async signedUrls(paths, ttl) {
      const out: Record<string, string> = {};
      for (const p of paths) {
        try {
          out[p] = await api.signedUrl(p, ttl);
        } catch {
          /* se omite */
        }
      }
      return out;
    },

    async listComments(contentId) {
      const c = findContent(contentId);
      const agency = canWriteInternal(access(c.workspace_id));
      return db.comments
        .filter((m) => m.content_id === contentId && (agency || !m.internal))
        .sort((a, b) => a.created_at.localeCompare(b.created_at));
    },
    async addComment(contentId, body, internal) {
      requireUser();
      const c = findContent(contentId);
      if (internal && !canWriteInternal(access(c.workspace_id))) throw ERR('No puedes escribir notas internas.');
      const text = body.trim();
      if (!text) throw ERR('Escribe un comentario.', '22023');
      const m: Comment = { id: crypto.randomUUID(), content_id: contentId, workspace_id: c.workspace_id, author_id: uid(), body: text, internal, kind: 'comment', created_at: now() };
      db.comments.push(m);
      log({ content_id: contentId, workspace_id: c.workspace_id, action: 'comment_added', changes: { excerpt: text.slice(0, 160), kind: 'comment', internal }, internal });
      save();
      emit('comments');
    },
    async deleteComment(id) {
      const m = db.comments.find((x) => x.id === id);
      if (!m) return;
      const own = m.author_id === uid() && m.kind === 'comment';
      if (!own && !isManager(access(m.workspace_id))) throw ERR('No puedes borrar este comentario.');
      db.comments = db.comments.filter((x) => x.id !== id);
      save();
      emit('comments');
    },
    async listEvents(contentId) {
      const c = findContent(contentId);
      const agency = isAgency(access(c.workspace_id));
      return db.events
        .filter((e) => e.content_id === contentId && (agency || !e.internal))
        .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id);
    },
    async listActivity(workspaceIds, limit) {
      return db.events
        .filter((e) => !workspaceIds || workspaceIds.includes(e.workspace_id))
        .filter((e) => {
          const a = access(e.workspace_id);
          if (isAgency(a)) return true;
          const c = e.content_id ? db.content.find((x) => x.id === e.content_id) : null;
          return !!c && !e.internal && visible(c);
        })
        .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)
        .slice(0, limit)
        .map((e) => ({
          ...e,
          content_title: db.content.find((c) => c.id === e.content_id)?.title ?? ((e.changes as { title?: string }).title ?? null),
        }));
    },
    subscribe(cb) {
      changeListeners.add(cb);
      return () => changeListeners.delete(cb);
    },
  };
  return api;
}

