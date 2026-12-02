import { bytesToHex, hexToBytes } from '../protocol/razerReport';
import type { HidEndpointDescriptor, HidTransport } from '../protocol/v2xDeviceClient';

export const DEFAULT_BRIDGE_ORIGIN = 'http://127.0.0.1:41932';
const BRIDGE_PROBE_TIMEOUT_MS = 1500;
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

export interface LocationLike {
  hostname?: string;
  protocol?: string;
  search?: string;
  origin?: string;
}

export interface NavigatorLike {
  userAgent?: string;
  platform?: string;
  userAgentData?: {
    platform?: string;
    mobile?: boolean;
  };
  hid?: unknown;
}

export interface PlatformCapabilities {
  hasWebHid: boolean;
  isAndroid: boolean;
  isWindows: boolean;
  isLoopback: boolean;
  isSecureContext: boolean;
}

export interface BridgeStatusResponse {
  ok: boolean;
  platform: string;
  bridgeVersion: string;
  deviceConnected: boolean;
  activeEndpoint: HidEndpointDescriptor | null;
  endpoints: HidEndpointDescriptor[];
}

function getDefaultLocation(): LocationLike | undefined {
  if (typeof window !== 'undefined' && window.location) {
    return window.location;
  }
  if (typeof location !== 'undefined') {
    return location;
  }
  return undefined;
}

export function isLoopbackHost(
  hostname: string | undefined = getDefaultLocation()?.hostname,
): boolean {
  const normalized = hostname?.trim().toLowerCase();
  if (!normalized) return false;
  return LOOPBACK_HOSTS.has(normalized);
}

export function resolveBridgeBaseUrl(
  locationLike: LocationLike | undefined = getDefaultLocation(),
): string {
  return isLoopbackHost(locationLike?.hostname) ? '' : DEFAULT_BRIDGE_ORIGIN;
}

function getDefaultNavigator(): NavigatorLike | undefined {
  if (typeof navigator !== 'undefined') {
    return navigator as NavigatorLike;
  }
  return undefined;
}

export function getPlatformCapabilities(
  nav: NavigatorLike | undefined = getDefaultNavigator(),
  loc?: LocationLike,
): PlatformCapabilities {
  const resolvedLoc = loc ?? getDefaultLocation();
  const isLoopback = isLoopbackHost(resolvedLoc?.hostname);
  const protocol = resolvedLoc?.protocol?.trim().toLowerCase();
  const globalSecure =
    loc === undefined &&
    typeof globalThis !== 'undefined' &&
    typeof (globalThis as { isSecureContext?: unknown }).isSecureContext === 'boolean'
      ? (globalThis as { isSecureContext: boolean }).isSecureContext
      : undefined;
  const isSecureContext = globalSecure ?? (protocol === 'https:' || isLoopback);

  const ua = nav?.userAgent ?? '';
  const uaPlatform = nav?.userAgentData?.platform ?? nav?.platform ?? '';
  const isAndroid = /android/i.test(ua) || /android/i.test(uaPlatform);
  const isWindows = !isAndroid && (/windows/i.test(ua) || /^win/i.test(uaPlatform));
  const hasWebHid = Boolean(nav?.hid);

  return {
    hasWebHid,
    isAndroid,
    isWindows,
    isLoopback,
    isSecureContext,
  };
}

export function shouldAutoProbeBridge(
  locationLike: LocationLike | undefined = getDefaultLocation(),
): boolean {
  if (isLoopbackHost(locationLike?.hostname)) {
    return true;
  }
  const params = new URLSearchParams(locationLike?.search ?? '');
  return params.get('bridge') === '1';
}

function isJsonResponse(res: Response): boolean {
  const contentType = res.headers?.get('content-type')?.toLowerCase() ?? '';
  return contentType.includes('application/json');
}

async function parseBridgeJsonResponse<T extends { ok?: boolean; error?: string }>(
  res: Response,
  actionLabel: string,
): Promise<T> {
  if (!isJsonResponse(res)) {
    throw new Error(`${actionLabel} failed (${res.status}): expected JSON response`);
  }
  let json: T;
  try {
    json = (await res.json()) as T;
  } catch {
    throw new Error(`${actionLabel} failed (${res.status}): invalid JSON response`);
  }
  if (!json || typeof json !== 'object') {
    throw new Error(`${actionLabel} failed (${res.status}): malformed JSON response`);
  }
  if (!res.ok || !json.ok) {
    throw new Error(json.error || `${actionLabel} failed (${res.status})`);
  }
  return json;
}

export async function probeBridgeStatus(
  locationLike?: LocationLike,
): Promise<BridgeStatusResponse | null> {
  const baseUrl = resolveBridgeBaseUrl(locationLike);
  try {
    const res = await fetch(`${baseUrl}/api/hid/status`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(BRIDGE_PROBE_TIMEOUT_MS),
    });
    if (!res.ok || !isJsonResponse(res)) return null;
    const json = (await res.json()) as Partial<BridgeStatusResponse> | null;
    return json && typeof json === 'object' && json.ok === true
      ? (json as BridgeStatusResponse)
      : null;
  } catch {
    return null;
  }
}

export function createBridgeTransport(locationLike?: LocationLike): HidTransport {
  const baseUrl = resolveBridgeBaseUrl(locationLike);

  return {
    id: 'bridge',
    displayName: 'Windows HID Bridge (MI_00)',
    isWirelessReceiver: true,

    async sendFeatureReport(reportId: number, payload90: Uint8Array): Promise<void> {
      const res = await fetch(`${baseUrl}/api/hid/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reportId,
          payloadHex: bytesToHex(payload90, ''),
        }),
      });
      await parseBridgeJsonResponse<{ ok: boolean; error?: string }>(res, 'HID send');
    },

    async receiveFeatureReport(reportId: number): Promise<Uint8Array> {
      const res = await fetch(`${baseUrl}/api/hid/receive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reportId }),
      });
      const json = await parseBridgeJsonResponse<{
        ok: boolean;
        payloadHex?: string;
        error?: string;
      }>(res, 'HID receive');
      if (!json.payloadHex) {
        throw new Error(json.error || `HID receive failed (${res.status})`);
      }
      return hexToBytes(json.payloadHex);
    },

    async getEndpoints(): Promise<HidEndpointDescriptor[]> {
      const status = await probeBridgeStatus(locationLike);
      return status?.endpoints ?? [];
    },
  };
}
