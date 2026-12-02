import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, defineConfig, devices } from '@playwright/test';

const E2E_PORT = 41940;
const BASE_URL = `http://127.0.0.1:${E2E_PORT}`;

function findCachedPlaywrightChromium(): string | undefined {
  const roots = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'ms-playwright') : undefined,
    path.join(os.homedir(), '.cache', 'ms-playwright'),
    path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright'),
  ].filter((dir): dir is string => Boolean(dir));

  const relativeBins =
    process.platform === 'win32'
      ? [
          path.join('chrome-win64', 'chrome.exe'),
          path.join('chrome-win', 'chrome.exe'),
          path.join('chrome-headless-shell-win64', 'chrome-headless-shell.exe'),
        ]
      : process.platform === 'darwin'
        ? [
            path.join(
              'chrome-mac-arm64',
              'Google Chrome for Testing.app',
              'Contents',
              'MacOS',
              'Google Chrome for Testing',
            ),
            path.join(
              'chrome-mac',
              'Google Chrome for Testing.app',
              'Contents',
              'MacOS',
              'Google Chrome for Testing',
            ),
            path.join('chrome-headless-shell-mac-arm64', 'chrome-headless-shell'),
          ]
        : [
            path.join('chrome-linux', 'chrome'),
            path.join('chrome-headless-shell-linux', 'chrome-headless-shell'),
          ];

  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    const dirs = fs
      .readdirSync(root, { withFileTypes: true })
      .filter(
        (entry) => entry.isDirectory() && /^chromium(?:_headless_shell)?-\d+$/.test(entry.name),
      )
      .sort((a, b) => {
        const revA = Number(a.name.split('-').pop() ?? 0);
        const revB = Number(b.name.split('-').pop() ?? 0);
        return revB - revA;
      });

    for (const dir of dirs) {
      for (const rel of relativeBins) {
        const candidate = path.join(root, dir.name, rel);
        if (fs.existsSync(candidate)) {
          return candidate;
        }
      }
    }
  }

  return undefined;
}

function resolveLocalChromiumExecutable(): string | undefined {
  const envPath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  if (envPath && fs.existsSync(envPath)) {
    return envPath;
  }

  const defaultExec = chromium.executablePath();
  if (defaultExec && fs.existsSync(defaultExec)) {
    return defaultExec;
  }

  const cached = findCachedPlaywrightChromium();
  if (cached) {
    return cached;
  }

  const systemCandidates =
    process.platform === 'win32'
      ? [
          path.join(
            process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
            'Microsoft',
            'Edge',
            'Application',
            'msedge.exe',
          ),
          path.join(
            process.env.ProgramFiles || 'C:\\Program Files',
            'Microsoft',
            'Edge',
            'Application',
            'msedge.exe',
          ),
          path.join(
            process.env.ProgramFiles || 'C:\\Program Files',
            'Google',
            'Chrome',
            'Application',
            'chrome.exe',
          ),
          path.join(
            process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
            'Google',
            'Chrome',
            'Application',
            'chrome.exe',
          ),
          process.env.LOCALAPPDATA
            ? path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe')
            : '',
          process.env.LOCALAPPDATA
            ? path.join(
                process.env.LOCALAPPDATA,
                'BraveSoftware',
                'Brave-Browser',
                'Application',
                'brave.exe',
              )
            : '',
          path.join(
            process.env.ProgramFiles || 'C:\\Program Files',
            'BraveSoftware',
            'Brave-Browser',
            'Application',
            'brave.exe',
          ),
        ]
      : [
          '/usr/bin/chromium',
          '/usr/bin/chromium-browser',
          '/usr/bin/google-chrome',
          '/usr/bin/microsoft-edge',
          '/usr/bin/brave-browser',
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
          '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
        ];

  return systemCandidates.find((candidate) => Boolean(candidate) && fs.existsSync(candidate));
}

const executablePath = resolveLocalChromiumExecutable();

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 800 },
        ...(executablePath ? { launchOptions: { executablePath } } : {}),
      },
    },
  ],
  webServer: {
    command: 'node server/bridge.mjs --serve-dist',
    env: {
      BRIDGE_PORT: String(E2E_PORT),
    },
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 30_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
