import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const bridge = spawn(process.execPath, [path.join(__dirname, 'bridge.mjs')], {
  cwd: rootDir,
  stdio: 'inherit',
  windowsHide: true,
});

const viteBin = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');
const web = spawn(process.execPath, [viteBin], {
  cwd: rootDir,
  stdio: 'inherit',
  windowsHide: false,
});

function shutdown(code = 0) {
  bridge.kill();
  web.kill();
  process.exit(code);
}

bridge.on('exit', (code) => {
  if (code) shutdown(code);
});
web.on('exit', (code) => shutdown(code ?? 0));
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
