import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildRazerReport,
  calculateRazerCrc,
  parseRazerReport,
  RazerStatus,
  V2X_COMMANDS,
} from '../protocol/razerReport';
import {
  type HidTransport,
  matchDpiStageIndex,
  V2XDeviceClient,
} from '../protocol/v2xDeviceClient';
import {
  createBridgeTransport,
  DEFAULT_BRIDGE_ORIGIN,
  getPlatformCapabilities,
  isLoopbackHost,
  probeBridgeStatus,
  resolveBridgeBaseUrl,
  shouldAutoProbeBridge,
} from './bridgeTransport';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('isLoopbackHost', () => {
  it('accepts IPv4, localhost, and IPv6 loopback hosts', () => {
    expect(isLoopbackHost('127.0.0.1')).toBe(true);
    expect(isLoopbackHost('localhost')).toBe(true);
    expect(isLoopbackHost('LOCALHOST')).toBe(true);
    expect(isLoopbackHost('[::1]')).toBe(true);
    expect(isLoopbackHost('::1')).toBe(true);
  });

  it('rejects remote hosts, empty strings, and undefined', () => {
    expect(isLoopbackHost('octocat.github.io')).toBe(false);
    expect(isLoopbackHost('synapse-web.pages.dev')).toBe(false);
    expect(isLoopbackHost('synapse-web.vercel.app')).toBe(false);
    expect(isLoopbackHost('')).toBe(false);
    expect(isLoopbackHost(undefined)).toBe(false);
  });
});

describe('resolveBridgeBaseUrl', () => {
  it('returns empty string for loopback origins so local server/proxy stays same-origin', () => {
    expect(resolveBridgeBaseUrl(new URL('http://127.0.0.1:41932/'))).toBe('');
    expect(resolveBridgeBaseUrl(new URL('http://127.0.0.1:41940/'))).toBe('');
    expect(resolveBridgeBaseUrl(new URL('http://localhost:5173/'))).toBe('');
    expect(resolveBridgeBaseUrl(new URL('http://[::1]:5173/'))).toBe('');
    expect(resolveBridgeBaseUrl({ hostname: '::1', protocol: 'http:' })).toBe('');
  });

  it('returns local bridge origin for GitHub Pages subpath, Cloudflare Pages, and Vercel URLs', () => {
    expect(
      resolveBridgeBaseUrl(new URL('https://octocat.github.io/deathadder-v2x-web-synapse/')),
    ).toBe(DEFAULT_BRIDGE_ORIGIN);
    expect(resolveBridgeBaseUrl(new URL('https://deathadder-v2x.pages.dev/'))).toBe(
      DEFAULT_BRIDGE_ORIGIN,
    );
    expect(resolveBridgeBaseUrl(new URL('https://deathadder-v2x.vercel.app/'))).toBe(
      DEFAULT_BRIDGE_ORIGIN,
    );
    expect(resolveBridgeBaseUrl()).toBe(DEFAULT_BRIDGE_ORIGIN);
  });
});

describe('shouldAutoProbeBridge', () => {
  it('auto-probes on loopback origins', () => {
    expect(shouldAutoProbeBridge(new URL('http://127.0.0.1:41932/'))).toBe(true);
    expect(shouldAutoProbeBridge(new URL('http://localhost:5173/'))).toBe(true);
    expect(shouldAutoProbeBridge(new URL('http://[::1]:41940/'))).toBe(true);
    expect(shouldAutoProbeBridge({ hostname: '::1', search: '' })).toBe(true);
  });

  it('skips auto-probe on remote HTTPS hosts unless ?bridge=1 is explicitly passed', () => {
    expect(
      shouldAutoProbeBridge(new URL('https://octocat.github.io/deathadder-v2x-web-synapse/')),
    ).toBe(false);
    expect(shouldAutoProbeBridge(new URL('https://deathadder-v2x.pages.dev/'))).toBe(false);
    expect(shouldAutoProbeBridge(new URL('https://deathadder-v2x.vercel.app/?bridge=0'))).toBe(
      false,
    );

    expect(
      shouldAutoProbeBridge(
        new URL('https://octocat.github.io/deathadder-v2x-web-synapse/?bridge=1'),
      ),
    ).toBe(true);
    expect(
      shouldAutoProbeBridge(new URL('https://deathadder-v2x.pages.dev/?tab=power&bridge=1')),
    ).toBe(true);
    expect(shouldAutoProbeBridge(new URL('https://deathadder-v2x.vercel.app/?bridge=1'))).toBe(
      true,
    );
  });
});

describe('probeBridgeStatus', () => {
  it('requests resolved status URL with no-store and an AbortSignal timeout', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          platform: 'win32',
          bridgeVersion: '1.0.0',
          deviceConnected: true,
          activeEndpoint: null,
          endpoints: [],
        }),
        {
          status: 200,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const status = await probeBridgeStatus(
      new URL('https://octocat.github.io/deathadder-v2x-web-synapse/?bridge=1'),
    );

    expect(status?.ok).toBe(true);
    expect(status?.deviceConnected).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://127.0.0.1:41932/api/hid/status');
    expect(init.cache).toBe('no-store');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('returns null without throwing when static host returns HTML 200 SPA fallback', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('<!doctype html><html><body>SPA</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(probeBridgeStatus(new URL('http://127.0.0.1:41932/'))).resolves.toBeNull();
    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/hid/status');
  });

  it('returns null on 404, ok:false, invalid JSON, or rejected network probes', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('Not found', { status: 404 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: false }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response('{not-json', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);

    const loc = new URL('http://localhost:5173/');
    await expect(probeBridgeStatus(loc)).resolves.toBeNull();
    await expect(probeBridgeStatus(loc)).resolves.toBeNull();
    await expect(probeBridgeStatus(loc)).resolves.toBeNull();
    await expect(probeBridgeStatus(loc)).resolves.toBeNull();
  });
});

describe('createBridgeTransport JSON guards', () => {
  it('guards non-JSON error responses in sendFeatureReport and receiveFeatureReport', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response('<html>502 Bad Gateway</html>', {
          status: 502,
          headers: { 'content-type': 'text/html' },
        }),
      )
      .mockResolvedValueOnce(
        new Response('Not Found', {
          status: 404,
          headers: { 'content-type': 'text/plain' },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const transport = createBridgeTransport(new URL('https://deathadder-v2x.pages.dev/'));
    await expect(transport.sendFeatureReport(0, new Uint8Array(90))).rejects.toThrow(
      /HID send failed \(502\): expected JSON response/,
    );
    await expect(transport.receiveFeatureReport(0)).rejects.toThrow(
      /HID receive failed \(404\): expected JSON response/,
    );

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:41932/api/hid/send');
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:41932/api/hid/receive');
  });

  it('surfaces bridge JSON error messages and decodes valid payloadHex replies', async () => {
    const replyHex = '02'.padEnd(180, '0');
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: false, error: 'Device handle closed' }), {
          status: 502,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, payloadHex: replyHex }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const transport = createBridgeTransport(new URL('http://127.0.0.1:41932/'));
    await expect(transport.sendFeatureReport(0, new Uint8Array(90))).rejects.toThrow(
      'Device handle closed',
    );

    const bytes = await transport.receiveFeatureReport(0);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBe(90);
    expect(bytes[0]).toBe(0x02);
  });
});

describe('getPlatformCapabilities', () => {
  it('detects Desktop WebHID on macOS/Linux HTTPS', () => {
    const caps = getPlatformCapabilities(
      {
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/135.0.0.0 Safari/537.36',
        platform: 'MacIntel',
        hid: { requestDevice: vi.fn() },
      },
      new URL('https://deathadder-v2x.vercel.app/'),
    );

    expect(caps).toEqual({
      hasWebHid: true,
      isAndroid: false,
      isWindows: false,
      isLoopback: false,
      isSecureContext: true,
    });
  });

  it('detects Windows loopback bridge environment', () => {
    const caps = getPlatformCapabilities(
      {
        userAgent:
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/135.0.0.0 Safari/537.36',
        platform: 'Win32',
      },
      new URL('http://127.0.0.1:41932/'),
    );

    expect(caps).toEqual({
      hasWebHid: false,
      isAndroid: false,
      isWindows: true,
      isLoopback: true,
      isSecureContext: true,
    });
  });

  it('detects Android Chrome without WebHID', () => {
    const caps = getPlatformCapabilities(
      {
        userAgent:
          'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/135.0.0.0 Mobile Safari/537.36',
        platform: 'Linux armv81',
        userAgentData: { platform: 'Android', mobile: true },
      },
      new URL('https://octocat.github.io/deathadder-v2x-web-synapse/'),
    );

    expect(caps).toEqual({
      hasWebHid: false,
      isAndroid: true,
      isWindows: false,
      isLoopback: false,
      isSecureContext: true,
    });
  });

  it('marks non-loopback HTTP origins as insecure contexts', () => {
    const caps = getPlatformCapabilities(
      { userAgent: 'Mozilla/5.0 (X11; Linux x86_64)', platform: 'Linux x86_64', hid: {} },
      new URL('http://192.168.1.50:5173/'),
    );

    expect(caps).toEqual({
      hasWebHid: true,
      isAndroid: false,
      isWindows: false,
      isLoopback: false,
      isSecureContext: false,
    });
  });
});

function createTelemetryMockTransport(options?: {
  dpi?: { x: number; y: number };
  batteryRaw?: number;
  onSend?: (commandClass: number, commandId: number) => Promise<void> | void;
}) {
  const sentCommands: Array<{ commandClass: number; commandId: number }> = [];
  let lastTx: Uint8Array = new Uint8Array(90);

  const state = {
    dpi: options?.dpi ?? { x: 800, y: 800 },
    batteryRaw: options?.batteryRaw ?? 204,
  };

  const transport: HidTransport = {
    id: 'demo',
    displayName: 'Telemetry Mock',
    isWirelessReceiver: false,
    async sendFeatureReport(_reportId: number, payload90: Uint8Array): Promise<void> {
      lastTx = payload90.slice();
      const parsed = parseRazerReport(payload90);
      sentCommands.push({
        commandClass: parsed.header.commandClass,
        commandId: parsed.header.commandId,
      });
      await options?.onSend?.(parsed.header.commandClass, parsed.header.commandId);
    },
    async receiveFeatureReport(): Promise<Uint8Array> {
      const tx = parseRazerReport(lastTx);
      const reply = buildRazerReport(
        {
          dataSize: tx.header.dataSize,
          commandClass: tx.header.commandClass,
          commandId: tx.header.commandId,
          label: 'mock',
        },
        [],
        { transactionId: tx.header.transactionId },
      );
      reply[0] = RazerStatus.Successful;
      if (
        tx.header.commandClass === V2X_COMMANDS.getDpiXY.commandClass &&
        tx.header.commandId === V2X_COMMANDS.getDpiXY.commandId
      ) {
        reply[8] = 0x01;
        reply[9] = (state.dpi.x >> 8) & 0xff;
        reply[10] = state.dpi.x & 0xff;
        reply[11] = (state.dpi.y >> 8) & 0xff;
        reply[12] = state.dpi.y & 0xff;
      } else if (
        tx.header.commandClass === V2X_COMMANDS.getBatteryLevel.commandClass &&
        tx.header.commandId === V2X_COMMANDS.getBatteryLevel.commandId
      ) {
        reply[8] = 0x00;
        reply[9] = state.batteryRaw & 0xff;
      }
      reply[88] = calculateRazerCrc(reply);
      return reply;
    },
  };

  return { transport, sentCommands, state };
}

describe('V2XDeviceClient.pollTelemetry', () => {
  it('reads only getDpiXY (0x04/0x85) and getBatteryLevel (0x07/0x80) and matches DPI stage', async () => {
    const stages = [
      { x: 400, y: 400 },
      { x: 800, y: 800 },
      { x: 1600, y: 1600 },
      { x: 3200, y: 3200 },
    ];
    const { transport, sentCommands, state } = createTelemetryMockTransport({
      dpi: { x: 1600, y: 1600 },
      batteryRaw: 204, // ~80%
    });
    const client = new V2XDeviceClient(transport);

    let nowMs = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => {
      nowMs += 12;
      return nowMs;
    });

    const telemetry = await client.pollTelemetry(stages);
    expect(telemetry).not.toBeNull();
    expect(telemetry?.activeDpi).toEqual({ x: 1600, y: 1600 });
    expect(telemetry?.activeStageIndex).toBe(3);
    expect(telemetry?.batteryRaw).toBe(204);
    expect(telemetry?.batteryPercent).toBe(80);
    expect(telemetry?.rttMs).toBeGreaterThan(0);
    expect(sentCommands).toEqual([
      { commandClass: 0x04, commandId: 0x85 },
      { commandClass: 0x07, commandId: 0x80 },
    ]);

    // Simulate physical DPI- button press on mouse to stage 1 (400x400)
    state.dpi = { x: 400, y: 400 };
    const updated = await client.pollTelemetry(stages);
    expect(updated?.activeStageIndex).toBe(1);

    // Unmatched custom DPI returns null stage index rather than clobbering
    state.dpi = { x: 1250, y: 1250 };
    const unmatched = await client.pollTelemetry(stages);
    expect(unmatched?.activeDpi).toEqual({ x: 1250, y: 1250 });
    expect(unmatched?.activeStageIndex).toBeNull();
  });

  it('skips polling when busy flag is true or a write/poll is already in flight', async () => {
    let releaseWrite!: () => void;
    const writeGate = new Promise<void>((resolve) => {
      releaseWrite = resolve;
    });

    const { transport, sentCommands } = createTelemetryMockTransport({
      onSend: async (commandClass, commandId) => {
        if (commandClass === 0x04 && commandId === 0x05) {
          await writeGate;
        }
      },
    });
    const client = new V2XDeviceClient(transport);

    // Explicit busy flag skips immediately
    await expect(client.pollTelemetry(undefined, { busy: true })).resolves.toBeNull();
    expect(sentCommands).toHaveLength(0);

    // In-flight write blocks concurrent pollTelemetry()
    const writePromise = client.setDpiXY(1600, 1600);
    expect(client.isBusy()).toBe(true);
    await expect(client.pollTelemetry()).resolves.toBeNull();
    expect(sentCommands).toEqual([{ commandClass: 0x04, commandId: 0x05 }]);

    releaseWrite();
    await writePromise;
    expect(client.isBusy()).toBe(false);

    // Concurrent pollTelemetry() calls do not overlap
    let releasePoll!: () => void;
    const pollGate = new Promise<void>((resolve) => {
      releasePoll = resolve;
    });
    const slowMock = createTelemetryMockTransport({
      onSend: async () => {
        await pollGate;
      },
    });
    const slowClient = new V2XDeviceClient(slowMock.transport);
    const firstPoll = slowClient.pollTelemetry();
    await expect(slowClient.pollTelemetry()).resolves.toBeNull();
    releasePoll();
    await expect(firstPoll).resolves.not.toBeNull();
  });

  it('matchDpiStageIndex handles empty/missing stages and exact X/Y matching', () => {
    expect(matchDpiStageIndex({ x: 800, y: 800 })).toBeNull();
    expect(matchDpiStageIndex({ x: 800, y: 800 }, [])).toBeNull();
    expect(
      matchDpiStageIndex({ x: 800, y: 1000 }, [
        { x: 800, y: 800 },
        { x: 800, y: 1000 },
      ]),
    ).toBe(2);
  });
});
