// Server locale HTTP/2 per le misure (come Firebase Hosting: HTTP/2, compressione gzip, intestazioni di cache di
// firebase.json, risposte 304 con ETag). Uso: node server_h2.mjs <porta> <cartella public> <firebase.json> <cert> <chiave>
import http2 from 'node:http2';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

const [port, root, conf, cert, key] = process.argv.slice(2);
const rules = JSON.parse(fs.readFileSync(conf, 'utf8')).hosting.headers || [];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.txt': 'text/plain; charset=utf-8',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.svg': 'image/svg+xml' };
const ZIP = /\.(html|js|mjs|css|json|gltf|txt|svg)$/;

function glob(pat, p) {   // ** = qualsiasi cartella, * = dentro una cartella, @(a|b) = alternative
  if (pat === '/') return p === '/';
  let rx = '';
  for (let i = 0; i < pat.length; i++) {
    if (pat.startsWith('**/', i)) { rx += '(?:.*/)?'; i += 2; continue; }
    if (pat.startsWith('**', i)) { rx += '.*'; i += 1; continue; }
    const ch = pat[i];
    if (ch === '*') rx += '[^/]*';
    else if (pat.startsWith('@(', i)) { const j = pat.indexOf(')', i); rx += '(?:' + pat.slice(i + 2, j).split('|').map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')'; i = j; }
    else rx += ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  const r = new RegExp('^' + rx + '$');
  return r.test(p) || r.test(p.replace(/^\//, ''));
}
const cache = new Map();
function file(p) {
  const f = path.join(root, p === '/' ? 'index.html' : p);
  const st = fs.statSync(f); const k = f + st.mtimeMs;
  if (!cache.has(k)) {
    const raw = fs.readFileSync(f), gz = ZIP.test(f) ? zlib.gzipSync(raw, { level: 6 }) : null;
    cache.set(k, { raw, gz, etag: '"' + crypto.createHash('md5').update(raw).digest('hex') + '"', type: TYPES[path.extname(f)] || 'application/octet-stream' });
  }
  return cache.get(k);
}
http2.createSecureServer({ cert: fs.readFileSync(cert), key: fs.readFileSync(key), allowHTTP1: true }, (req, res) => {
  const p = decodeURIComponent(req.url.split('?')[0]);
  let f;
  try { f = file(p); } catch (e) { res.writeHead(404); res.end(); return; }
  const h = { 'content-type': f.type, etag: f.etag };
  for (const r of rules) if (glob(r.source, p)) for (const x of r.headers) h[x.key.toLowerCase()] = x.value;
  if (!h['cache-control']) h['cache-control'] = 'max-age=3600';           // predefinito di Firebase Hosting
  if (req.headers['if-none-match'] === f.etag) { res.writeHead(304, h); res.end(); return; }
  const gz = f.gz && /gzip/.test(req.headers['accept-encoding'] || '');
  if (gz) h['content-encoding'] = 'gzip';
  res.writeHead(200, h); res.end(gz ? f.gz : f.raw);
}).listen(Number(port), '127.0.0.1', () => console.log('pronto'));
