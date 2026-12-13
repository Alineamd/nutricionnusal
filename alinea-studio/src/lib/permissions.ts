import type { ContentStatus, WorkspaceRole } from './types';
import { CLIENT_VISIBLE } from './constants';

/** Permisos de una persona en un espacio. Reflejan las políticas RLS del servidor,
 *  que son las que mandan: esto solo decide qué botones se enseñan. */
export interface Access {
  isAdmin: boolean;
  role: WorkspaceRole | null;
}

export const isMember = (a: Access) => a.isAdmin || a.role !== null;
export const isAgency = (a: Access) => a.isAdmin || a.role === 'manager' || a.role === 'editor';
export const isManager = (a: Access) => a.isAdmin || a.role === 'manager';
export const canApprove = (a: Access) => a.isAdmin || a.role === 'manager' || a.role === 'client_approver';
export const canEdit = isAgency;
export const canDelete = isManager;
export const canManageTeam = isManager;
export const canWriteInternal = isAgency;
export const isClientRole = (role: WorkspaceRole | null) => role === 'client_approver' || role === 'client_viewer';

export const clientVisible = (s: ContentStatus) => CLIENT_VISIBLE.includes(s);

export function canView(a: Access, status: ContentStatus): boolean {
  if (isAgency(a)) return true;
  return isMember(a) && clientVisible(status);
}

/** ¿Puede esta persona mover el contenido de un estado a otro? Devuelve el motivo si no. */
export function checkMove(a: Access, from: ContentStatus, to: ContentStatus): string | null {
  if (from === to) return null;
  if (!isAgency(a)) {
    if (from === 'revision' && (to === 'aprobado' || to === 'cambios') && canApprove(a)) return null;
    return 'No tienes permiso para cambiar este estado.';
  }
  if (to === 'aprobado' && !canApprove(a)) return 'Solo el cliente o la dirección de la cuenta pueden aprobar.';
  if (to === 'publicado' && from !== 'aprobado' && !isManager(a)) return 'Solo el contenido aprobado puede marcarse como publicado.';
  return null;
}
