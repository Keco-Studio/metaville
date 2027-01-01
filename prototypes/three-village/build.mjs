import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { build } from 'esbuild';

const read = (path) => readFile(path, 'utf8');
const font = async (path) => (await readFile('node_modules/' + path)).toString('base64');
async function bundle() {
  const { outputFiles } = await build({
    entryPoints: ['src/main.ts'],
    bundle: true,
    write: false,
    format: 'iife',
    target: 'es2022',
    minify: true,
    legalComments: 'none',
  });
  const [template, style, nunito, fraunces] = await Promise.all([
    read('index.html'),
    read('src/style.css'),
    font('@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2'),
    font('@fontsource/fraunces/files/fraunces-latin-800-normal.woff2'),
  ]);
  const licenses = await Promise.all(
    ['three', '@fontsource-variable/nunito', '@fontsource/fraunces'].map((name) =>
      read('node_modules/' + name + '/LICENSE')
    )
  );
  return (
    template
      .replace('/* theme */', () => style.replace('NUNITO_DATA', nunito).replace('FRAUNCES_DATA', fraunces))
      .replace('/* village */', () => outputFiles[0].text) +
    '\n<!--\n' +
    licenses.join('\n').replaceAll('--', '—') +
    '\n-->\n'
  );
}
const html = await bundle();
await mkdir('dist', { recursive: true });
await writeFile('dist/index.html', html);
console.log('Built dist/index.html (' + Math.round(html.length / 1024) + ' KB)');
if (process.argv.includes('--serve')) {
  const port = Number(process.env.PORT ?? 4179);
  createServer(async (req, res) => {
    if (!['/', '/index.html'].includes(req.url.split('?')[0])) return res.writeHead(404).end();
    try {
      const page = await bundle();
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(page);
    } catch (error) {
      console.error(error);
      res.writeHead(500).end('Build failed. See terminal.');
    }
  }).listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port));
}
