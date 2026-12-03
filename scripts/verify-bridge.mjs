import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const bridgeScript = path.join(rootDir, 'server', 'bridge.mjs');
const publicZipPath = path.join(rootDir, 'public', 'downloads', 'Synapse-Web-Bridge.zip');
const distZipPath = path.join(rootDir, 'dist', 'downloads', 'Synapse-Web-Bridge.zip');

const ALLOWED_GH_ORIGIN = 'https://unexpectedai29-dotcom.github.io';

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

function httpRequest({ port, method = 'GET', pathName = '/', headers = {}, body = '' }) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        method,
        path: pathName,
        headers,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function assertPortClosed(port, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (true) {
    const isOpen = await new Promise((resolve) => {
      const s = net.connect(port, '127.0.0.1', () => {
        s.destroy();
        resolve(true);
      });
      s.on('error', () => resolve(false));
      s.setTimeout(300, () => {
        s.destroy();
        resolve(false);
      });
    });
    if (!isOpen) return;
    if (Date.now() >= deadline) {
      throw new Error(`Expected 127.0.0.1:${port} to be closed, but connection succeeded`);
    }
    await new Promise((r) => setTimeout(r, 50));
  }
}

function startNodeBridge({
  scriptPath = bridgeScript,
  cwd = rootDir,
  port = 0,
  extraArgs = [],
} = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [scriptPath, ...extraArgs], {
      cwd,
      env: { ...process.env, BRIDGE_PORT: String(port) },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill();
        reject(
          new Error(`Timed out waiting for bridge startup.\nstdout=${stdout}\nstderr=${stderr}`),
        );
      }
    }, 10_000);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
      const match = stdout.match(/Listening at http:\/\/127\.0\.0\.1:(\d+)/);
      if (match && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ child, port: Number(match[1]) });
      }
    });

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });

    child.on('exit', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(new Error(`Bridge exited early (${code}).\nstdout=${stdout}\nstderr=${stderr}`));
      }
    });
  });
}

async function stopChildCleanly(child) {
  if (!child || child.exitCode !== null) return;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error('Bridge process did not exit cleanly within 3000ms'));
    }, 3000);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    child.kill('SIGTERM');
  });
}

function killListeningPidOnPort(port) {
  if (process.platform !== 'win32' || !port) return;
  let out = '';
  try {
    out = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `@(Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess) -join [Environment]::NewLine; exit 0`,
      ],
      { encoding: 'utf8', windowsHide: true },
    );
  } catch {
    return;
  }
  const pids = out
    .split(/\r?\n/)
    .map((line) => Number(line.trim()))
    .filter((pid) => Number.isInteger(pid) && pid > 0);
  for (const pid of pids) {
    try {
      execFileSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
      });
    } catch {
      // Ignore already-exited PIDs
    }
  }
}

async function verifyHttpPnaAndCors(port, label) {
  // 1. Chrome PNA + CORS preflight for GET /api/hid/status from GitHub Pages
  const preflightStatus = await httpRequest({
    port,
    method: 'OPTIONS',
    pathName: '/api/hid/status',
    headers: {
      Origin: ALLOWED_GH_ORIGIN,
      'Access-Control-Request-Method': 'GET',
      'Access-Control-Request-Private-Network': 'true',
    },
  });
  assert.equal(preflightStatus.status, 204, `[${label}] PNA OPTIONS /status should return 204`);
  assert.equal(
    preflightStatus.headers['access-control-allow-origin'],
    ALLOWED_GH_ORIGIN,
    `[${label}] PNA OPTIONS should echo GitHub Pages origin`,
  );
  assert.equal(
    preflightStatus.headers['access-control-allow-private-network'],
    'true',
    `[${label}] PNA OPTIONS must return Access-Control-Allow-Private-Network: true`,
  );
  assert.match(
    String(preflightStatus.headers['access-control-allow-methods'] || ''),
    /GET.*POST.*OPTIONS/,
  );
  assert.match(
    String(preflightStatus.headers['access-control-allow-headers'] || ''),
    /Content-Type/i,
  );
  assert.match(
    String(preflightStatus.headers.vary || '').toLowerCase(),
    /access-control-request-private-network/,
  );

  // 2. Chrome PNA + CORS preflight for POST /api/hid/send
  const preflightSend = await httpRequest({
    port,
    method: 'OPTIONS',
    pathName: '/api/hid/send',
    headers: {
      Origin: ALLOWED_GH_ORIGIN,
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type',
      'Access-Control-Request-Private-Network': 'true',
    },
  });
  assert.equal(preflightSend.status, 204, `[${label}] PNA OPTIONS /send should return 204`);
  assert.equal(preflightSend.headers['access-control-allow-origin'], ALLOWED_GH_ORIGIN);
  assert.equal(preflightSend.headers['access-control-allow-private-network'], 'true');

  // 3. Allowed GET /api/hid/status from GitHub Pages and loopback origins
  for (const allowedOrigin of [
    ALLOWED_GH_ORIGIN,
    'http://127.0.0.1:41940',
    'http://localhost:5173',
    'http://[::1]:5173',
  ]) {
    const res = await httpRequest({
      port,
      method: 'GET',
      pathName: '/api/hid/status',
      headers: { Origin: allowedOrigin },
    });
    assert.equal(res.status, 200, `[${label}] GET /status for ${allowedOrigin} should be 200`);
    assert.equal(res.headers['access-control-allow-origin'], allowedOrigin);
    assert.equal(res.headers['access-control-allow-private-network'], 'true');
    const json = JSON.parse(res.body);
    assert.equal(json.ok, true);
    assert.equal(json.bridgeVersion, '1.0.0');
    assert.equal(typeof json.deviceConnected, 'boolean');
    assert.ok(Array.isArray(json.endpoints));
  }

  // 4. Disallowed origins rejected with 403 and NO CORS/PNA headers
  for (const evilOrigin of [
    'https://evil.example',
    'https://attacker.github.io',
    'http://unexpectedai29-dotcom.github.io',
    'https://unexpectedai29-dotcom.github.io/',
    'null',
  ]) {
    const optRes = await httpRequest({
      port,
      method: 'OPTIONS',
      pathName: '/api/hid/status',
      headers: {
        Origin: evilOrigin,
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Private-Network': 'true',
      },
    });
    assert.equal(optRes.status, 403, `[${label}] OPTIONS for ${evilOrigin} must be 403`);
    assert.equal(optRes.headers['access-control-allow-origin'], undefined);
    assert.equal(optRes.headers['access-control-allow-private-network'], undefined);

    const postRes = await httpRequest({
      port,
      method: 'POST',
      pathName: '/api/hid/send',
      headers: { Origin: evilOrigin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ reportId: 0, payloadHex: '00'.repeat(90) }),
    });
    assert.equal(postRes.status, 403, `[${label}] POST for ${evilOrigin} must be 403`);
    assert.equal(postRes.headers['access-control-allow-origin'], undefined);
  }

  // 5. Validation guards on /api/hid/send
  const badPayload = await httpRequest({
    port,
    method: 'POST',
    pathName: '/api/hid/send',
    headers: { Origin: ALLOWED_GH_ORIGIN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ reportId: 0, payloadHex: 'abcd' }),
  });
  assert.equal(badPayload.status, 400, `[${label}] short payloadHex must return 400`);
  assert.equal(badPayload.headers['access-control-allow-origin'], ALLOWED_GH_ORIGIN);

  const badReportId = await httpRequest({
    port,
    method: 'POST',
    pathName: '/api/hid/send',
    headers: { Origin: ALLOWED_GH_ORIGIN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ reportId: -1, payloadHex: '00'.repeat(90) }),
  });
  assert.equal(badReportId.status, 400, `[${label}] negative reportId must return 400`);
}

function resolveChromiumExe() {
  const envPath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  if (envPath && fs.existsSync(envPath)) return envPath;
  const defaultExec = chromium.executablePath();
  if (defaultExec && fs.existsSync(defaultExec)) return defaultExec;
  const edge = path.join(
    process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
    'Microsoft',
    'Edge',
    'Application',
    'msedge.exe',
  );
  if (fs.existsSync(edge)) return edge;
  const chrome = path.join(
    process.env.ProgramFiles || 'C:\\Program Files',
    'Google',
    'Chrome',
    'Application',
    'chrome.exe',
  );
  if (fs.existsSync(chrome)) return chrome;
  return undefined;
}

async function verifyPlaywrightChromiumPna(port) {
  const executablePath = resolveChromiumExe();
  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
  });
  try {
    // 1. Verify Local Network Access permission enforcement when granted on GitHub Pages origin
    const grantedContext = await browser.newContext();
    await grantedContext.grantPermissions(['local-network-access'], {
      origin: ALLOWED_GH_ORIGIN,
    });
    const page = await grantedContext.newPage();
    const consoleErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    // Serve only the GitHub Pages origin document; let http://127.0.0.1:<port> hit the real bridge.
    await page.route(`${ALLOWED_GH_ORIGIN}/**`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: '<!doctype html><html><body>pna-test</body></html>',
      });
    });

    await page.goto(`${ALLOWED_GH_ORIGIN}/deathadder-v2x-web-synapse/`);

    const result = await page.evaluate(async (bridgePort) => {
      const statusRes = await fetch(`http://127.0.0.1:${bridgePort}/api/hid/status`, {
        cache: 'no-store',
      });
      const statusJson = await statusRes.json();

      // POST with Content-Type: application/json forces a real browser OPTIONS CORS/PNA preflight.
      const resetRes = await fetch(`http://127.0.0.1:${bridgePort}/api/hid/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      const resetJson = await resetRes.json();

      return {
        statusCode: statusRes.status,
        statusJson,
        resetStatus: resetRes.status,
        resetJson,
      };
    }, port);

    assert.equal(result.statusCode, 200);
    assert.equal(result.statusJson.ok, true);
    assert.equal(result.resetStatus, 200);
    assert.equal(result.resetJson.ok, true);
    assert.deepEqual(
      consoleErrors,
      [],
      `Unexpected Chromium console errors: ${consoleErrors.join('; ')}`,
    );
    await grantedContext.close();

    // 2. Verify disallowed origin is blocked even if local-network-access is granted
    const evilOrigin = 'https://evil.example';
    const evilContext = await browser.newContext();
    await evilContext.grantPermissions(['local-network-access'], { origin: evilOrigin });
    const evilPage = await evilContext.newPage();
    await evilPage.route(`${evilOrigin}/**`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: '<!doctype html><html><body>evil</body></html>',
      });
    });
    await evilPage.goto(`${evilOrigin}/`);
    const evilBlocked = await evilPage.evaluate(async (bridgePort) => {
      try {
        await fetch(`http://127.0.0.1:${bridgePort}/api/hid/status`, { cache: 'no-store' });
        return false;
      } catch {
        return true;
      }
    }, port);
    assert.equal(evilBlocked, true, 'Disallowed HTTPS origin must fail CORS in Chromium');
    await evilContext.close();
  } finally {
    await browser.close();
  }
}

async function verifyPackagedWindowsBridge() {
  assert.ok(fs.existsSync(publicZipPath), `Missing ${publicZipPath}`);
  assert.ok(fs.existsSync(distZipPath), `Missing ${distZipPath}`);
  assert.ok(
    fs.readFileSync(publicZipPath).equals(fs.readFileSync(distZipPath)),
    'public/downloads/Synapse-Web-Bridge.zip and dist/downloads/Synapse-Web-Bridge.zip must match',
  );

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'synapse-bridge-smoke-'));
  let dotnetPort = 0;
  let nodeBatPort = 0;

  try {
    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `Expand-Archive -LiteralPath '${distZipPath.replace(/'/g, "''")}' -DestinationPath '${tmpDir.replace(/'/g, "''")}' -Force`,
      ],
      { stdio: 'pipe', windowsHide: true },
    );

    const extractedBat = path.join(tmpDir, 'Start-Synapse-Web.bat');
    const extractedReadme = path.join(tmpDir, 'README-Windows-Bridge.txt');
    const extractedBridge = path.join(tmpDir, 'server', 'bridge.mjs');
    const extractedCs = path.join(tmpDir, 'server', 'RazerHidHelper.cs');

    assert.ok(fs.existsSync(extractedBat), 'Extracted Start-Synapse-Web.bat missing');
    assert.ok(fs.existsSync(extractedReadme), 'Extracted README-Windows-Bridge.txt missing');
    assert.ok(fs.existsSync(extractedBridge), 'Extracted server/bridge.mjs missing');
    assert.ok(fs.existsSync(extractedCs), 'Extracted server/RazerHidHelper.cs missing');
    assert.ok(
      fs.readFileSync(extractedBat, 'utf8').includes('\r\n'),
      'Extracted Start-Synapse-Web.bat must preserve CRLF line endings',
    );

    // 1. Smoke test extracted Start-Synapse-Web.bat in zero-Node .NET fallback mode
    dotnetPort = await getFreePort();
    execFileSync('cmd.exe', ['/c', extractedBat], {
      cwd: tmpDir,
      env: {
        ...process.env,
        BRIDGE_PORT: String(dotnetPort),
        SYNAPSE_BRIDGE_FORCE_DOTNET: '1',
        SYNAPSE_BRIDGE_NO_BROWSER: '1',
        SYNAPSE_BRIDGE_NO_PAUSE: '1',
      },
      stdio: 'ignore',
      timeout: 25_000,
      windowsHide: true,
    });

    const compiledExe = path.join(tmpDir, 'server', 'bin', 'razer-hid-helper.exe');
    assert.ok(fs.existsSync(compiledExe), 'Dotnet fallback must compile razer-hid-helper.exe');
    await verifyHttpPnaAndCors(dotnetPort, 'dotnet-fallback');

    const landingRes = await httpRequest({ port: dotnetPort, method: 'GET', pathName: '/' });
    assert.equal(landingRes.status, 200);
    assert.match(landingRes.body, /Windows HID Bridge Running/);

    // Verify --probe exit code 0 when running
    execFileSync(compiledExe, ['--probe', String(dotnetPort), '--wait-ms', '500'], {
      cwd: tmpDir,
      stdio: 'pipe',
      timeout: 5_000,
      windowsHide: true,
    });

    killListeningPidOnPort(dotnetPort);
    await assertPortClosed(dotnetPort);

    // 2. Smoke test extracted Start-Synapse-Web.bat in Node.js mode
    nodeBatPort = await getFreePort();
    execFileSync('cmd.exe', ['/c', extractedBat], {
      cwd: tmpDir,
      env: {
        ...process.env,
        BRIDGE_PORT: String(nodeBatPort),
        SYNAPSE_BRIDGE_NO_BROWSER: '1',
        SYNAPSE_BRIDGE_NO_PAUSE: '1',
      },
      stdio: 'ignore',
      timeout: 25_000,
      windowsHide: true,
    });

    await verifyHttpPnaAndCors(nodeBatPort, 'zip-node-launcher');
    killListeningPidOnPort(nodeBatPort);
    await assertPortClosed(nodeBatPort);
  } finally {
    if (dotnetPort) killListeningPidOnPort(dotnetPort);
    if (nodeBatPort) killListeningPidOnPort(nodeBatPort);
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 12, retryDelay: 150 });
    } catch {
      // Fallback cleanup if Windows Defender or handle release lingers briefly
      await new Promise((r) => setTimeout(r, 400));
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 12, retryDelay: 150 });
    }
  }
}

async function main() {
  const { child, port } = await startNodeBridge({ port: 0 });
  try {
    await verifyHttpPnaAndCors(port, 'node-bridge');
    console.log(`[verify-bridge] Node HTTP/CORS/PNA verification passed on 127.0.0.1:${port}`);

    await verifyPlaywrightChromiumPna(port);
    console.log(
      `[verify-bridge] Playwright Chromium cross-origin PNA verification passed (${ALLOWED_GH_ORIGIN} -> 127.0.0.1:${port})`,
    );
  } finally {
    await stopChildCleanly(child);
    await assertPortClosed(port);
  }
  console.log('[verify-bridge] Clean shutdown verified (no stray port left open)');

  if (process.platform === 'win32') {
    await verifyPackagedWindowsBridge();
    console.log(
      '[verify-bridge] Packaged Synapse-Web-Bridge.zip smoke test passed (both .NET zero-Node fallback and Node launcher)',
    );
  }
}

await main();
