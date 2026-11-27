/* Keep the public version and every cache-busting URL synchronized. */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = file => readFileSync(resolve(root, file), 'utf8');
const write = (file, content) => writeFileSync(resolve(root, file), content);
const previous = JSON.parse(read('version.json')).version;
const next = process.argv[2];
const date = process.argv[3] || new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const versionPattern = /^\d+\.\d+\.\d+$/;
function compare(a, b) {
  const A = a.split('.').map(BigInt), B = b.split('.').map(BigInt);
  for (let i = 0; i < 3; i++) if (A[i] !== B[i]) return A[i] > B[i] ? 1 : -1;
  return 0;
}
if (!versionPattern.test(next || '') || !versionPattern.test(previous) || compare(next, previous) <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
  throw Error('Informe uma versão X.Y.Z superior à atual e, opcionalmente, uma data AAAA-MM-DD');
}
function replaceExact(s, from, to) {
  if (!s.includes(from)) throw Error('Referência não encontrada: ' + from);
  return s.replaceAll(from, to);
}
// Validate and prepare the complete release before writing any files.
const output = {};
for (const file of ['updates.js', 'sw.js']) {
  output[file] = replaceExact(read(file), 'const VERSION = "' + previous + '";', 'const VERSION = "' + next + '";');
}
let html = read('index.html');
html = replaceExact(html, 'name="quintaculator-version" content="' + previous + '"', 'name="quintaculator-version" content="' + next + '"');
html = replaceExact(html, 'id="versionText">v' + previous + '<', 'id="versionText">v' + next + '<');
output['index.html'] = replaceExact(html, '?v=' + previous + '"', '?v=' + next + '"');
output['manifest.webmanifest'] = replaceExact(read('manifest.webmanifest'), '?v=' + previous + '"', '?v=' + next + '"');
output['version.json'] = JSON.stringify({ version: next, released: date }, null, 2) + '\n';
for (const [file, content] of Object.entries(output)) write(file, content);
console.log('Versão sincronizada: ' + next);
