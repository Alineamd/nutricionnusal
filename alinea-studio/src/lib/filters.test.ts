import { describe, expect, it } from 'vitest';
import { applyFilters, type Filters } from './filters';
import { checkMove } from './permissions';
import type { ContentItem, Workspace } from './types';

const base: Filters = { q: '', clients: [], formats: [], statuses: [], assignee: '', from: '', to: '' };
const ws = new Map<string, Workspace>([
  ['w1', { id: 'w1', slug: 'nusal' } as Workspace],
  ['w2', { id: 'w2', slug: 'yandai' } as Workspace],
]);
const mk = (p: Partial<ContentItem>): ContentItem =>
  ({ id: Math.random().toString(), workspace_id: 'w1', title: '', description: '', objective: '', format: 'reel', status: 'idea',
     scheduled_date: null, scheduled_time: null, platforms: [], script: '', copy: '', hashtags: '', assignee_id: null, ...p }) as ContentItem;

const items = [
  mk({ title: 'Mitos del desayuno', status: 'revision', scheduled_date: '2026-12-15', assignee_id: 'u1' }),
  mk({ title: 'Rutina facial', workspace_id: 'w2', format: 'carrusel', status: 'aprobado', scheduled_date: '2026-12-20' }),
  mk({ title: 'Idea sin fecha', copy: 'Navidad saludable' }),
];

describe('filtros', () => {
  it('por cliente, formato y estado', () => {
    expect(applyFilters(items, { ...base, clients: ['yandai'] }, ws)).toHaveLength(1);
    expect(applyFilters(items, { ...base, formats: ['reel'] }, ws)).toHaveLength(2);
    expect(applyFilters(items, { ...base, statuses: ['revision', 'aprobado'] }, ws)).toHaveLength(2);
    expect(applyFilters(items, { ...base, statuses: ['revision'] }, ws, { ignoreStatus: true })).toHaveLength(3);
  });
  it('por fechas: lo que no tiene fecha queda fuera', () => {
    expect(applyFilters(items, { ...base, from: '2026-12-16' }, ws).map((c) => c.title)).toEqual(['Rutina facial']);
    expect(applyFilters(items, { ...base, to: '2026-12-15' }, ws).map((c) => c.title)).toEqual(['Mitos del desayuno']);
  });
  it('por responsable y texto sin tildes', () => {
    expect(applyFilters(items, { ...base, assignee: 'nadie' }, ws)).toHaveLength(2);
    expect(applyFilters(items, { ...base, assignee: 'u1' }, ws)).toHaveLength(1);
    expect(applyFilters(items, { ...base, q: 'navidad' }, ws)).toHaveLength(1);
    expect(applyFilters(items, { ...base, q: 'DESAYUNO mitos' }, ws)).toHaveLength(1);
  });
});

describe('permisos de cambio de estado (espejo de la base de datos)', () => {
  const editor = { isAdmin: false, role: 'editor' as const };
  const manager = { isAdmin: false, role: 'manager' as const };
  const cliente = { isAdmin: false, role: 'client_approver' as const };
  const lector = { isAdmin: false, role: 'client_viewer' as const };
  it('editor', () => {
    expect(checkMove(editor, 'produccion', 'revision')).toBeNull();
    expect(checkMove(editor, 'revision', 'aprobado')).not.toBeNull();
    expect(checkMove(editor, 'aprobado', 'publicado')).toBeNull();
    expect(checkMove(editor, 'revision', 'publicado')).not.toBeNull();
  });
  it('dirección de cuenta', () => {
    expect(checkMove(manager, 'revision', 'aprobado')).toBeNull();
    expect(checkMove(manager, 'idea', 'publicado')).toBeNull();
  });
  it('clientes', () => {
    expect(checkMove(cliente, 'revision', 'aprobado')).toBeNull();
    expect(checkMove(cliente, 'revision', 'cambios')).toBeNull();
    expect(checkMove(cliente, 'idea', 'revision')).not.toBeNull();
    expect(checkMove(lector, 'revision', 'aprobado')).not.toBeNull();
  });
});
