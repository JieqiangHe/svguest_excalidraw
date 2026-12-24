import { build } from 'vite';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { notices } from './licenses.mjs';

const pkg = JSON.parse(readFileSync('package.json'));
const sdk = 'node_modules/@excalidraw/excalidraw/dist/prod/';
const web = 'dist-web/';
const offline = 'dist-offline/';
const name = 'svguest_excalidraw';
const file = name + '.plugin.js';
const legal = notices();
const hash = data => createHash('sha256').update(data).digest('hex');

await build({ logLevel: 'warn' });
cpSync(sdk + 'fonts', web + 'fonts', {
  recursive: true,
  filter: path => !path.endsWith('/Liberation'),
});
writeFileSync(web + '.nojekyll', '');
cpSync('edgeone.json', web + 'edgeone.json');
writeFileSync(web + '_headers', '/manifest.json\n  Access-Control-Allow-Origin: *\n/' + file + '\n  Access-Control-Allow-Origin: *\n');

// Inline after minification so the bundler never parses the large CJK font data.
const { output } = await build({ mode: 'offline', logLevel: 'warn', build: { write: false } });
const js = output.filter(item => item.type === 'chunk');
const css = output.filter(item => item.fileName.endsWith('.css'));
if (js.length !== 1 || css.length !== 1 || output.length !== 3) {
  throw Error('Unexpected offline build outputs: ' + output.map(item => item.fileName).join(', '));
}
const code = js[0].code.replace(/\.\/fonts\/[\w-]+\/[\w.-]+\.woff2/g,
  path => 'data:font/woff2;base64,' + readFileSync(sdk + path).toString('base64')
);
const html = output.find(item => item.fileName === 'index.html').source
  .replace(/<script type="module"[^>]+src="[^"]+"><\/script>/, () =>
    '<script type="module">' + code.replace(/<\/script/gi, '<\\/script') + '</script>')
  .replace(/<link rel="stylesheet"[^>]*>/, () => '<style>' + css[0].source + '</style>')
  .replace(/<\/body>\s*<\/html>\s*$/, () => '<script id="notices" type="text/plain">' +
    legal.replace(/<\/script/gi, '<\\/script') + '</script></body></html>');
// Embedded code may itself contain HTML templates. Check the actual entry tags.
if (html.includes('src="./' + js[0].fileName) || html.includes('href="./' + css[0].fileName) ||
    /\.\/fonts\/[\w-]+\//.test(html) || !code.includes('data:font/woff2;base64,') ||
    !html.includes('<script type="module">') || !html.includes('<style>')) {
  throw Error('Offline bundle has missing or external assets');
}
const gz = gzipSync(html, { level: 9 });
const meta = {
  version: pkg.version,
  excalidrawVersion: pkg.dependencies['@excalidraw/excalidraw'],
  htmlSha256: hash(html), htmlBytes: Buffer.byteLength(html),
  gzSha256: hash(gz), gzBytes: gz.length,
};
const data = { ...meta, gzipBase64: gz.toString('base64') };
const plugin = '/*!\n' + readFileSync('LICENSE', 'utf8') +
  '\nExcalidraw and third-party notices are embedded in the HTML.\n*/\n' +
  'globalThis.__SVGUEST_EXCALIDRAW_PLUGIN__ = ' + JSON.stringify(data) + ';\n';
const manifest = { ...meta, file, pluginSha256: hash(plugin), pluginBytes: Buffer.byteLength(plugin) };

mkdirSync(offline, { recursive: true });
writeFileSync(offline + name + '.html', html);
for (const folder of [web, offline]) {
  writeFileSync(folder + file, plugin);
  writeFileSync(folder + 'manifest.json', JSON.stringify(manifest, null, 2) + '\n');
  writeFileSync(folder + 'THIRD_PARTY_LICENSES.txt', legal + '\n');
  for (const doc of ['LICENSE', 'NOTICE']) cpSync(doc, folder + doc);
}
const zip = offline + name + '-web.zip';
// Create a new archive every time. Updating an existing zip would keep stale chunks.
writeFileSync(zip, execFileSync('zip', ['-q', '-X', '-r', '-', '.'], { cwd: web, maxBuffer: 100 << 20 }));
console.log('Built ' + web + ', ' + zip + ', offline HTML and ' + file);
