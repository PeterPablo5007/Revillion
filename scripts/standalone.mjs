import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const modules = new Map();
const output = [];
function resolveModule(url) {
  if (modules.has(url.href)) return modules.get(url.href);
  const module = '__revillion' + modules.size;
  modules.set(url.href, module);
  const source = readFileSync(url, 'utf8');
  const names = [...source.matchAll(/^export (?:const|class|(?:async )?function) (\w+)/gm)].map(match => match[1]);
  const body = source.replace(/^import (\{[^\n]+\}) from '([^']+)';\n/gm, (_, names, path) =>
    'const ' + names + ' = ' + resolveModule(new URL(path, url)) + ';\n').replace(/^export /gm, '');
  output.push('const ' + module + ' = (() => {\n' + body + '\nreturn { ' + names.join(', ') + ' };\n})();\n');
  return module;
}
resolveModule(new URL('src/app.js', root));

const logoPath = './assets/revere-logo.jpg';
const logo = 'data:image/jpeg;base64,' + readFileSync(new URL(logoPath, root)).toString('base64');
const css = readFileSync(new URL('style.css', root), 'utf8').replace(/url\("(\.\/assets\/[^"]+\.woff2)"\)/g, (_, path) =>
  'url("data:font/woff2;base64,' + readFileSync(new URL(path, root)).toString('base64') + '")');
const fontLicenses = ['Graduate', 'Barlow-Semi-Condensed'].map(name =>
  readFileSync(new URL('assets/' + name + '-OFL.txt', root), 'utf8').replaceAll('--', '—')).join('\n\n');
const html = readFileSync(new URL('index.html', root), 'utf8')
  .replace(/<link rel="stylesheet" href="\.\/style\.css(?:\?v=[a-f0-9]+)?">/, () => '<style>\n' + css + '\n</style>')
  .replaceAll(logoPath, logo)
  .replace(/  <!-- web imports -->[\s\S]*?  <!-- end web imports -->\n/, '')
  .replace('</body>', () => '<script>\n"use strict";\n' + output.join('\n').replaceAll('</script', '<\\/script') + '</script>\n</body>')
  .replace('</html>', () => '<!-- Embedded fonts — SIL Open Font License\n' + fontLicenses + '\n-->\n</html>');
writeFileSync(process.argv[2] ?? 'Revillion.html', html);
