'use strict';
// A single portable HTML file. The application still runs entirely in the browser.
const { readFileSync, writeFileSync, mkdirSync } = require('node:fs');
const { join } = require('node:path');
const { createHash } = require('node:crypto');
const { name } = require('./package.json');
const read = file => readFileSync(join(__dirname, file), 'utf8').replace(/\r\n?/g, '\n');
const icon = 'data:image/svg+xml;base64,' + Buffer.from(read('icon.svg')).toString('base64');
const scripts = [];
const hashes = [];
let html = read('index.html')
  .replaceAll('"icon.svg"', '"' + icon + '"')
  .replace(/<link rel="stylesheet" href="([\w.-]+\.css)">/, (_, file) => '<style>' + read(file) + '</style>')
  .replace(/<script defer src="([\w.-]+\.js)"><\/script>/g, (_, file) => {
    const code = read(file);
    if (/<\/script/i.test(code)) throw Error('Unexpected closing script tag in ' + file);
    hashes.push("'sha256-" + createHash('sha256').update(code).digest('base64') + "'");
    scripts.push('<script>' + code + '</script>');
    return '';
  });
if (!scripts.length || !html.includes("default-src 'self';") || !html.includes('</body>')) {
  throw Error('Unexpected index.html format');
}
html = html.replace("default-src 'self';", "default-src 'none'; script-src " + hashes.join(' ') + ';')
  .replace('</body>', () => scripts.join('\n') + '\n</body>');
mkdirSync(join(__dirname, 'dist'), {recursive:true});
writeFileSync(join(__dirname, 'dist', name + '.html'), html);
console.log('dist/' + name + '.html');
