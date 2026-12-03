import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'public', 'downloads');
const outZipPath = path.join(outDir, 'Synapse-Web-Bridge.zip');

// Fixed DOS timestamp (2026-01-01 00:00:00) so generated archives are deterministic across CI runs.
const DOS_TIME = 0x0000;
const DOS_DATE = 0x5c21;

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    crc = CRC32_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toCrlfBuffer(text) {
  return Buffer.from(text.replace(/\r?\n/g, '\r\n'), 'utf8');
}

function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const rawData = entry.data;
    const compressedData = zlib.deflateRawSync(rawData, { level: 9 });
    const useStore = compressedData.length >= rawData.length;
    const method = useStore ? 0 : 8;
    const payload = useStore ? rawData : compressedData;
    const checksum = crc32(rawData);

    const localHeader = Buffer.alloc(30 + nameBuf.length);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed to extract (2.0)
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(DOS_TIME, 10);
    localHeader.writeUInt16LE(DOS_DATE, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(rawData.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    nameBuf.copy(localHeader, 30);

    localParts.push(localHeader, payload);

    const centralHeader = Buffer.alloc(46 + nameBuf.length);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(0x031e, 4); // version made by (UNIX, 3.0)
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(DOS_TIME, 12);
    centralHeader.writeUInt16LE(DOS_DATE, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(rawData.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    nameBuf.copy(centralHeader, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + payload.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

const readmeTxt = [
  'Synapse Web — Standalone Windows HID Bridge (Razer DeathAdder V2 X HyperSpeed 1532:009C)',
  '========================================================================================',
  '',
  '1. Extract ALL files from this ZIP into a normal folder (for example, Downloads\\Synapse-Web-Bridge).',
  '2. Double-click Start-Synapse-Web.bat (no administrator rights or Node.js install required).',
  '   - If Node.js is installed, it launches server\\bridge.mjs.',
  '   - If Node.js is NOT installed, it automatically compiles and runs server\\RazerHidHelper.cs',
  '     using the built-in Windows .NET Framework csc.exe compiler.',
  '3. Once the bridge window says "Listening at http://127.0.0.1:41932", return to:',
  '   https://unexpectedai29-dotcom.github.io/deathadder-v2x-web-synapse/?bridge=1',
  '   (or click "Retry Bridge" in your open browser tab).',
  '4. If Chrome asks to allow access to local/loopback network devices, click Allow.',
  '',
  'Security notes:',
  '- Binds only to 127.0.0.1:41932 (never exposed to LAN/Wi-Fi).',
  '- Opens only Razer DeathAdder V2 X HyperSpeed MI_00 (FeatureReportByteLength=91) with desiredAccess=0.',
  '- Accepts CORS/PNA requests only from localhost/loopback and https://unexpectedai29-dotcom.github.io.',
  '',
].join('\n');

const entries = [
  {
    name: 'Start-Synapse-Web.bat',
    data: toCrlfBuffer(fs.readFileSync(path.join(rootDir, 'Start-Synapse-Web.bat'), 'utf8')),
  },
  {
    name: 'README-Windows-Bridge.txt',
    data: toCrlfBuffer(readmeTxt),
  },
  {
    name: 'server/bridge.mjs',
    data: fs.readFileSync(path.join(rootDir, 'server', 'bridge.mjs')),
  },
  {
    name: 'server/RazerHidHelper.cs',
    data: fs.readFileSync(path.join(rootDir, 'server', 'RazerHidHelper.cs')),
  },
];

fs.mkdirSync(outDir, { recursive: true });
const zipBuffer = buildZip(entries);
fs.writeFileSync(outZipPath, zipBuffer);

console.log(
  `[build-windows-bridge] Wrote ${path.relative(rootDir, outZipPath)} (${zipBuffer.length} bytes, ${entries.length} entries)`,
);
