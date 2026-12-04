import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const versioned = file => './' + file + '?v=' + createHash('sha256')
  .update(readFileSync(new URL(file, root))).digest('hex').slice(0, 16);
const files = ['data/bank.js', 'data/infinite-bank.js', 'data/infinite-opening.js', 'season.config.js', ...readdirSync(new URL('src/', root))
  .filter(file => file.endsWith('.js')).sort().map(file => 'src/' + file)];
const imports = Object.fromEntries(files.map(file => ['./' + file, versioned(file)]));

const entry = new URL('index.html', root);
const html = readFileSync(entry, 'utf8').replace(/href="\.\/style\.css(?:\?v=[a-f0-9]+)?"/,
  'href="' + versioned('style.css') + '"');
const block = /  <!-- web imports -->[\s\S]*?  <!-- end web imports -->/;
if (!block.test(html)) throw new Error('index.html is missing its web imports block.');
const map = JSON.stringify({ imports }, null, 2).replaceAll('\n', '\n  ');
writeFileSync(entry, html.replace(block, () =>
  '  <!-- web imports -->\n' +
  '  <script type="importmap">' + map + '</script>\n' +
  '  <script type="module">import "./src/app.js";</script>\n' +
  '  <!-- end web imports -->'));
