import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Api, ChangeTable, WorkspaceInput } from './api';
import type {
  Asset, Comment, ContentEvent, ContentInput, ContentItem, ContentListItem, Invitation, Me, Member,
  Membership, Profile, Workspace,
} from '@/lib/types';
import { MAX_UPLOAD_MB, MEDIA_BUCKET, SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/config';
import { safeFileName } from '@/lib/text';

type Row = Record<string, unknown>;

function check<T>(res: { data: T; error: unknown }): T {
  if (res.error) throw res.error;
  return res.data;
}

/** Para respuestas de Auth: solo interesa si hubo error */
function ensureOk(res: { error: unknown }): void {
  if (res.error) throw res.error;
}

const CONTENT_COLUMNS =
  'id, workspace_id, title, description, objective, format, status, scheduled_date, scheduled_time, platforms, script, copy, hashtags, assignee_id, created_by, updated_by, created_at, updated_at, approved_at, approved_by, published_at';

function toListItem(row: Row): ContentListItem {
  const assets = ((row.content_assets as Row[] | null) ?? [])
    .slice()
    .sort((a, b) => Number(a.position) - Number(b.position));
  const files = assets.filter((a) => a.kind === 'file');
  const cover = files.find((a) => /^(image|video)\//.test(String(a.mime_type ?? ''))) ?? null;
  const commentAgg = (row.comments as { count: number }[] | null) ?? [];
  const { content_assets: _a, comments: _c, ...rest } = row;
  return {
    ...(rest as unknown as ContentItem),
    cover: cover ? { storage_path: String(cover.storage_path), mime_type: (cover.mime_type as string) ?? null } : null,
    asset_count: assets.length,
    comment_count: commentAgg[0]?.count ?? 0,
  };
}

export function createSupabaseApi(): Api {
  const sb: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
  });
  const storage = () => sb.storage.from(MEDIA_BUCKET);

  const api: Api = {
    mode: 'supabase',

    // ------------------------------------------------------------------ sesión
    async currentUserId() {
      const { data } = await sb.auth.getSession();
      return data.session?.user.id ?? null;
    },
    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange((event, session) => cb(session?.user.id ?? null, event));
      return () => data.subscription.unsubscribe();
    },
    async signInWithPassword(email, password) {
      ensureOk(await sb.auth.signInWithPassword({ email: email.trim().toLowerCase(), password }));
    },
    async sendMagicLink(email) {
      check(
        await sb.auth.signInWithOtp({
          email: email.trim().toLowerCase(),
          options: { emailRedirectTo: `${window.location.origin}/`, shouldCreateUser: true },
        }),
      );
    },
    async sendPasswordReset(email) {
      check(
        await sb.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
          redirectTo: `${window.location.origin}/acceso?modo=nueva-clave`,
        }),
      );
    },
    async updatePassword(password) {
      ensureOk(await sb.auth.updateUser({ password }));
    },
    async signOut() {
      await sb.auth.signOut();
    },

    // ------------------------------------------------------- perfil y espacios
    async getMe() {
      const { data: auth } = await sb.auth.getUser();
      const uid = auth.user?.id;
      if (!uid) return null;
      const profile = check(await sb.from('profiles').select('*').eq('id', uid).maybeSingle()) as Profile | null;
      if (!profile) return null;
      const memberships = check(await sb.from('workspace_members').select('*').eq('user_id', uid)) as Membership[];
      return { profile, memberships } satisfies Me;
    },
    async updateMyName(name) {
      const uid = await api.currentUserId();
      check(await sb.from('profiles').update({ full_name: name.trim() }).eq('id', uid ?? ''));
    },
    async listWorkspaces() {
      return check(await sb.from('workspaces').select('*').order('name')) as Workspace[];
    },
    async createWorkspace(input: WorkspaceInput) {
      const uid = await api.currentUserId();
      return check(
        await sb.from('workspaces').insert({ ...input, created_by: uid }).select('*').single(),
      ) as Workspace;
    },
    async updateWorkspace(id, patch) {
      check(await sb.from('workspaces').update(patch).eq('id', id));
    },

    // ------------------------------------------------------ equipo y permisos
    async listProfiles() {
      return check(await sb.from('profiles').select('*').order('full_name')) as Profile[];
    },
    async listMemberships() {
      return check(await sb.from('workspace_members').select('*')) as Membership[];
    },
    async listMembers(workspaceId) {
      const rows = check(
        await sb.from('workspace_members').select('*, profile:profiles(*)').eq('workspace_id', workspaceId),
      ) as Member[];
      return rows.sort((a, b) => (a.profile?.full_name ?? '').localeCompare(b.profile?.full_name ?? '', 'es'));
    },
    async listInvitations(workspaceId) {
      return check(
        await sb.from('invitations').select('*').eq('workspace_id', workspaceId).is('accepted_at', null).order('created_at'),
      ) as Invitation[];
    },
    async invite(workspaceId, email, role) {
      const clean = email.trim().toLowerCase();
      const row = check(
        await sb
          .from('invitations')
          .upsert({ workspace_id: workspaceId, email: clean, role, accepted_at: null }, { onConflict: 'workspace_id,email' })
          .select('accepted_at')
          .single(),
      ) as { accepted_at: string | null };
      return { immediate: !!row.accepted_at };
    },
    async cancelInvitation(id) {
      check(await sb.from('invitations').delete().eq('id', id));
    },
    async setMemberRole(workspaceId, userId, role) {
      check(await sb.from('workspace_members').update({ role }).eq('workspace_id', workspaceId).eq('user_id', userId));
    },
    async removeMember(workspaceId, userId) {
      check(await sb.from('workspace_members').delete().eq('workspace_id', workspaceId).eq('user_id', userId));
    },
    async setAdmin(userId, value) {
      check(await sb.rpc('set_user_admin', { p_user: userId, p_value: value }));
    },

    // ---------------------------------------------------------------- contenido
    async listContent(workspaceIds) {
      let q = sb
        .from('content_items')
        .select(`${CONTENT_COLUMNS}, content_assets(kind, storage_path, mime_type, position), comments(count)`)
        .order('scheduled_date', { ascending: true, nullsFirst: false })
        .order('created_at', { ascending: true });
      if (workspaceIds) q = q.in('workspace_id', workspaceIds);
      const rows = check(await q) as Row[];
      return rows.map(toListItem);
    },
    async getContent(id) {
      return check(await sb.from('content_items').select(CONTENT_COLUMNS).eq('id', id).maybeSingle()) as ContentItem | null;
    },
    async createContent(workspaceId, input) {
      return check(
        await sb.from('content_items').insert({ ...input, workspace_id: workspaceId }).select(CONTENT_COLUMNS).single(),
      ) as ContentItem;
    },
    async updateContent(id, patch: ContentInput) {
      return check(await sb.from('content_items').update(patch).eq('id', id).select(CONTENT_COLUMNS).single()) as ContentItem;
    },
    async deleteContent(id) {
      // Primero los archivos: sin el contenido, Storage ya no permitiría borrarlos
      const assets = await api.listAssets(id);
      const paths = assets.map((a) => a.storage_path).filter((p): p is string => !!p);
      if (paths.length) check(await storage().remove(paths));
      check(await sb.from('content_items').delete().eq('id', id));
    },
    async reviewContent(id, decision, comment) {
      check(await sb.rpc('review_content', { p_content_id: id, p_decision: decision, p_comment: comment ?? null }));
    },

    // ------------------------------------------------------ archivos y enlaces
    async listAssets(contentId) {
      return check(
        await sb.from('content_assets').select('*').eq('content_id', contentId).order('position').order('created_at'),
      ) as Asset[];
    },
    async listAssetsFor(contentIds) {
      if (!contentIds.length) return [];
      const out: Asset[] = [];
      for (let i = 0; i < contentIds.length; i += 100) {
        const chunk = contentIds.slice(i, i + 100);
        out.push(...(check(await sb.from('content_assets').select('*').in('content_id', chunk).order('position')) as Asset[]));
      }
      return out;
    },
    async uploadFile(content, file) {
      if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
        throw new Error(`El archivo supera ${MAX_UPLOAD_MB} MB. Súbelo comprimido o añade un enlace (Drive, WeTransfer…).`);
      }
      const path = `${content.workspace_id}/${content.id}/${crypto.randomUUID().slice(0, 8)}-${safeFileName(file.name)}`;
      check(await storage().upload(path, file, { contentType: file.type || undefined, upsert: false, cacheControl: '3600' }));
      const existing = await api.listAssets(content.id);
      const res = await sb
        .from('content_assets')
        .insert({
          content_id: content.id,
          workspace_id: content.workspace_id,
          kind: 'file',
          label: file.name.slice(0, 200),
          storage_path: path,
          mime_type: file.type || null,
          size_bytes: file.size,
          position: existing.length,
        })
        .select('*')
        .single();
      if (res.error) {
        await storage().remove([path]);
        throw res.error;
      }
      return res.data as Asset;
    },
    async addLink(content, url, label) {
      const existing = await api.listAssets(content.id);
      return check(
        await sb
          .from('content_assets')
          .insert({
            content_id: content.id,
            workspace_id: content.workspace_id,
            kind: 'link',
            url: url.trim(),
            label: label.trim().slice(0, 200),
            position: existing.length,
          })
          .select('*')
          .single(),
      ) as Asset;
    },
    async reorderAssets(_contentId, orderedIds) {
      await Promise.all(
        orderedIds.map(async (id, position) => check(await sb.from('content_assets').update({ position }).eq('id', id))),
      );
    },
    async removeAsset(asset) {
      if (asset.storage_path) check(await storage().remove([asset.storage_path]));
      check(await sb.from('content_assets').delete().eq('id', asset.id));
    },
    async signedUrl(path, expiresIn, download) {
      const res = check(
        await storage().createSignedUrl(path, expiresIn, download ? { download } : undefined),
      ) as { signedUrl: string };
      return res.signedUrl;
    },
    async signedUrls(paths, expiresIn) {
      if (!paths.length) return {};
      const out: Record<string, string> = {};
      const res = check(await storage().createSignedUrls(paths, expiresIn)) as { path: string | null; signedUrl: string; error: string | null }[];
      for (const r of res) if (r.path && r.signedUrl && !r.error) out[r.path] = r.signedUrl;
      return out;
    },

    // --------------------------------------------------- conversación e historial
    async listComments(contentId) {
      return check(
        await sb.from('comments').select('*').eq('content_id', contentId).order('created_at', { ascending: true }),
      ) as Comment[];
    },
    async addComment(contentId, body, internal) {
      const uid = await api.currentUserId();
      check(await sb.from('comments').insert({ content_id: contentId, body: body.trim(), internal, author_id: uid }));
    },
    async deleteComment(id) {
      check(await sb.from('comments').delete().eq('id', id));
    },
    async listEvents(contentId) {
      return check(
        await sb.from('content_events').select('*').eq('content_id', contentId).order('created_at', { ascending: false }).limit(200),
      ) as ContentEvent[];
    },
    async listActivity(workspaceIds, limit) {
      let q = sb
        .from('content_events')
        .select('*, content_items(title)')
        .order('created_at', { ascending: false })
        .limit(limit);
      if (workspaceIds) q = q.in('workspace_id', workspaceIds);
      const rows = check(await q) as (ContentEvent & { content_items: { title: string } | null })[];
      return rows.map(({ content_items, ...e }) => ({
        ...e,
        content_title: content_items?.title ?? ((e.changes as { title?: string }).title ?? null),
      }));
    },

    subscribe(cb) {
      const tables: ChangeTable[] = ['content_items', 'comments', 'content_assets'];
      let channel = sb.channel(`alinea-${Math.random().toString(36).slice(2)}`);
      for (const table of tables) {
        channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => cb(table));
      }
      channel.subscribe();
      return () => {
        void sb.removeChannel(channel);
      };
    },
  };
  return api;
}
