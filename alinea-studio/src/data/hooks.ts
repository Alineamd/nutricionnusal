import { useEffect, useMemo } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api } from './index';
import type { ContentInput, ContentListItem, Profile, Workspace } from '@/lib/types';
import type { Access } from '@/lib/permissions';
import { SIGNED_URL_PREVIEW_TTL } from '@/lib/constants';

export const qk = {
  me: ['me'] as const,
  workspaces: ['workspaces'] as const,
  content: (scope: string) => ['content', scope] as const,
  item: (id: string) => ['item', id] as const,
  assets: (id: string) => ['assets', id] as const,
  comments: (id: string) => ['comments', id] as const,
  events: (id: string) => ['events', id] as const,
  activity: (scope: string) => ['activity', scope] as const,
  members: (ws: string) => ['members', ws] as const,
  invitations: (ws: string) => ['invitations', ws] as const,
  profiles: ['profiles'] as const,
  memberships: ['memberships'] as const,
};

export function useMe() {
  return useQuery({ queryKey: qk.me, queryFn: () => api.getMe(), staleTime: 60_000 });
}

export function useWorkspaces() {
  return useQuery({ queryKey: qk.workspaces, queryFn: () => api.listWorkspaces(), staleTime: 60_000 });
}

export function useWorkspaceBySlug(slug: string | undefined): { workspace: Workspace | undefined; isLoading: boolean } {
  const { data, isLoading } = useWorkspaces();
  return { workspace: data?.find((w) => w.slug === slug), isLoading };
}

export function useAccess(workspaceId: string | undefined): Access {
  const { data: me } = useMe();
  return useMemo(
    () => ({
      isAdmin: !!me?.profile.is_admin,
      role: me?.memberships.find((m) => m.workspace_id === workspaceId)?.role ?? null,
    }),
    [me, workspaceId],
  );
}

/** ¿Trabaja esta persona en la agencia (admin o equipo en algún espacio)? */
export function useIsAgencyUser(): boolean | undefined {
  const { data: me, isLoading } = useMe();
  if (isLoading) return undefined;
  if (!me) return false;
  return me.profile.is_admin || me.memberships.some((m) => m.role === 'manager' || m.role === 'editor');
}

export function scopeKey(workspaceIds?: string[]) {
  return workspaceIds ? workspaceIds.slice().sort().join(',') : 'all';
}

export function useContentList(workspaceIds?: string[], enabled = true) {
  return useQuery({
    queryKey: qk.content(scopeKey(workspaceIds)),
    queryFn: () => api.listContent(workspaceIds),
    enabled,
    staleTime: 20_000,
  });
}

export function useContentItem(id: string | undefined) {
  return useQuery({ queryKey: qk.item(id ?? ''), queryFn: () => api.getContent(id!), enabled: !!id });
}

export function useAssets(id: string | undefined) {
  return useQuery({ queryKey: qk.assets(id ?? ''), queryFn: () => api.listAssets(id!), enabled: !!id });
}

export function useComments(id: string | undefined) {
  return useQuery({ queryKey: qk.comments(id ?? ''), queryFn: () => api.listComments(id!), enabled: !!id });
}

export function useEvents(id: string | undefined) {
  return useQuery({ queryKey: qk.events(id ?? ''), queryFn: () => api.listEvents(id!), enabled: !!id });
}

export function useActivity(workspaceIds: string[] | undefined, limit = 30) {
  return useQuery({
    queryKey: qk.activity(`${scopeKey(workspaceIds)}:${limit}`),
    queryFn: () => api.listActivity(workspaceIds, limit),
    staleTime: 20_000,
  });
}

export function useMembers(workspaceId: string | undefined) {
  return useQuery({ queryKey: qk.members(workspaceId ?? ''), queryFn: () => api.listMembers(workspaceId!), enabled: !!workspaceId });
}

export function useInvitations(workspaceId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: qk.invitations(workspaceId ?? ''),
    queryFn: () => api.listInvitations(workspaceId!),
    enabled: !!workspaceId && enabled,
  });
}

export function useProfiles() {
  return useQuery({ queryKey: qk.profiles, queryFn: () => api.listProfiles(), staleTime: 60_000 });
}

export function useProfileMap(): Map<string, Profile> {
  const { data } = useProfiles();
  return useMemo(() => new Map((data ?? []).map((p) => [p.id, p])), [data]);
}

export function useMemberships() {
  return useQuery({ queryKey: qk.memberships, queryFn: () => api.listMemberships(), staleTime: 60_000 });
}

/** Enlaces temporales (1 h) para ver archivos privados en la app */
export function useSignedUrls(paths: (string | null | undefined)[]) {
  const clean = useMemo(() => Array.from(new Set(paths.filter((p): p is string => !!p))).sort(), [paths]);
  return useQuery({
    queryKey: ['signed', clean.join('|')],
    queryFn: () => api.signedUrls(clean, SIGNED_URL_PREVIEW_TTL),
    enabled: clean.length > 0,
    staleTime: (SIGNED_URL_PREVIEW_TTL - 600) * 1000,
    gcTime: (SIGNED_URL_PREVIEW_TTL - 300) * 1000,
  });
}

export function invalidateContent(qc: QueryClient, id?: string) {
  void qc.invalidateQueries({ queryKey: ['content'] });
  void qc.invalidateQueries({ queryKey: ['activity'] });
  if (id) {
    void qc.invalidateQueries({ queryKey: qk.item(id) });
    void qc.invalidateQueries({ queryKey: qk.events(id) });
    void qc.invalidateQueries({ queryKey: qk.assets(id) });
    void qc.invalidateQueries({ queryKey: qk.comments(id) });
  }
}

/** Actualiza el contenido con respuesta inmediata en pantalla (tablero, calendario) */
export async function updateContentOptimistic(qc: QueryClient, id: string, patch: ContentInput) {
  const lists = qc.getQueriesData<ContentListItem[]>({ queryKey: ['content'] });
  for (const [key, list] of lists) {
    if (list) qc.setQueryData(key, list.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }
  try {
    const updated = await api.updateContent(id, patch);
    qc.setQueryData(qk.item(id), updated);
    return updated;
  } catch (e) {
    for (const [key, list] of lists) qc.setQueryData(key, list);
    throw e;
  } finally {
    invalidateContent(qc, id);
  }
}

/** Escucha cambios en tiempo real y refresca lo necesario */
export function useRealtime(enabled: boolean) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const pending = new Set<string>();
    const flush = () => {
      for (const key of pending) void qc.invalidateQueries({ queryKey: [key] });
      pending.clear();
    };
    const unsub = api.subscribe((table) => {
      const keys =
        table === 'content_items'
          ? ['content', 'item', 'events', 'activity']
          : table === 'comments'
            ? ['comments', 'content', 'events', 'activity']
            : ['assets', 'content', 'events', 'item'];
      keys.forEach((k) => pending.add(k));
      clearTimeout(timer);
      timer = setTimeout(flush, 250);
    });
    return () => {
      clearTimeout(timer);
      unsub();
    };
  }, [enabled, qc]);
}
