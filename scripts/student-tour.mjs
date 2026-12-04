import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function startTour(port = 0) {
  const folder = resolve('.tmp/student-tour');
  const server = createServer(async (request, response) => {
    const path = request.url === '/' ? '/campus-home.html' : request.url;
    const html = /^\/(campus-home|listing-form|listing-detail|rental-request|trade-detail|return)\.html$/.test(path);
    const font = /^\/fonts\/Pretendard-(Regular|Bold)\.woff2$/.test(path);
    if (request.method !== 'GET' || (!html && !font && path !== '/fonts/LICENSE.txt')) {
      response.writeHead(404).end();
      return;
    }
    try {
      const file = await readFile(resolve(folder, '.' + path));
      response.writeHead(200, {'Content-Type': html ? 'text/html; charset=utf-8' : font ? 'font/woff2' : 'text/plain; charset=utf-8',
        'X-Content-Type-Options':'nosniff', 'Cache-Control':'no-store'}).end(file);
    } catch {
      response.writeHead(404).end();
    }
  });
  return new Promise((accept,reject) => {
    server.once('error',reject);
    server.listen(port,'127.0.0.1',() => accept(server));
  });
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  await readFile('.tmp/student-tour/campus-home.html');
  const server = await startTour(Number(process.argv[2] || 3021));
  console.log('책사이 학생 시연 http://127.0.0.1:' + server.address().port);
}
