import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createBridgeTransport,
  DEFAULT_BRIDGE_ORIGIN,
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
