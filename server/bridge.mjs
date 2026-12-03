import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const csPath = path.join(__dirname, 'RazerHidHelper.cs');
const binDir = path.join(__dirname, 'bin');
const exePath = path.join(binDir, 'razer-hid-helper.exe');
const distDir = path.join(rootDir, 'dist');

const HOST = '127.0.0.1';
const rawPort = process.env.BRIDGE_PORT ?? process.env.PORT ?? '41932';
const PORT = Number(rawPort);
if (!Number.isInteger(PORT) || PORT < 0 || PORT > 65535) {
  throw new Error(`Invalid bridge port: ${rawPort}`);
}
const SERVE_DIST = process.argv.includes('--serve-dist');

const GITHUB_PAGES_ORIGIN = 'https://unexpectedai29-dotcom.github.io';
const GITHUB_PAGES_APP_URL =
  'https://unexpectedai29-dotcom.github.io/deathadder-v2x-web-synapse/?bridge=1';
const LOOPBACK_HOSTNAMES = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);
const EXTRA_ALLOWED_ORIGINS = new Set(
  String(process.env.BRIDGE_ALLOWED_ORIGINS || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      try {
        const parsed = new URL(item);
        return parsed.origin === item && parsed.protocol === 'https:' ? parsed.origin : null;
      } catch {
        return null;
      }
    })
    .filter(Boolean),
);

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function findCscExe() {
  const candidates = [
    path.join(
      process.env.WINDIR || 'C:\\Windows',
      'Microsoft.NET',
      'Framework64',
      'v4.0.30319',
      'csc.exe',
    ),
    path.join(
      process.env.WINDIR || 'C:\\Windows',
      'Microsoft.NET',
      'Framework',
      'v4.0.30319',
      'csc.exe',
    ),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function ensureHelperCompiled() {
  fs.mkdirSync(binDir, { recursive: true });
  const needBuild =
    !fs.existsSync(exePath) || fs.statSync(csPath).mtimeMs > fs.statSync(exePath).mtimeMs;
  if (!needBuild) return;
  const csc = findCscExe();
  if (!csc) {
    throw new Error('Could not locate Windows .NET Framework csc.exe to build HID bridge helper');
  }
  execFileSync(csc, ['/nologo', '/optimize+', `/out:${exePath}`, csPath], {
    stdio: 'pipe',
    windowsHide: true,
  });
}

class HelperProcess {
  constructor() {
    this.child = null;
    this.rl = null;
    this.nextId = 1;
    this.pending = new Map();
    this.queue = Promise.resolve();
  }

  ensureStarted() {
    if (this.child && !this.child.killed && this.child.exitCode === null) return;
    ensureHelperCompiled();
    this.child = spawn(exePath, [], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.rl = readline.createInterface({ input: this.child.stdout, crlfDelay: Infinity });
    this.rl.on('line', (line) => {
      try {
        const msg = JSON.parse(line);
        const entry = this.pending.get(msg.id);
        if (entry) {
          this.pending.delete(msg.id);
          clearTimeout(entry.timer);
          entry.resolve(msg);
        }
      } catch {
        // Ignore malformed non-JSON lines
      }
    });
    this.child.on('exit', () => {
      for (const [, entry] of this.pending) {
        clearTimeout(entry.timer);
        entry.reject(new Error('HID helper process exited'));
      }
      this.pending.clear();
      this.child = null;
      if (this.rl) {
        this.rl.close();
        this.rl = null;
      }
    });
  }

  request(payload) {
    const run = () =>
      new Promise((resolve, reject) => {
        try {
          this.ensureStarted();
        } catch (err) {
          reject(err);
          return;
        }
        const id = this.nextId++;
        const timer = setTimeout(() => {
          this.pending.delete(id);
          reject(new Error(`HID helper timeout on action=${payload.action}`));
        }, 5000);
        this.pending.set(id, { resolve, reject, timer });
        this.child.stdin.write(`${JSON.stringify({ id, ...payload })}\n`);
      });

    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  stop() {
    if (this.rl) {
      this.rl.close();
      this.rl = null;
    }
    if (this.child) {
      this.child.kill();
      this.child = null;
    }
  }
}

const helper = new HelperProcess();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.zip': 'application/zip',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > 65536) {
        reject(new HttpError(413, 'Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
      } catch {
        reject(new HttpError(400, 'Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function isAllowedOrigin(origin) {
  if (!origin || typeof origin !== 'string') return false;
  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (
    parsed.origin !== origin ||
    parsed.username !== '' ||
    parsed.password !== '' ||
    parsed.pathname !== '/' ||
    parsed.search !== '' ||
    parsed.hash !== ''
  ) {
    return false;
  }
  const protocol = parsed.protocol.toLowerCase();
  const hostname = parsed.hostname.toLowerCase();
  if ((protocol === 'http:' || protocol === 'https:') && LOOPBACK_HOSTNAMES.has(hostname)) {
    return true;
  }
  if (protocol !== 'https:') return false;
  return parsed.origin === GITHUB_PAGES_ORIGIN || EXTRA_ALLOWED_ORIGINS.has(parsed.origin);
}

function buildCorsHeaders(origin, { preflight = false } = {}) {
  const headers = {
    Vary: preflight
      ? 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers, Access-Control-Request-Private-Network'
      : 'Origin',
  };
  if (origin && isAllowedOrigin(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
    headers['Access-Control-Allow-Private-Network'] = 'true';
    if (preflight) {
      headers['Access-Control-Max-Age'] = '600';
    }
  }
  return headers;
}

function sendJson(res, status, data, origin) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...buildCorsHeaders(origin),
  };
  res.writeHead(status, headers);
  res.end(JSON.stringify(data));
}

function serveStatic(reqPath, res) {
  let cleanPath;
  try {
    cleanPath = decodeURIComponent(reqPath === '/' ? '/index.html' : reqPath.split('?')[0]);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Malformed URL path');
    return;
  }
  const fullPath = path.resolve(distDir, `.${cleanPath}`);
  const insideDist = fullPath === distDir || fullPath.startsWith(`${distDir}${path.sep}`);
  if (!insideDist || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    const isAssetOrDownload =
      cleanPath.startsWith('/downloads/') || cleanPath.startsWith('/assets/');
    const fallback = path.join(distDir, 'index.html');
    if (!isAssetOrDownload && fs.existsSync(fallback)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      fs.createReadStream(fallback).pipe(res);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  const ext = path.extname(fullPath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(fullPath).pipe(res);
}

function sendStandaloneLanding(res, boundPort) {
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Synapse Web — Windows HID Bridge</title>
  <style>
    body { background: #101010; color: #f3f3f3; font-family: system-ui, sans-serif; max-width: 640px; margin: 48px auto; padding: 0 20px; line-height: 1.5; }
    a { color: #44d62c; font-weight: 600; }
    code { background: #1e1e1e; padding: 2px 6px; border-radius: 4px; }
  </style>
</head>
<body>
  <h1>Windows HID Bridge Running</h1>
  <p>Listening at <code>http://${HOST}:${boundPort}/api/hid/status</code>.</p>
  <p><a href="${GITHUB_PAGES_APP_URL}">Open Synapse Web (GitHub Pages) &rarr;</a></p>
</body>
</html>`;
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(html);
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  const originAllowed = origin ? isAllowedOrigin(origin) : false;

  if (req.method === 'OPTIONS') {
    if (origin && !originAllowed) {
      res.writeHead(403, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        Vary: 'Origin',
      });
      res.end(JSON.stringify({ ok: false, error: 'Origin not allowed' }));
      return;
    }
    const headers = {
      'Cache-Control': 'no-store',
      ...buildCorsHeaders(origin, { preflight: true }),
    };
    res.writeHead(204, headers);
    res.end();
    return;
  }

  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath.startsWith('/api/')) {
    const fetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
    if (
      (origin && !originAllowed) ||
      (req.method === 'POST' && !origin && fetchSite === 'cross-site')
    ) {
      res.writeHead(403, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        Vary: 'Origin',
      });
      res.end(JSON.stringify({ ok: false, error: 'Origin not allowed' }));
      return;
    }
  }

  try {
    if (req.method === 'GET' && urlPath === '/api/hid/status') {
      const list = await helper.request({ action: 'list' });
      const active = (list.endpoints || []).find((e) => e.featureReportByteLength === 91) || null;
      sendJson(
        res,
        200,
        {
          ok: true,
          platform: process.platform,
          bridgeVersion: '1.0.0',
          deviceConnected: Boolean(active),
          activeEndpoint: active,
          endpoints: list.endpoints || [],
        },
        origin,
      );
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/hid/send') {
      const body = await readBody(req);
      const reportId = Number(body.reportId ?? 0);
      if (!Number.isInteger(reportId) || reportId < 0 || reportId > 255) {
        sendJson(
          res,
          400,
          { ok: false, error: 'reportId must be an integer between 0 and 255' },
          origin,
        );
        return;
      }
      const payloadHex = String(body.payloadHex || '');
      if (!/^[0-9a-fA-F]{180}$/.test(payloadHex)) {
        sendJson(
          res,
          400,
          { ok: false, error: 'payloadHex must be 180 hex characters (90 bytes)' },
          origin,
        );
        return;
      }
      const r = await helper.request({ action: 'send', reportId, payloadHex });
      sendJson(res, r.ok ? 200 : 502, r, origin);
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/hid/receive') {
      const body = await readBody(req);
      const reportId = Number(body.reportId ?? 0);
      if (!Number.isInteger(reportId) || reportId < 0 || reportId > 255) {
        sendJson(
          res,
          400,
          { ok: false, error: 'reportId must be an integer between 0 and 255' },
          origin,
        );
        return;
      }
      const r = await helper.request({ action: 'receive', reportId });
      sendJson(res, r.ok ? 200 : 502, r, origin);
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/hid/reset') {
      const r = await helper.request({ action: 'reset' });
      sendJson(res, 200, r, origin);
      return;
    }

    if (SERVE_DIST) {
      serveStatic(urlPath, res);
      return;
    }

    if (req.method === 'GET' && (urlPath === '/' || urlPath === '/index.html')) {
      const address = server.address();
      const boundPort = typeof address === 'object' && address ? address.port : PORT;
      sendStandaloneLanding(res, boundPort);
      return;
    }

    sendJson(res, 404, { ok: false, error: 'Unknown route' }, origin);
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    sendJson(
      res,
      status,
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      origin,
    );
  }
});

let shuttingDown = false;
function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  helper.stop();
  server.closeIdleConnections?.();
  server.close(() => process.exit(exitCode));
  setTimeout(() => {
    server.closeAllConnections?.();
    process.exit(exitCode);
  }, 750).unref();
}

server.on('error', (err) => {
  const code = err && typeof err === 'object' ? err.code : '';
  if (code === 'EADDRINUSE') {
    console.error(`[HID Bridge] Port ${PORT} on ${HOST} is already in use.`);
  } else {
    console.error(`[HID Bridge] Server error: ${err instanceof Error ? err.message : String(err)}`);
  }
  helper.stop();
  process.exit(1);
});

ensureHelperCompiled();
server.listen(PORT, HOST, () => {
  const address = server.address();
  const boundPort = typeof address === 'object' && address ? address.port : PORT;
  console.log(`[HID Bridge] Listening at http://${HOST}:${boundPort}`);
  if (SERVE_DIST) {
    console.log(`[HID Bridge] Open http://${HOST}:${boundPort} in your browser`);
  } else {
    console.log(`[HID Bridge] Open ${GITHUB_PAGES_APP_URL} or click Retry Bridge`);
  }
});

for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP']) {
  process.on(sig, () => shutdown(0));
}
process.on('exit', () => {
  helper.stop();
});
