import {
  DEATHADDER_V2X_PID,
  normalizeFeatureReportResponse,
  RAZER_VENDOR_ID,
} from '../protocol/razerReport';
import type { HidTransport } from '../protocol/v2xDeviceClient';

interface MinimalHidCollection {
  usagePage?: number;
  usage?: number;
  featureReports?: unknown[];
}

interface MinimalHidDevice {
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
  };
}

export function isWebHidSupported(): boolean {
  return typeof navigator !== 'undefined' && Boolean((navigator as NavigatorWithHid).hid);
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
    filters: [
      { vendorId: RAZER_VENDOR_ID, productId: DEATHADDER_V2X_PID },
      { vendorId: RAZER_VENDOR_ID, usagePage: 0x000c },
      { vendorId: RAZER_VENDOR_ID, usagePage: 0x0001 },
    ],
  });

  if (candidates.length === 0) {
    throw new Error('No device selected in browser WebHID picker.');
  }

  // Prefer any collection advertising feature reports
  const picked =
    candidates.find((d) => d.collections.some((c) => (c.featureReports?.length ?? 0) > 0)) ??
    candidates[0];

  if (!picked.opened) {
    await picked.open();
  }

  return {
    id: 'webhid',
    displayName: `WebHID (${picked.productName || '1532:009C'})`,
    isWirelessReceiver: true,

    async sendFeatureReport(reportId: number, payload90: Uint8Array): Promise<void> {
      try {
        const copy = new Uint8Array(payload90.length);
        copy.set(payload90);
        await picked.sendFeatureReport(reportId, copy);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/protected|SecurityError|NotAllowedError/i.test(msg)) {
          throw new Error(
            `Browser WebHID blocked feature reports on ${picked.productName} (Windows Mouse Top-Level Collection 0001:0002 is protected by Chromium). Switch to Windows HID Bridge.`,
          );
        }
        throw err;
      }
    },

    async receiveFeatureReport(reportId: number): Promise<Uint8Array> {
      const view = await picked.receiveFeatureReport(reportId);
      const raw = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
      return normalizeFeatureReportResponse(raw);
    },

    async close(): Promise<void> {
      if (picked.opened) {
        await picked.close();
      }
    },
  };
}
