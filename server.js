'use strict';
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');

const assets = new Map([
  ['/index.html', 'text/html'],
  ['/app.js', 'text/javascript'],
  ['/core.js', 'text/javascript'],
  ['/exchange.js', 'text/javascript'],
  ['/styles.css', 'text/css'],
  ['/icon.svg', 'image/svg+xml'],
  ['/example.csv', 'text/csv']
]);

function createServer() {
  return http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }

    const requestPath = req.url.split('?', 1)[0];
    const route = requestPath === '/' ? '/index.html' : requestPath;
    if (!assets.has(route)) {
      res.writeHead(404).end();
      return;
    }

    try {
      const contents = await fs.readFile(path.join(__dirname, route.slice(1)));
      res.writeHead(200, {
        'Content-Type': assets.get(route) + '; charset=utf-8',
        'Content-Length': contents.length
      });
      res.end(req.method === 'HEAD' ? undefined : contents);
    } catch (error) {
      res.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
    }
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT ?? 4178);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Порт должен быть целым числом от 1 до 65535.');
  }
  const server = createServer();
  server.on('error', error => {
    console.error(error.code === 'EADDRINUSE'
      ? 'Порт ' + port + ' уже занят. Задайте другой порт через переменную PORT.'
      : error.message);
    process.exitCode = 1;
  });
  server.listen(port, '127.0.0.1', () => {
    console.log('Радар подписок открыт на http://127.0.0.1:' + port + '/');
  });
}

module.exports = { createServer };
