import {
  type ButtonBinding,
  decodeButtonBinding,
  encodeButtonBinding,
  type LayerMode,
  type RazerButtonIdValue,
  RazerLayerMode,
  V2X_BUTTONS,
} from './buttonCodecs';
import {
  buildRazerReport,
  bytesToHex,
  clamp,
  type ParsedRazerReport,
  parseRazerReport,
  type RazerCommandSpec,
  RazerStatus,
  statusLabel,
  V2X_COMMANDS,
} from './razerReport';

export interface HidEndpointDescriptor {
  vendorId: number;
  productId: number;
  usagePage: number;
  usage: number;
  featureReportByteLength: number;
  inputReportByteLength: number;
  outputReportByteLength: number;
  productName: string;
  path?: string;
}

export interface HidTransport {
  readonly id: 'bridge' | 'webhid' | 'demo';
  readonly displayName: string;
  readonly isWirelessReceiver: boolean;
  sendFeatureReport(reportId: number, payload90: Uint8Array): Promise<void>;
  receiveFeatureReport(reportId: number): Promise<Uint8Array>;
  getEndpoints?(): Promise<HidEndpointDescriptor[]>;
  close?(): Promise<void>;
}

export interface PacketTraceEntry {
  id: number;
  timestamp: string;
  label: string;
  commandClass: number;
  commandId: number;
  status: number;
  statusText: string;
  latencyMs: number;
  txHex: string;
  rxHex: string;
  dataHex: string;
}

export interface DpiStage {
  x: number;
  y: number;
}

export type PollingRateHz = 125 | 500 | 1000;

export interface ButtonLayerMap {
  standard: Record<number, ButtonBinding>;
  hypershift: Record<number, ButtonBinding>;
}

export interface DeviceSnapshot {
  firmwareVersion: string;
  serialNumber: string;
  batteryPercent: number;
  batteryRaw: number;
  pollingRate: PollingRateHz;
  activeDpi: { x: number; y: number };
  activeStageIndex: number; // 1-based matching hardware firmware
  stages: DpiStage[]; // up to 5 stages
  idleTimeSec: number; // 60..900
  lowBatteryThresholdPercent: number; // 5..25% mapped cleanly to 0x0C..0x3F
  lowBatteryRaw: number;
  profileCount: number;
  buttons: ButtonLayerMap;
}

export interface LiveTelemetrySnapshot {
  activeDpi: { x: number; y: number };
  activeStageIndex: number | null; // 1-based match against known stages, or null if unmatched
  batteryPercent: number;
  batteryRaw: number;
  rttMs: number;
  sampledAt: number;
}

export function matchDpiStageIndex(
  activeDpi: { x: number; y: number },
  stages?: readonly DpiStage[],
): number | null {
  if (!stages || stages.length === 0) return null;
  const idx = stages.findIndex((stage) => stage.x === activeDpi.x && stage.y === activeDpi.y);
  return idx >= 0 ? idx + 1 : null;
}

export const V2X_MAX_DPI = 14000;
export const V2X_MIN_DPI = 100;
export const V2X_DPI_STEP = 50;
export const V2X_MAX_STAGES = 5;

const VARSTORE = 0x01;
const PROFILE_SLOT = 0x01;

const POLLING_TO_BYTE: Record<PollingRateHz, number> = {
  1000: 0x01,
  500: 0x02,
  125: 0x08,
};

const BYTE_TO_POLLING: Record<number, PollingRateHz> = {
  1: 1000,
  2: 500,
  8: 125,
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function lowBatteryPercentToRaw(pct: number): number {
  const clamped = clamp(pct, 5, 25);
  return clamp(Math.round((clamped / 100) * 255), 0x0c, 0x3f);
}

export function rawToLowBatteryPercent(raw: number): number {
  return clamp(Math.round((raw / 255) * 100), 5, 25);
}

export class V2XDeviceClient {
  private readonly transport: HidTransport;
  private queue: Promise<void> = Promise.resolve();
  private pendingOperations = 0;
  private activeBatches = 0;
  private pollingInFlight = false;
  private traceSeq = 1;
  private traceListeners = new Set<(entry: PacketTraceEntry) => void>();

  constructor(transport: HidTransport) {
    this.transport = transport;
  }

  getTransport(): HidTransport {
    return this.transport;
  }

  isBusy(): boolean {
    return this.pendingOperations > 0 || this.activeBatches > 0 || this.pollingInFlight;
  }

  /**
   * Marks a multi-command workflow as busy so live telemetry polling cannot
   * interleave between sequential reads or writes.
   */
  async runExclusive<T>(work: () => Promise<T>): Promise<T> {
    this.activeBatches++;
    try {
      return await work();
    } finally {
      this.activeBatches = Math.max(0, this.activeBatches - 1);
    }
  }

  onTrace(listener: (entry: PacketTraceEntry) => void): () => void {
    this.traceListeners.add(listener);
    return () => {
      this.traceListeners.delete(listener);
    };
  }

  private emitTrace(entry: PacketTraceEntry): void {
    for (const fn of this.traceListeners) {
      fn(entry);
    }
  }

  private serialize<T>(work: () => Promise<T>): Promise<T> {
    this.pendingOperations++;
    const run = this.queue.then(work, work);
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run.finally(() => {
      this.pendingOperations = Math.max(0, this.pendingOperations - 1);
    });
  }

  async sendCommand(
    spec: RazerCommandSpec,
    args: Uint8Array | number[] = [],
    options?: { overrideDataSize?: number },
  ): Promise<ParsedRazerReport> {
    return this.serialize(async () => {
      const tx = buildRazerReport(spec, args, {
        overrideDataSize: options?.overrideDataSize,
      });

      const outDelay =
        this.transport.id === 'demo' ? 0 : this.transport.isWirelessReceiver ? 32 : 8;
      const inRetryDelay = this.transport.id === 'demo' ? 0 : 25;
      const maxOutAttempts = 4;
      const maxInAttempts = 4;

      let lastParsed: ParsedRazerReport | null = null;
      const startedAt = performance.now();

      for (let outTry = 0; outTry < maxOutAttempts; outTry++) {
        if (outTry > 0 && this.transport.id !== 'demo') {
          const backoffMs = this.transport.isWirelessReceiver ? 45 * outTry : 12 * outTry;
          await sleep(backoffMs);
        }

        await this.transport.sendFeatureReport(0x00, tx);
        if (outDelay > 0) await sleep(outDelay);

        for (let inTry = 0; inTry < maxInAttempts; inTry++) {
          if (inTry > 0 && inRetryDelay > 0) await sleep(inRetryDelay);
          const rawRx = await this.transport.receiveFeatureReport(0x00);
          const parsed = parseRazerReport(rawRx);
          lastParsed = parsed;

          const matched =
            parsed.header.transactionId === tx[1] &&
            parsed.header.commandClass === spec.commandClass &&
            parsed.header.commandId === spec.commandId;

          if (!matched) {
            break;
          }

          if (parsed.header.status === RazerStatus.Busy) {
            continue;
          }

          const trace: PacketTraceEntry = {
            id: this.traceSeq++,
            timestamp: new Date().toLocaleTimeString(),
            label: spec.label,
            commandClass: spec.commandClass,
            commandId: spec.commandId,
            status: parsed.header.status,
            statusText: statusLabel(parsed.header.status),
            latencyMs: Math.round(performance.now() - startedAt),
            txHex: bytesToHex(tx.slice(0, 8 + Math.min(tx[5], 16))),
            rxHex: bytesToHex(parsed.raw.slice(0, 8 + Math.min(parsed.header.dataSize, 16))),
            dataHex: bytesToHex(parsed.args),
          };
          this.emitTrace(trace);

          if (parsed.header.status === RazerStatus.Successful) {
            return parsed;
          }

          if (parsed.header.status === RazerStatus.NotSupported) {
            throw new Error(`${spec.label} is not supported by this firmware`);
          }

          break;
        }
      }

      if (lastParsed) {
        this.emitTrace({
          id: this.traceSeq++,
          timestamp: new Date().toLocaleTimeString(),
          label: spec.label,
          commandClass: spec.commandClass,
          commandId: spec.commandId,
          status: lastParsed.header.status,
          statusText: statusLabel(lastParsed.header.status),
          latencyMs: Math.round(performance.now() - startedAt),
          txHex: bytesToHex(tx.slice(0, 8 + Math.min(tx[5], 16))),
          rxHex: bytesToHex(lastParsed.raw.slice(0, 16)),
          dataHex: bytesToHex(lastParsed.args),
        });
      }

      throw new Error(
        `${spec.label} failed after retries (${lastParsed ? statusLabel(lastParsed.header.status) : 'no response'})`,
      );
    });
  }

  async getFirmwareVersion(): Promise<string> {
    const r = await this.sendCommand(V2X_COMMANDS.getFirmwareVersion);
    return `v${r.args[0]}.${r.args[1]}`;
  }

  async getSerialNumber(): Promise<string> {
    const r = await this.sendCommand(V2X_COMMANDS.getSerialNumber);
    let serial = '';
    for (const b of r.args) {
      if (b === 0) break;
      if (b >= 32 && b < 127) serial += String.fromCharCode(b);
    }
    return serial || 'UNKNOWN';
  }

  async getBatteryPercent(): Promise<{ percent: number; raw: number }> {
    const r = await this.sendCommand(V2X_COMMANDS.getBatteryLevel);
    const raw = r.args[1] ?? 0;
    return { raw, percent: clamp(Math.round((raw * 100) / 255), 0, 100) };
  }

  async getPollingRate(): Promise<PollingRateHz> {
    const r = await this.sendCommand(V2X_COMMANDS.getPollingRate);
    return BYTE_TO_POLLING[r.args[0]] ?? 1000;
  }

  async setPollingRate(rateHz: PollingRateHz): Promise<PollingRateHz> {
    const code = POLLING_TO_BYTE[rateHz];
    await this.sendCommand(V2X_COMMANDS.setPollingRate, [code]);
    return rateHz;
  }

  async getDpiXY(): Promise<{ x: number; y: number }> {
    const r = await this.sendCommand(V2X_COMMANDS.getDpiXY, [VARSTORE]);
    if (r.args.length < 5) {
      throw new Error(`Get Active DPI XY returned truncated payload (${r.args.length} bytes)`);
    }
    const rawX = (r.args[1] << 8) | r.args[2];
    const rawY = (r.args[3] << 8) | r.args[4];
    const x = clamp(rawX || 800, V2X_MIN_DPI, V2X_MAX_DPI);
    const y = clamp(rawY || x, V2X_MIN_DPI, V2X_MAX_DPI);
    return { x, y };
  }

  async setDpiXY(x: number, y: number): Promise<{ x: number; y: number }> {
    const cx = clamp(x, V2X_MIN_DPI, V2X_MAX_DPI);
    const cy = clamp(y, V2X_MIN_DPI, V2X_MAX_DPI);
    await this.sendCommand(V2X_COMMANDS.setDpiXY, [
      VARSTORE,
      (cx >> 8) & 0xff,
      cx & 0xff,
      (cy >> 8) & 0xff,
      cy & 0xff,
      0x00,
      0x00,
    ]);
    return { x: cx, y: cy };
  }

  async getDpiStages(): Promise<{ activeStageIndex: number; stages: DpiStage[] }> {
    const r = await this.sendCommand(V2X_COMMANDS.getDpiStages, [VARSTORE]);
    const activeStageIndex = Math.max(1, r.args[1] || 1);
    const count = clamp(r.args[2] || 1, 1, V2X_MAX_STAGES);
    const stages: DpiStage[] = [];
    for (let i = 0; i < count; i++) {
      const off = 3 + i * 7;
      if (off + 4 >= r.args.length) break;
      const rawX = (r.args[off + 1] << 8) | r.args[off + 2];
      const rawY = (r.args[off + 3] << 8) | r.args[off + 4];
      if (rawX === 0 && rawY === 0) continue;
      const x = clamp(rawX, V2X_MIN_DPI, V2X_MAX_DPI);
      const y = clamp(rawY || x, V2X_MIN_DPI, V2X_MAX_DPI);
      stages.push({ x, y });
    }
    return {
      activeStageIndex: Math.min(activeStageIndex, stages.length || 1),
      stages: stages.length > 0 ? stages : [{ x: 800, y: 800 }],
    };
  }

  async setDpiStages(activeStageIndex: number, stages: DpiStage[]): Promise<void> {
    const boundedStages = stages.slice(0, V2X_MAX_STAGES).map((st) => ({
      x: clamp(st.x, V2X_MIN_DPI, V2X_MAX_DPI),
      y: clamp(st.y, V2X_MIN_DPI, V2X_MAX_DPI),
    }));
    const count = Math.max(1, boundedStages.length);
    const active = clamp(activeStageIndex, 1, count);

    const payload = new Uint8Array(0x26);
    payload[0] = VARSTORE;
    payload[1] = active;
    payload[2] = count;

    let off = 3;
    for (let i = 0; i < count; i++) {
      const st = boundedStages[i];
      payload[off++] = i + 1;
      payload[off++] = (st.x >> 8) & 0xff;
      payload[off++] = st.x & 0xff;
      payload[off++] = (st.y >> 8) & 0xff;
      payload[off++] = st.y & 0xff;
      payload[off++] = 0x00;
      payload[off++] = 0x00;
    }

    await this.sendCommand(V2X_COMMANDS.setDpiStages, payload);
  }

  async getIdleTimeSec(): Promise<number> {
    const r = await this.sendCommand(V2X_COMMANDS.getIdleTime);
    const sec = (r.args[0] << 8) | r.args[1];
    return clamp(sec || 300, 60, 900);
  }

  async setIdleTimeSec(seconds: number): Promise<number> {
    const clamped = clamp(seconds, 60, 900);
    await this.sendCommand(V2X_COMMANDS.setIdleTime, [(clamped >> 8) & 0xff, clamped & 0xff]);
    return clamped;
  }

  async getLowBatteryThreshold(): Promise<{ percent: number; raw: number }> {
    const r = await this.sendCommand(V2X_COMMANDS.getLowBatteryThreshold);
    const raw = r.args[0] ?? 0x0d;
    return { raw, percent: rawToLowBatteryPercent(raw) };
  }

  async setLowBatteryThreshold(percent: number): Promise<{ percent: number; raw: number }> {
    const raw = lowBatteryPercentToRaw(percent);
    await this.sendCommand(V2X_COMMANDS.setLowBatteryThreshold, [raw]);
    return { raw, percent: rawToLowBatteryPercent(raw) };
  }

  async getProfilesCount(): Promise<number> {
    try {
      const r = await this.sendCommand(V2X_COMMANDS.getProfilesList);
      return r.args[0] || 1;
    } catch {
      return 1;
    }
  }

  async getButtonLayerList(layer: LayerMode): Promise<Record<number, ButtonBinding>> {
    const modeByte = layer === 'hypershift' ? RazerLayerMode.Hypershift : RazerLayerMode.Normal;
    const map: Record<number, ButtonBinding> = {};

    // Seed with hardware defaults first
    for (const meta of V2X_BUTTONS) {
      map[meta.id] = meta.defaultBinding;
    }

    const r = await this.sendCommand(V2X_COMMANDS.getButtonAssignmentList, [
      PROFILE_SLOT,
      modeByte,
      0x00,
    ]);

    // 8-byte slots starting at r.args[3]: [buttonId, fnId, dataSize, d0, d1, d2, d3, d4]
    for (let off = 3; off + 7 < r.args.length; off += 8) {
      const buttonId = r.args[off];
      if (buttonId === 0) break;
      const fnId = r.args[off + 1];
      const dataSize = r.args[off + 2];
      const payload = r.args.slice(off + 3, off + 8);
      map[buttonId] = decodeButtonBinding(fnId, dataSize, payload);
    }

    return map;
  }

  async setButtonAssignment(
    buttonId: RazerButtonIdValue,
    layer: LayerMode,
    binding: ButtonBinding,
  ): Promise<void> {
    const modeByte = layer === 'hypershift' ? RazerLayerMode.Hypershift : RazerLayerMode.Normal;
    const { fnId, dataSize, dataBytes } = encodeButtonBinding(binding);
    const args = new Uint8Array(80);
    args[0] = PROFILE_SLOT;
    args[1] = buttonId;
    args[2] = modeByte;
    args[3] = fnId;
    args[4] = dataSize;
    for (let i = 0; i < 5; i++) {
      args[5 + i] = dataBytes[i];
    }
    await this.sendCommand(V2X_COMMANDS.setButtonAssignment, args, {
      overrideDataSize: 10,
    });
  }

  /**
   * Lightweight live telemetry poll: queries only active DPI (0x04/0x85) and
   * battery level (0x07/0x80), skipping if any command or poll is already in flight
   * or if the caller reports `busy: true`.
   */
  async pollTelemetry(
    knownStages?: readonly DpiStage[],
    options?: { busy?: boolean },
  ): Promise<LiveTelemetrySnapshot | null> {
    if (options?.busy || this.isBusy()) {
      return null;
    }

    this.pollingInFlight = true;
    const startedAt = performance.now();
    try {
      const activeDpi = await this.getDpiXY();
      const battery = await this.getBatteryPercent();
      const rttMs = Math.max(0, Math.round(performance.now() - startedAt));
      return {
        activeDpi,
        activeStageIndex: matchDpiStageIndex(activeDpi, knownStages),
        batteryPercent: battery.percent,
        batteryRaw: battery.raw,
        rttMs,
        sampledAt: Date.now(),
      };
    } finally {
      this.pollingInFlight = false;
    }
  }

  async readFullSnapshot(): Promise<DeviceSnapshot> {
    return this.runExclusive(async () => {
      const firmwareVersion = await this.getFirmwareVersion();
      const serialNumber = await this.getSerialNumber();
      const battery = await this.getBatteryPercent();
      const pollingRate = await this.getPollingRate();
      const activeDpi = await this.getDpiXY();
      const dpiStages = await this.getDpiStages();
      const idleTimeSec = await this.getIdleTimeSec();
      const lowBattery = await this.getLowBatteryThreshold();
      const profileCount = await this.getProfilesCount();
      const standard = await this.getButtonLayerList('standard');
      const hypershift = await this.getButtonLayerList('hypershift');

      return {
        firmwareVersion,
        serialNumber,
        batteryPercent: battery.percent,
        batteryRaw: battery.raw,
        pollingRate,
        activeDpi,
        activeStageIndex: dpiStages.activeStageIndex,
        stages: dpiStages.stages,
        idleTimeSec,
        lowBatteryThresholdPercent: lowBattery.percent,
        lowBatteryRaw: lowBattery.raw,
        profileCount,
        buttons: { standard, hypershift },
      };
    });
  }
}
