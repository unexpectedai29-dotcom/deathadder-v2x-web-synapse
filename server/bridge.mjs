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
const PORT = Number(process.env.BRIDGE_PORT || process.env.PORT || 41932);
const SERVE_DIST = process.argv.includes('--serve-dist');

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
      this.rl = null;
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
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > 65536) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

const ALLOWED_CORS_ORIGIN_RE =
  /^(?:https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?|https:\/\/[^\s/?#]+)$/i;

function buildCorsHeaders(origin, { preflight = false } = {}) {
  const headers = {
    Vary: 'Origin',
  };
  if (origin && ALLOWED_CORS_ORIGIN_RE.test(origin)) {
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
  const cleanPath = reqPath === '/' ? '/index.html' : reqPath.split('?')[0];
  const fullPath = path.resolve(distDir, `.${cleanPath}`);
  if (
    !fullPath.startsWith(distDir) ||
    !fs.existsSync(fullPath) ||
    fs.statSync(fullPath).isDirectory()
  ) {
    const fallback = path.join(distDir, 'index.html');
    if (fs.existsSync(fallback)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      fs.createReadStream(fallback).pipe(res);
      return;
    }
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const ext = path.extname(fullPath);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(fullPath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  if (req.method === 'OPTIONS') {
    const headers = {
      'Cache-Control': 'no-store',
      ...buildCorsHeaders(origin, { preflight: true }),
    };
    res.writeHead(204, headers);
    res.end();
    return;
  }

  const urlPath = (req.url || '/').split('?')[0];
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

    sendJson(res, 404, { ok: false, error: 'Unknown route' }, origin);
  } catch (err) {
    sendJson(
      res,
      500,
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      origin,
    );
  }
});

ensureHelperCompiled();
server.listen(PORT, HOST, () => {
  console.log(`[HID Bridge] Listening at http://${HOST}:${PORT}`);
  if (SERVE_DIST) {
    console.log(`[HID Bridge] Open http://${HOST}:${PORT} in your browser`);
  }
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    helper.stop();
    server.close(() => process.exit(0));
  });
}
