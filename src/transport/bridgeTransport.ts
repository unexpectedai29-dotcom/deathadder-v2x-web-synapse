import { bytesToHex, hexToBytes } from '../protocol/razerReport';
import type { HidEndpointDescriptor, HidTransport } from '../protocol/v2xDeviceClient';

export const DEFAULT_BRIDGE_ORIGIN = 'http://127.0.0.1:41932';
export const BRIDGE_PROBE_TIMEOUT_MS = 1500;
export const BRIDGE_INTERACTIVE_PROBE_TIMEOUT_MS = 5000;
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
  permissions?: {
    query?: (descriptor: { name: string }) => Promise<{ state?: string }>;
  };
}

export type LocalNetworkPermissionState = 'granted' | 'denied' | 'prompt' | 'unknown';

export type BridgeProbeFailureKind =
  | 'pna_denied'
  | 'pna_or_unreachable'
  | 'unreachable'
  | 'timeout'
  | 'insecure_context'
  | 'invalid_response';

export interface BridgeProbeDiagnostics {
  ok: boolean;
  status: BridgeStatusResponse | null;
  statusUrl: string;
  failureKind?: BridgeProbeFailureKind;
  localNetworkPermission?: LocalNetworkPermissionState;
  errorMessage?: string;
}

export interface BridgeProbeOptions {
  timeoutMs?: number;
  navigatorLike?: NavigatorLike;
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

async function queryLocalNetworkPermission(
  nav: NavigatorLike | undefined = getDefaultNavigator(),
): Promise<LocalNetworkPermissionState> {
  try {
    const permissions = nav?.permissions;
    const query = permissions?.query;
    if (!permissions || typeof query !== 'function') return 'unknown';
    const result = await query.call(permissions, { name: 'local-network-access' });
    const state = result?.state;
    if (state === 'granted' || state === 'denied' || state === 'prompt') {
      return state;
    }
  } catch {
    // Browsers without the Local Network Access permission descriptor throw TypeError.
  }
  return 'unknown';
}

export async function probeBridgeDiagnostics(
  locationLike?: LocationLike,
  options?: BridgeProbeOptions,
): Promise<BridgeProbeDiagnostics> {
  const resolvedLoc = locationLike ?? getDefaultLocation();
  const resolvedNav = options?.navigatorLike ?? getDefaultNavigator();
  const baseUrl = resolveBridgeBaseUrl(resolvedLoc);
  const statusUrl = `${baseUrl}/api/hid/status`;
  const timeoutMs = options?.timeoutMs ?? BRIDGE_PROBE_TIMEOUT_MS;
  const caps = getPlatformCapabilities(resolvedNav, resolvedLoc);

  try {
    const res = await fetch(statusUrl, {
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok || !isJsonResponse(res)) {
      return {
        ok: false,
        status: null,
        statusUrl,
        failureKind: 'invalid_response',
        errorMessage: `Unexpected response (${res.status}) from ${statusUrl} instead of JSON bridge status.`,
      };
    }
    const json = (await res.json()) as Partial<BridgeStatusResponse> | null;
    if (!json || typeof json !== 'object' || json.ok !== true) {
      return {
        ok: false,
        status: null,
        statusUrl,
        failureKind: 'invalid_response',
        errorMessage: `Invalid JSON bridge status returned from ${statusUrl}.`,
      };
    }
    return {
      ok: true,
      status: json as BridgeStatusResponse,
      statusUrl,
    };
  } catch (err) {
    if (!caps.isLoopback && !caps.isSecureContext) {
      return {
        ok: false,
        status: null,
        statusUrl,
        failureKind: 'insecure_context',
        errorMessage: `Browser Private Network Access blocks ${statusUrl} from an insecure HTTP origin. Open the HTTPS site or http://127.0.0.1:41932/ directly.`,
      };
    }

    const localNetworkPermission = await queryLocalNetworkPermission(resolvedNav);
    const errName = err instanceof Error ? err.name : '';

    if (errName === 'TimeoutError' || errName === 'AbortError') {
      return {
        ok: false,
        status: null,
        statusUrl,
        failureKind: 'timeout',
        localNetworkPermission,
        errorMessage: !caps.isLoopback
          ? `Timed out contacting ${statusUrl}. If your browser is waiting on a "Local network access" / Private Network permission prompt, click Allow and retry.`
          : `Timed out contacting ${statusUrl}. Check that the local bridge process is running and responsive.`,
      };
    }

    if (!caps.isLoopback && localNetworkPermission === 'denied') {
      return {
        ok: false,
        status: null,
        statusUrl,
        failureKind: 'pna_denied',
        localNetworkPermission,
        errorMessage: `Browser blocked Private Network / Local Network Access to ${statusUrl}. Allow "Local network access" in your browser site settings (address bar icon) and click Retry Bridge.`,
      };
    }

    if (!caps.isLoopback && caps.isSecureContext && localNetworkPermission !== 'granted') {
      return {
        ok: false,
        status: null,
        statusUrl,
        failureKind: 'pna_or_unreachable',
        localNetworkPermission,
        errorMessage: `Windows HID Bridge could not be reached at ${statusUrl}. Download & launch the Windows Bridge locally, or allow your browser's Local network access prompt if it is already running.`,
      };
    }

    return {
      ok: false,
      status: null,
      statusUrl,
      failureKind: 'unreachable',
      localNetworkPermission,
      errorMessage: `Windows HID Bridge is not running at ${statusUrl}. Launch the Windows Bridge locally, then click Retry Bridge.`,
    };
  }
}

export async function probeBridgeStatus(
  locationLike?: LocationLike,
  options?: BridgeProbeOptions,
): Promise<BridgeStatusResponse | null> {
  const result = await probeBridgeDiagnostics(locationLike, options);
  return result.status;
}

async function fetchBridgeEndpoint(
  url: string,
  init: RequestInit,
  actionLabel: string,
  locationLike: LocationLike | undefined,
  navigatorLike: NavigatorLike | undefined,
): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (err) {
    const resolvedLoc = locationLike ?? getDefaultLocation();
    const resolvedNav = navigatorLike ?? getDefaultNavigator();
    const caps = getPlatformCapabilities(resolvedNav, resolvedLoc);
    const permission = await queryLocalNetworkPermission(resolvedNav);
    if (!caps.isLoopback && permission === 'denied') {
      throw new Error(
        `${actionLabel} blocked by browser Private Network / Local Network Access permission at ${url}. Allow "Local network access" in site settings and click Retry Bridge.`,
      );
    }
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(
      `${actionLabel} failed: Windows HID Bridge disconnected or unreachable at ${url} (${detail}).`,
    );
  }
}

export function createBridgeTransport(
  locationLike?: LocationLike,
  navigatorLike?: NavigatorLike,
): HidTransport {
  const baseUrl = resolveBridgeBaseUrl(locationLike);

  return {
    id: 'bridge',
    displayName: 'Windows HID Bridge (MI_00)',
    isWirelessReceiver: true,

    async sendFeatureReport(reportId: number, payload90: Uint8Array): Promise<void> {
      const res = await fetchBridgeEndpoint(
        `${baseUrl}/api/hid/send`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            reportId,
            payloadHex: bytesToHex(payload90, ''),
          }),
        },
        'HID send',
        locationLike,
        navigatorLike,
      );
      await parseBridgeJsonResponse<{ ok: boolean; error?: string }>(res, 'HID send');
    },

    async receiveFeatureReport(reportId: number): Promise<Uint8Array> {
      const res = await fetchBridgeEndpoint(
        `${baseUrl}/api/hid/receive`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reportId }),
        },
        'HID receive',
        locationLike,
        navigatorLike,
      );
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
      const status = await probeBridgeStatus(locationLike, { navigatorLike });
      return status?.endpoints ?? [];
    },
  };
}
