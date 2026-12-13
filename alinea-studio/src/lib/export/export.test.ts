import { describe, expect, it } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { csvCell, toCsv } from './csv';
import { metricoolCsv, metricoolHeader, metricoolRow } from './metricool';
import { buildPackage, folderName } from './package';
import { fichaMarkdown } from './ficha';
import { formatHashtags, parseHashtags, postText, safeFileName, slugify } from '../text';
import type { Asset, ContentItem, Workspace } from '../types';

const item: ContentItem = {
  id: 'abcd1234-0000-4000-8000-000000000000',
  workspace_id: 'w1',
  title: 'Reel: 3 mitos del desayuno',
  description: 'Desmontar mitos',
  objective: 'Educar',
  format: 'reel',
  status: 'aprobado',
  scheduled_date: '2026-12-15',
  scheduled_time: '19:30:00',
  platforms: ['instagram', 'facebook'],
  script: 'Escena 1…',
  copy: '¿Desayunas "bien"?\nTe lo contamos, sin rodeos.',
  hashtags: 'nutricion, #Desayuno #nutricion  salud',
  assignee_id: null,
  created_by: null,
  updated_by: null,
  created_at: '',
  updated_at: '',
  approved_at: null,
  approved_by: null,
  published_at: null,
};
const ws: Workspace = {
  id: 'w1', slug: 'nusal', name: 'NUSAL Nutrición & Salud', sector: '', color: '#2F7D5B',
  publishing_days: [2, 4, 6], default_platforms: ['instagram'], archived: false, created_at: '',
};

describe('texto', () => {
  it('normaliza hashtags', () => {
    expect(parseHashtags('nutricion, #Desayuno #nutricion  salud ##ok!')).toEqual(['#nutricion', '#Desayuno', '#salud', '#ok']);
    expect(formatHashtags('')).toBe('');
  });
  it('une copy y hashtags', () => {
    expect(postText('Hola', 'a b')).toBe('Hola\n\n#a #b');
    expect(postText('', 'a')).toBe('#a');
    expect(postText('Hola', '')).toBe('Hola');
  });
  it('nombres seguros', () => {
    expect(slugify('Ñandú & Café: ¡ya!')).toBe('nandu-cafe-ya');
    expect(safeFileName('Foto Portada (1).JPG')).toBe('foto-portada-1.jpg');
    expect(safeFileName('../../etc/passwd')).toBe('passwd');
    expect(safeFileName('.env')).toBe('env');
  });
});

describe('CSV', () => {
  it('escapa comillas, comas y saltos', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('di "hola"')).toBe('"di ""hola"""');
    expect(csvCell('l1\nl2')).toBe('"l1\nl2"');
    expect(toCsv(['x'], [['1']])).toBe('x\r\n1\r\n');
  });
});

describe('Metricool', () => {
  it('cabecera estable', () => {
    const h = metricoolHeader();
    expect(h.slice(0, 4)).toEqual(['Text', 'Date', 'Time', 'Draft']);
    expect(h).toContain('Picture Url 10');
    expect(h).toContain('Instagram Post Type');
  });
  it('fila de un reel', () => {
    const h = metricoolHeader();
    const row = metricoolRow({ item, mediaUrls: ['https://x/1.mp4'] });
    const get = (col: string) => row[h.indexOf(col)];
    expect(row).toHaveLength(h.length);
    expect(get('Text')).toBe('¿Desayunas "bien"?\nTe lo contamos, sin rodeos.\n\n#nutricion #Desayuno #salud');
    expect(get('Date')).toBe('2026-12-15');
    expect(get('Time')).toBe('19:30');
    expect(get('Draft')).toBe('true');
    expect(get('Instagram')).toBe('true');
    expect(get('Facebook')).toBe('true');
    expect(get('TikTok')).toBe('false');
    expect(get('Picture Url 1')).toBe('https://x/1.mp4');
    expect(get('Picture Url 2')).toBe('');
    expect(get('Instagram Post Type')).toBe('REEL');
    expect(get('Instagram Show Reel On Feed')).toBe('true');
  });
  it('hora por defecto y sin fecha', () => {
    const h = metricoolHeader();
    const row = metricoolRow({ item: { ...item, scheduled_time: null, format: 'historia' }, mediaUrls: [] }, '09:15');
    expect(row[h.indexOf('Time')]).toBe('09:15');
    expect(row[h.indexOf('Instagram Post Type')]).toBe('STORY');
    const sin = metricoolRow({ item: { ...item, scheduled_date: null }, mediaUrls: [] });
    expect(sin[h.indexOf('Date')]).toBe('');
    expect(sin[h.indexOf('Time')]).toBe('');
  });
  it('CSV completo con texto multilínea entre comillas', () => {
    const csv = metricoolCsv([{ item, mediaUrls: [] }]);
    expect(csv.startsWith('Text,Date,Time,Draft,')).toBe(true);
    expect(csv).toContain('"¿Desayunas ""bien""?\nTe lo contamos, sin rodeos.\n\n#nutricion #Desayuno #salud"');
  });
});

describe('Paquete ZIP', () => {
  it('incluye textos, ficha y archivos; anota los que fallan', async () => {
    const assets: Asset[] = [
      { id: 'a1', content_id: item.id, workspace_id: 'w1', kind: 'file', label: 'Vídeo', url: null,
        storage_path: `w1/${item.id}/0f0f0f0f-Video Final.MP4`, mime_type: 'video/mp4', size_bytes: 3, position: 0, created_by: null, created_at: '' },
      { id: 'a2', content_id: item.id, workspace_id: 'w1', kind: 'file', label: 'Roto', url: null,
        storage_path: `w1/${item.id}/roto.jpg`, mime_type: 'image/jpeg', size_bytes: 3, position: 1, created_by: null, created_at: '' },
      { id: 'a3', content_id: item.id, workspace_id: 'w1', kind: 'link', label: 'Música', url: 'https://example.com/m',
        storage_path: null, mime_type: null, size_bytes: null, position: 2, created_by: null, created_at: '' },
    ];
    const { blob, failed } = await buildPackage([{ item, workspace: ws, assets }], {
      metricoolCsv: 'Text\r\n',
      fetchFile: async (a) => {
        if (a.id === 'a2') throw new Error('caducado');
        return new Uint8Array([1, 2, 3]);
      },
    });
    expect(failed).toEqual(['Reel: 3 mitos del desayuno · Roto']);
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    const dir = folderName({ item, workspace: ws, assets });
    expect(dir).toBe('2026-12-15_nusal_reel-3-mitos-del-desayuno_abcd');
    expect(Object.keys(files)).toEqual(expect.arrayContaining([
      'LEEME.txt', 'resumen.csv', 'metricool.csv',
      `${dir}/texto-para-publicar.txt`, `${dir}/ficha.md`, `${dir}/guion.txt`, `${dir}/enlaces.txt`, `${dir}/01-video-final.mp4`,
    ]));
    expect(strFromU8(files[`${dir}/enlaces.txt`])).toBe('Música: https://example.com/m\n');
    expect(strFromU8(files[`${dir}/texto-para-publicar.txt`])).toContain('#Desayuno');
  });
  it('la ficha recoge todo', () => {
    const md = fichaMarkdown(item, ws);
    expect(md).toContain('# Reel: 3 mitos del desayuno');
    expect(md).toContain('**Formato:** Reel');
    expect(md).toContain('## Guion');
    expect(md).toContain('mar 15 dic · 19:30');
  });
});
