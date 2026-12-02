export const RAZER_VENDOR_ID = 0x1532;
export const DEATHADDER_V2X_PID = 0x009c;
export const DEATHADDER_V2X_TX_ID = 0x1f;
export const RAZER_REPORT_LENGTH = 90;
export const RAZER_FEATURE_REPORT_ENVELOPE_LENGTH = 91;

export const RazerStatus = {
  NewCommand: 0x00,
  Busy: 0x01,
  Successful: 0x02,
  Failure: 0x03,
  Timeout: 0x04,
  NotSupported: 0x05,
} as const;

export type RazerStatusCode = (typeof RazerStatus)[keyof typeof RazerStatus] | number;

export interface RazerReportHeader {
  status: number;
  transactionId: number;
  remainingPackets: number;
  protocolType: number;
  dataSize: number;
  commandClass: number;
  commandId: number;
}

export interface ParsedRazerReport {
  header: RazerReportHeader;
  args: Uint8Array;
  crc: number;
  crcValid: boolean;
  raw: Uint8Array;
}

export interface RazerCommandSpec {
  readonly dataSize: number;
  readonly commandClass: number;
  readonly commandId: number;
  readonly label: string;
}

export const V2X_COMMANDS = {
  getFirmwareVersion: {
    dataSize: 0x02,
    commandClass: 0x00,
    commandId: 0x81,
    label: 'Get Firmware Version',
  },
  getSerialNumber: {
    dataSize: 0x16,
    commandClass: 0x00,
    commandId: 0x82,
    label: 'Get Serial Number',
  },
  getDeviceMode: { dataSize: 0x02, commandClass: 0x00, commandId: 0x84, label: 'Get Device Mode' },
  getPollingRate: {
    dataSize: 0x01,
    commandClass: 0x00,
    commandId: 0x85,
    label: 'Get Polling Rate',
  },
  setPollingRate: {
    dataSize: 0x01,
    commandClass: 0x00,
    commandId: 0x05,
    label: 'Set Polling Rate',
  },
  getButtonAssignment: {
    dataSize: 0x50,
    commandClass: 0x02,
    commandId: 0x8c,
    label: 'Get Single Button Assignment',
  },
  setButtonAssignment: {
    dataSize: 0x50,
    commandClass: 0x02,
    commandId: 0x0c,
    label: 'Set Single Button Assignment',
  },
  getButtonAssignmentList: {
    dataSize: 0x50,
    commandClass: 0x02,
    commandId: 0x8e,
    label: 'Get Button Assignment List',
  },
  getDpiXY: { dataSize: 0x07, commandClass: 0x04, commandId: 0x85, label: 'Get Active DPI XY' },
  setDpiXY: { dataSize: 0x07, commandClass: 0x04, commandId: 0x05, label: 'Set Active DPI XY' },
  getDpiStages: { dataSize: 0x26, commandClass: 0x04, commandId: 0x86, label: 'Get DPI Stages' },
  setDpiStages: { dataSize: 0x26, commandClass: 0x04, commandId: 0x06, label: 'Set DPI Stages' },
  getProfilesList: {
    dataSize: 0x00,
    commandClass: 0x05,
    commandId: 0x81,
    label: 'Get Onboard Profiles List',
  },
  getBatteryLevel: {
    dataSize: 0x02,
    commandClass: 0x07,
    commandId: 0x80,
    label: 'Get Battery Level',
  },
  getLowBatteryThreshold: {
    dataSize: 0x01,
    commandClass: 0x07,
    commandId: 0x81,
    label: 'Get Low Battery Threshold',
  },
  setLowBatteryThreshold: {
    dataSize: 0x01,
    commandClass: 0x07,
    commandId: 0x01,
    label: 'Set Low Battery Threshold',
  },
  getIdleTime: {
    dataSize: 0x02,
    commandClass: 0x07,
    commandId: 0x83,
    label: 'Get Idle Sleep Time',
  },
  setIdleTime: {
    dataSize: 0x02,
    commandClass: 0x07,
    commandId: 0x03,
    label: 'Set Idle Sleep Time',
  },
} as const satisfies Record<string, RazerCommandSpec>;

/**
 * XOR checksum across bytes [2..87] stored at byte [88] of the 90-byte Razer report.
 */
export function calculateRazerCrc(report: Uint8Array): number {
  if (report.length < RAZER_REPORT_LENGTH) {
    throw new Error(`Expected >= 90 bytes for Razer CRC calculation, got ${report.length}`);
  }
  let crc = 0;
  for (let i = 2; i < 88; i++) {
    crc ^= report[i];
  }
  return crc & 0xff;
}

export function buildRazerReport(
  spec: RazerCommandSpec,
  args: Uint8Array | number[] = [],
  options?: { transactionId?: number; overrideDataSize?: number },
): Uint8Array {
  const report = new Uint8Array(RAZER_REPORT_LENGTH);
  const txId = options?.transactionId ?? DEATHADDER_V2X_TX_ID;
  const declaredLen = options?.overrideDataSize ?? spec.dataSize;

  report[0] = RazerStatus.NewCommand;
  report[1] = txId & 0xff;
  report[2] = 0x00;
  report[3] = 0x00;
  report[4] = 0x00;
  report[5] = declaredLen & 0xff;
  report[6] = spec.commandClass & 0xff;
  report[7] = spec.commandId & 0xff;

  const limit = Math.min(args.length, 80);
  for (let i = 0; i < limit; i++) {
    report[8 + i] = args[i] & 0xff;
  }

  report[88] = calculateRazerCrc(report);
  report[89] = 0x00;
  return report;
}

/**
 * Normalizes WebHID / Win32 feature report buffers: if a leading 1-byte Report ID
 * (0x00) is included (91 bytes), slice it off to yield the 90-byte Razer report.
 */
export function normalizeFeatureReportResponse(buffer: Uint8Array): Uint8Array {
  if (buffer.length === RAZER_FEATURE_REPORT_ENVELOPE_LENGTH) {
    return buffer.slice(1);
  }
  if (buffer.length === RAZER_REPORT_LENGTH) {
    return buffer;
  }
  throw new Error(`Unexpected Razer feature report length ${buffer.length} (expected 90 or 91)`);
}

export function parseRazerReport(buffer: Uint8Array): ParsedRazerReport {
  const raw = normalizeFeatureReportResponse(buffer);
  const crc = raw[88];
  const expectedCrc = calculateRazerCrc(raw);
  const header: RazerReportHeader = {
    status: raw[0],
    transactionId: raw[1],
    remainingPackets: (raw[2] << 8) | raw[3],
    protocolType: raw[4],
    dataSize: raw[5],
    commandClass: raw[6],
    commandId: raw[7],
  };
  const sliceLen = Math.min(header.dataSize, 80);
  return {
    header,
    args: raw.slice(8, 8 + sliceLen),
    crc,
    crcValid: crc === expectedCrc,
    raw,
  };
}

export function statusLabel(status: number): string {
  switch (status) {
    case RazerStatus.NewCommand:
      return 'NEW';
    case RazerStatus.Busy:
      return 'BUSY';
    case RazerStatus.Successful:
      return 'SUCCESS';
    case RazerStatus.Failure:
      return 'FAILURE';
    case RazerStatus.Timeout:
      return 'TIMEOUT';
    case RazerStatus.NotSupported:
      return 'NOT_SUPPORTED';
    default:
      return `UNKNOWN(0x${status.toString(16).padStart(2, '0')})`;
  }
}

export function bytesToHex(bytes: Uint8Array, sep = ' '): string {
  return Array.from(bytes, (b) => b.toString(16).toUpperCase().padStart(2, '0')).join(sep);
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '');
  if (clean.length % 2 !== 0) {
    throw new Error('Hex string must have even length');
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(val)));
}
