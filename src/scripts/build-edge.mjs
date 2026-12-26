// ================================================================
// Empaqueta el servidor (src/edge.js) para la función "api-v2" de Supabase.
// Uso:  npm ci && npm i --no-save esbuild@0.28.2 && node src/scripts/build-edge.mjs <carpeta de salida>
// Deja <carpeta>/server.<huella>.js y anota su nombre y su huella en
// supabase/functions/api-v2/index.ts, que solo acepta ese fichero exacto.
// ================================================================
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { builtinModules } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = process.argv[2];
if (!out) { console.error('Falta la carpeta de salida.'); process.exit(1); }

// Los paquetes npm los pone Supabase (deno.json). Netlify Blobs no se usa allí.
const deno = JSON.parse(fs.readFileSync(path.join(root, 'supabase/functions/api-v2/deno.json'), 'utf8'));
const npm = Object.keys(deno.imports);
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
for (const n of npm) {
  const want = `npm:${n}@${lock.packages['node_modules/' + n].version}`;
  if (deno.imports[n] !== want) { console.error(`deno.json: ${n} debería ser ${want}`); process.exit(1); }
}

const r = await build({
  entryPoints: [path.join(root, 'src/edge.js')], bundle: true, minify: true, write: false,
  platform: 'node', format: 'cjs', target: 'es2022', legalComments: 'none',
  external: [...npm, '@netlify/blobs'],
  define: { 'process.env': 'globalThis.__nusalEnv' },
  plugins: [{ name: 'node', setup(b) {
    // "fs" y "node:fs" son lo mismo: se dejan con el nombre que entiende Deno
    b.onResolve({ filter: /^[a-z_/]+$/ }, (a) => (builtinModules.includes(a.path) ? { path: 'node:' + a.path, external: true } : undefined));
  } }],
});
const code = r.outputFiles[0].text;
const sha = crypto.createHash('sha256').update(code).digest('hex');
const name = `server.${sha.slice(0, 12)}.js`;
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, name), code);

const loader = path.join(root, 'supabase/functions/api-v2/index.ts');
const src = fs.readFileSync(loader, 'utf8');
const re = /const SERVIDOR = \{[^}]*\};/;
if (!re.test(src)) { console.error('index.ts no tiene la línea SERVIDOR.'); process.exit(1); }
fs.writeFileSync(loader, src.replace(re, `const SERVIDOR = { fichero: "${name}", sha256: "${sha}" };`));
const mods = [...new Set([...code.matchAll(/require\("([^"]+)"\)/g)].map((m) => m[1]))].sort();
console.log(`${name} · ${Math.round(code.length / 1024)} KB\nMódulos: ${mods.join(', ')}`);
