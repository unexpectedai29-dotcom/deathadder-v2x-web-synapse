import {
  DEATHADDER_V2X_PID,
  normalizeFeatureReportResponse,
  RAZER_REPORT_LENGTH,
  RAZER_VENDOR_ID,
} from '../protocol/razerReport';
import type { HidEndpointDescriptor, HidTransport } from '../protocol/v2xDeviceClient';

export interface MinimalHidReportItem {
  reportSize?: number;
  reportCount?: number;
}

export interface MinimalHidReportInfo {
  reportId?: number;
  items?: MinimalHidReportItem[];
}

export interface MinimalHidCollection {
  usagePage?: number;
  usage?: number;
  children?: MinimalHidCollection[];
  inputReports?: MinimalHidReportInfo[];
  outputReports?: MinimalHidReportInfo[];
  featureReports?: MinimalHidReportInfo[];
}

export interface MinimalHidDevice {
  readonly opened: boolean;
  readonly vendorId: number;
  readonly productId: number;
  readonly productName: string;
  readonly collections: MinimalHidCollection[];
  open(): Promise<void>;
  close(): Promise<void>;
  sendFeatureReport(reportId: number, data: BufferSource): Promise<void>;
  receiveFeatureReport(reportId: number): Promise<DataView>;
}

interface NavigatorWithHid extends Navigator {
  hid?: {
    getDevices(): Promise<MinimalHidDevice[]>;
    requestDevice(options: {
      filters: Array<{ vendorId: number; productId?: number; usagePage?: number; usage?: number }>;
    }): Promise<MinimalHidDevice[]>;
    addEventListener?: (type: string, listener: (event: { device?: unknown }) => void) => void;
    removeEventListener?: (type: string, listener: (event: { device?: unknown }) => void) => void;
  };
}

export function isWebHidSupported(): boolean {
  return typeof navigator !== 'undefined' && Boolean((navigator as NavigatorWithHid).hid);
}

const activeDeviceHandleCounts = new WeakMap<MinimalHidDevice, number>();

function acquireDeviceHandle(device: MinimalHidDevice): void {
  activeDeviceHandleCounts.set(device, (activeDeviceHandleCounts.get(device) ?? 0) + 1);
}

function releaseDeviceHandle(device: MinimalHidDevice): number {
  const next = Math.max(0, (activeDeviceHandleCounts.get(device) ?? 1) - 1);
  activeDeviceHandleCounts.set(device, next);
  return next;
}

function flattenCollections(collections: readonly MinimalHidCollection[]): MinimalHidCollection[] {
  const result: MinimalHidCollection[] = [];
  const stack = [...collections];
  const seen = new Set<MinimalHidCollection>();
  while (stack.length > 0) {
    const col = stack.shift();
    if (!col || seen.has(col)) continue;
    seen.add(col);
    result.push(col);
    if (Array.isArray(col.children)) {
      stack.push(...col.children);
    }
  }
  return result;
}

function getReportPayloadBytes(report: MinimalHidReportInfo): number | null {
  if (!Array.isArray(report.items) || report.items.length === 0) {
    return null;
  }
  let bits = 0;
  for (const item of report.items) {
    bits += (item.reportSize ?? 0) * (item.reportCount ?? 0);
  }
  return bits > 0 ? Math.ceil(bits / 8) : 0;
}

function getMaxCollectionReportLength(
  reports: readonly MinimalHidReportInfo[] | undefined,
  fallbackBytesWhenItemsMissing = 0,
): number {
  if (!reports || reports.length === 0) return 0;
  let maxLen = 0;
  for (const r of reports) {
    const payload = getReportPayloadBytes(r);
    if (payload === null) {
      maxLen = Math.max(maxLen, fallbackBytesWhenItemsMissing);
    } else if (payload > 0) {
      // Match Win32 HIDP_CAPS byte length convention: 1-byte Report ID + payload bytes
      maxLen = Math.max(maxLen, payload + 1);
    }
  }
  return maxLen;
}

export function hasRazerFeatureReport(device: MinimalHidDevice): boolean {
  for (const col of flattenCollections(device.collections ?? [])) {
    for (const report of col.featureReports ?? []) {
      const payloadBytes = getReportPayloadBytes(report);
      if (payloadBytes === null) {
        return true;
      }
      if (payloadBytes === RAZER_REPORT_LENGTH && (report.reportId ?? 0) === 0) {
        return true;
      }
    }
  }
  return false;
}

function hasAnyFeatureReports(device: MinimalHidDevice): boolean {
  return flattenCollections(device.collections ?? []).some(
    (col) => (col.featureReports?.length ?? 0) > 0,
  );
}

function hasProtectedMouseOrKeyboardCollection(device: MinimalHidDevice): boolean {
  return flattenCollections(device.collections ?? []).some(
    (col) => col.usagePage === 0x0001 && (col.usage === 0x0002 || col.usage === 0x0006),
  );
}

function scoreWebHidCandidate(device: MinimalHidDevice): number {
  const cols = flattenCollections(device.collections ?? []);
  let score = 0;

  if (device.vendorId === RAZER_VENDOR_ID && device.productId === DEATHADDER_V2X_PID) {
    score += 40;
  }

  let has90ByteReport = false;
  let hasAnyFeature = false;
  let hasVendorFeature = false;
  let hasMouseTlc = false;

  for (const col of cols) {
    const features = col.featureReports ?? [];
    if (features.length > 0) {
      hasAnyFeature = true;
      if ((col.usagePage ?? 0) >= 0xff00) {
        hasVendorFeature = true;
      }
      for (const r of features) {
        const bytes = getReportPayloadBytes(r);
        if (bytes === RAZER_REPORT_LENGTH && (r.reportId ?? 0) === 0) {
          has90ByteReport = true;
        }
      }
    }
    if (col.usagePage === 0x0001 && col.usage === 0x0002) {
      hasMouseTlc = true;
    }
  }

  if (has90ByteReport) score += 1000;
  else if (hasAnyFeature) score += 500;
  if (hasVendorFeature) score += 150;
  if (hasMouseTlc) score += 20;

  return score;
}

export function selectWebHidDevice(devices: readonly MinimalHidDevice[]): MinimalHidDevice {
  if (devices.length === 0) {
    throw new Error('No device selected in browser WebHID picker.');
  }
  let best = devices[0];
  let bestScore = scoreWebHidCandidate(best);
  for (let i = 1; i < devices.length; i++) {
    const next = devices[i];
    const nextScore = scoreWebHidCandidate(next);
    if (nextScore > bestScore) {
      best = next;
      bestScore = nextScore;
    }
  }
  return best;
}

export function describeWebHidCollections(device: MinimalHidDevice): HidEndpointDescriptor[] {
  const cols = flattenCollections(device.collections ?? []);
  return cols.map((col, idx) => ({
    vendorId: device.vendorId,
    productId: device.productId,
    usagePage: col.usagePage ?? 0,
    usage: col.usage ?? 0,
    featureReportByteLength: getMaxCollectionReportLength(col.featureReports, 91),
    inputReportByteLength: getMaxCollectionReportLength(col.inputReports, 0),
    outputReportByteLength: getMaxCollectionReportLength(col.outputReports, 0),
    productName: device.productName || 'Razer DeathAdder V2 X HyperSpeed',
    path: `webhid://0x${device.vendorId.toString(16)}:0x${device.productId.toString(16)}/col${idx}`,
  }));
}

function summarizeCollections(device: MinimalHidDevice): string {
  const cols = flattenCollections(device.collections ?? []);
  if (cols.length === 0) return 'no exposed HID collections';
  return cols
    .map(
      (c) =>
        `${(c.usagePage ?? 0).toString(16).padStart(4, '0')}:${(c.usage ?? 0).toString(16).padStart(4, '0')}`,
    )
    .join(', ');
}

export function formatWebHidError(
  err: unknown,
  device: MinimalHidDevice,
  action: 'writing the feature report' | 'reading the feature report',
  options?: { disconnected?: boolean },
): Error {
  const name = err instanceof Error ? err.name : '';
  const message = err instanceof Error ? err.message : String(err);
  const combined = `${name} ${message}`.trim();
  const productName = device.productName || 'Razer DeathAdder V2 X HyperSpeed (1532:009C)';

  if (
    options?.disconnected ||
    !device.opened ||
    name === 'InvalidStateError' ||
    name === 'NotFoundError' ||
    /disconnected|not opened|device has been lost|closed/i.test(combined)
  ) {
    return new Error(
      `WebHID device ${productName} disconnected or closed while ${action}. Wake the mouse, reconnect the receiver, or switch to Windows HID Bridge.`,
    );
  }

  if (
    name === 'NotAllowedError' ||
    name === 'SecurityError' ||
    /protected|SecurityError|NotAllowedError|Failed to (?:write|read) the feature report/i.test(
      combined,
    )
  ) {
    const anyFeature = hasAnyFeatureReports(device);
    const hasProtectedTlc = hasProtectedMouseOrKeyboardCollection(device);
    if (!anyFeature && !hasProtectedTlc) {
      return new Error(
        `Selected WebHID interface on ${productName} (${summarizeCollections(device)}) has no 90-byte Feature Report endpoint. On Windows, run Start-Synapse-Web.bat (or node server/bridge.mjs) and click Connect Bridge; on macOS/Linux, select the Razer interface exposing feature reports.`,
      );
    }
    return new Error(
      `Browser WebHID blocked ${action} on ${productName} (Windows/Chromium blocks feature reports on Mouse/Keyboard Top-Level Collections such as 0001:0002). Run Start-Synapse-Web.bat (or node server/bridge.mjs) and click Connect Bridge.`,
    );
  }

  if (
    name === 'NetworkError' ||
    name === 'AbortError' ||
    name === 'NotReadableError' ||
    /NetworkError|AbortError|NotReadableError|timeout/i.test(combined)
  ) {
    return new Error(
      `WebHID ${action} failed on ${productName} (${message}). The wireless mouse may be asleep or busy — move or click the mouse to wake it and retry, or switch to Windows HID Bridge.`,
    );
  }

  return err instanceof Error ? err : new Error(message);
}

/**
 * Direct browser WebHID transport matching Synapse Web's 90-byte feature-report model.
 * Note: On stock Windows Chromium builds, DeathAdder V2 X HyperSpeed exposes its 91-byte
 * Feature Report only on MI_00 (UsagePage 0x0001 / Usage 0x0002), which Chrome protects on
 * Windows; in that case callers should use the Windows HID Bridge.
 */
export async function connectViaWebHid(): Promise<HidTransport> {
  const nav = navigator as NavigatorWithHid;
  if (!nav.hid) {
    throw new Error(
      'WebHID is unavailable in this browser. Use Chrome/Edge or the Windows HID Bridge.',
    );
  }

  const candidates = await nav.hid.requestDevice({
    filters: [{ vendorId: RAZER_VENDOR_ID, productId: DEATHADDER_V2X_PID }],
  });

  if (candidates.length === 0) {
    throw new Error('No device selected in browser WebHID picker.');
  }

  let pool: MinimalHidDevice[] = [...candidates];
  if (!pool.some((d) => hasRazerFeatureReport(d)) && typeof nav.hid.getDevices === 'function') {
    try {
      const granted = await nav.hid.getDevices();
      const matchingGranted = granted.filter(
        (d) =>
          d.vendorId === RAZER_VENDOR_ID && d.productId === DEATHADDER_V2X_PID && !pool.includes(d),
      );
      if (matchingGranted.length > 0) {
        pool = [...pool, ...matchingGranted];
      }
    } catch {
      // Ignore getDevices failures and proceed with picker candidates.
    }
  }

  const picked = selectWebHidDevice(pool);

  if (!picked.opened) {
    await picked.open();
  }
  acquireDeviceHandle(picked);

  let disconnected = false;
  let closedByTransport = false;
  const onDisconnect = (event: { device?: unknown }) => {
    if (event.device === picked) {
      disconnected = true;
    }
  };
  nav.hid.addEventListener?.('disconnect', onDisconnect);

  // Serialize low-level HID feature-report operations on this handle so concurrent
  // reads/writes or close calls never overlap on the underlying WebHID device.
  let ioQueue: Promise<void> = Promise.resolve();
  const runSerialized = <T>(work: () => Promise<T>): Promise<T> => {
    const next = ioQueue.then(work, work);
    ioQueue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  };

  return {
    id: 'webhid',
    displayName: `WebHID (${picked.productName || '1532:009C'})`,
    isWirelessReceiver: true,

    async sendFeatureReport(reportId: number, payload90: Uint8Array): Promise<void> {
      return runSerialized(async () => {
        if (closedByTransport || disconnected || !picked.opened) {
          throw formatWebHidError(
            new Error('Device is closed or disconnected'),
            picked,
            'writing the feature report',
            { disconnected: disconnected || closedByTransport },
          );
        }
        try {
          const copy = new Uint8Array(payload90.length);
          copy.set(payload90);
          await picked.sendFeatureReport(reportId, copy);
        } catch (err) {
          throw formatWebHidError(err, picked, 'writing the feature report', { disconnected });
        }
      });
    },

    async receiveFeatureReport(reportId: number): Promise<Uint8Array> {
      return runSerialized(async () => {
        if (closedByTransport || disconnected || !picked.opened) {
          throw formatWebHidError(
            new Error('Device is closed or disconnected'),
            picked,
            'reading the feature report',
            { disconnected: disconnected || closedByTransport },
          );
        }
        try {
          const view = await picked.receiveFeatureReport(reportId);
          const raw = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
          return normalizeFeatureReportResponse(raw);
        } catch (err) {
          throw formatWebHidError(err, picked, 'reading the feature report', { disconnected });
        }
      });
    },

    async getEndpoints(): Promise<HidEndpointDescriptor[]> {
      return describeWebHidCollections(picked);
    },

    async close(): Promise<void> {
      nav.hid?.removeEventListener?.('disconnect', onDisconnect);
      return runSerialized(async () => {
        if (closedByTransport) return;
        closedByTransport = true;
        const remaining = releaseDeviceHandle(picked);
        if (remaining === 0 && picked.opened) {
          await picked.close();
        }
      });
    },
  };
}
