// Only the bundled example is available on this loopback port.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import './build.mjs';

const file = new URL('../../target/contexture-atlas/index.html', import.meta.url);
const port = Number(process.env.CONTEXTURE_DEMO_PORT || 24794);
createServer(async (request, response) => {
  if (request.url !== '/' && request.url !== '/index.html') {
    response.writeHead(request.url === '/favicon.ico' ? 204 : 404).end();
    return;
  }
  const html = await readFile(file).catch(() => null);
  if (!html) return response.writeHead(503).end('Rebuild the demo and try again.');
  response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(html);
}).listen(port, '127.0.0.1', () => console.log('Contexture demo · http://127.0.0.1:' + port + '/'));
