import { encodeButtonBinding, V2X_BUTTONS } from '../protocol/buttonCodecs';
import {
  calculateRazerCrc,
  parseRazerReport,
  RAZER_REPORT_LENGTH,
  RazerStatus,
} from '../protocol/razerReport';
import type { HidTransport } from '../protocol/v2xDeviceClient';

interface DemoButtonSlot {
  fnId: number;
  dataSize: number;
  dataBytes: number[];
}

export function createDemoTransport(): HidTransport {
  let pollingByte = 0x01; // 1000Hz
  let activeDpi = { x: 1600, y: 1600 };
  let activeStage = 1;
  let stages = [
    { x: 1600, y: 1600 },
    { x: 800, y: 800 },
    { x: 1600, y: 1600 },
    { x: 3200, y: 3200 },
    { x: 6400, y: 6400 },
  ];
  let idleTimeSec = 420;
  let lowBatteryRaw = 0x0d; // 5%
  const batteryRaw = 0x33; // 20%

  const layers: Record<number, Map<number, DemoButtonSlot>> = {
    0: new Map(),
    1: new Map(),
  };

  for (const btn of V2X_BUTTONS) {
    const enc = encodeButtonBinding(btn.defaultBinding);
    layers[0].set(btn.id, {
      fnId: enc.fnId,
      dataSize: enc.dataSize,
      dataBytes: [...enc.dataBytes],
    });
    layers[1].set(btn.id, {
      fnId: enc.fnId,
      dataSize: enc.dataSize,
      dataBytes: [...enc.dataBytes],
    });
  }

  let pendingReply: Uint8Array = new Uint8Array(RAZER_REPORT_LENGTH);

  function buildReply(
    tx: Uint8Array,
    status: number,
    outArgs: number[],
    dataSizeOverride?: number,
  ): Uint8Array {
    const resp = new Uint8Array(RAZER_REPORT_LENGTH);
    resp[0] = status;
    resp[1] = tx[1];
    resp[2] = tx[2];
    resp[3] = tx[3];
    resp[4] = tx[4];
    resp[5] = dataSizeOverride ?? tx[5];
    resp[6] = tx[6];
    resp[7] = tx[7];
    for (let i = 0; i < Math.min(outArgs.length, 80); i++) {
      resp[8 + i] = outArgs[i] & 0xff;
    }
    resp[88] = calculateRazerCrc(resp);
    return resp;
  }

  return {
    id: 'demo',
    displayName: 'Demo Simulator (Virtual 0x009C)',
    isWirelessReceiver: false,

    async sendFeatureReport(_reportId: number, payload90: Uint8Array): Promise<void> {
      const parsed = parseRazerReport(payload90);
      const cls = parsed.header.commandClass;
      const cmd = parsed.header.commandId;
      const a = payload90.slice(8);

      // Firmware v1.2
      if (cls === 0x00 && cmd === 0x81) {
        pendingReply = buildReply(payload90, RazerStatus.Successful, [1, 2]);
        return;
      }
      // Serial
      if (cls === 0x00 && cmd === 0x82) {
        const sn = Array.from('PM2525H22401033\0\0\0\0\0\0\0', (c) => c.charCodeAt(0));
        pendingReply = buildReply(payload90, RazerStatus.Successful, sn);
        return;
      }
      // Get Polling Rate
      if (cls === 0x00 && cmd === 0x85) {
        pendingReply = buildReply(payload90, RazerStatus.Successful, [pollingByte]);
        return;
      }
      // Set Polling Rate
      if (cls === 0x00 && cmd === 0x05) {
        pollingByte = a[0];
        pendingReply = buildReply(payload90, RazerStatus.Successful, [pollingByte]);
        return;
      }
      // Profiles List
      if (cls === 0x05 && cmd === 0x81) {
        pendingReply = buildReply(payload90, RazerStatus.Successful, [1, 1], 2);
        return;
      }
      // Get DPI XY
      if (cls === 0x04 && cmd === 0x85) {
        pendingReply = buildReply(payload90, RazerStatus.Successful, [
          a[0],
          (activeDpi.x >> 8) & 0xff,
          activeDpi.x & 0xff,
          (activeDpi.y >> 8) & 0xff,
          activeDpi.y & 0xff,
          0,
          0,
        ]);
        return;
      }
      // Set DPI XY
      if (cls === 0x04 && cmd === 0x05) {
        activeDpi = { x: (a[1] << 8) | a[2], y: (a[3] << 8) | a[4] };
        pendingReply = buildReply(payload90, RazerStatus.Successful, [...a.slice(0, 7)]);
        return;
      }
      // Get DPI Stages
      if (cls === 0x04 && cmd === 0x86) {
        const buf: number[] = [0x01, activeStage, stages.length];
        stages.forEach((st, i) => {
          buf.push(i + 1, (st.x >> 8) & 0xff, st.x & 0xff, (st.y >> 8) & 0xff, st.y & 0xff, 0, 0);
        });
        pendingReply = buildReply(payload90, RazerStatus.Successful, buf);
        return;
      }
      // Set DPI Stages
      if (cls === 0x04 && cmd === 0x06) {
        activeStage = a[1];
        const cnt = a[2];
        const next: { x: number; y: number }[] = [];
        for (let i = 0; i < cnt; i++) {
          const off = 3 + i * 7;
          next.push({ x: (a[off + 1] << 8) | a[off + 2], y: (a[off + 3] << 8) | a[off + 4] });
        }
        if (next.length > 0) {
          stages = next;
          activeDpi = next[Math.min(activeStage - 1, next.length - 1)];
        }
        pendingReply = buildReply(payload90, RazerStatus.Successful, [...a.slice(0, 38)]);
        return;
      }
      // Battery Level
      if (cls === 0x07 && cmd === 0x80) {
        pendingReply = buildReply(payload90, RazerStatus.Successful, [0x00, batteryRaw]);
        return;
      }
      // Get / Set Low Battery Threshold
      if (cls === 0x07 && cmd === 0x81) {
        pendingReply = buildReply(payload90, RazerStatus.Successful, [lowBatteryRaw]);
        return;
      }
      if (cls === 0x07 && cmd === 0x01) {
        lowBatteryRaw = a[0];
        pendingReply = buildReply(payload90, RazerStatus.Successful, [lowBatteryRaw]);
        return;
      }
      // Get / Set Idle Time
      if (cls === 0x07 && cmd === 0x83) {
        pendingReply = buildReply(payload90, RazerStatus.Successful, [
          (idleTimeSec >> 8) & 0xff,
          idleTimeSec & 0xff,
        ]);
        return;
      }
      if (cls === 0x07 && cmd === 0x03) {
        idleTimeSec = (a[0] << 8) | a[1];
        pendingReply = buildReply(payload90, RazerStatus.Successful, [a[0], a[1]]);
        return;
      }
      // Get Button Assignment List (0x02, 0x8E)
      if (cls === 0x02 && cmd === 0x8e) {
        const mode = a[1] === 1 ? 1 : 0;
        const buf = new Array(80).fill(0);
        buf[0] = 0x01;
        buf[1] = mode;
        buf[2] = 0x00;
        let off = 3;
        for (const [bid, slot] of layers[mode].entries()) {
          if (off + 8 > 80) break;
          buf[off] = bid;
          buf[off + 1] = slot.fnId;
          buf[off + 2] = slot.dataSize;
          for (let i = 0; i < 5; i++) buf[off + 3 + i] = slot.dataBytes[i] ?? 0;
          off += 8;
        }
        pendingReply = buildReply(payload90, RazerStatus.Successful, buf, 80);
        return;
      }
      // Set Single Button Assignment (0x02, 0x0C)
      if (cls === 0x02 && cmd === 0x0c) {
        const bid = a[1];
        const mode = a[2] === 1 ? 1 : 0;
        const fnId = a[3];
        const dataSize = a[4];
        const dataBytes = [a[5], a[6], a[7], a[8], a[9]];
        layers[mode].set(bid, { fnId, dataSize, dataBytes });
        pendingReply = buildReply(payload90, RazerStatus.Successful, [...a.slice(0, 10)], 10);
        return;
      }

      pendingReply = buildReply(payload90, RazerStatus.NotSupported, []);
    },

    async receiveFeatureReport(): Promise<Uint8Array> {
      return pendingReply;
    },

    async getEndpoints() {
      return [
        {
          vendorId: 0x1532,
          productId: 0x009c,
          usagePage: 0x0001,
          usage: 0x0002,
          featureReportByteLength: 91,
          inputReportByteLength: 9,
          outputReportByteLength: 0,
          productName: 'Razer DeathAdder V2 X HyperSpeed (Simulated)',
        },
      ];
    },
  };
}
