import { describe, expect, it } from 'vitest';
import { createDemoTransport } from '../transport/demoTransport';
import {
  decodeButtonBinding,
  encodeButtonBinding,
  findKeyByDomCode,
  formatBindingLabel,
  RazerButtonId,
} from './buttonCodecs';
import {
  buildRazerReport,
  calculateRazerCrc,
  DEATHADDER_V2X_TX_ID,
  normalizeFeatureReportResponse,
  parseRazerReport,
  RazerStatus,
  V2X_COMMANDS,
} from './razerReport';
import { V2XDeviceClient } from './v2xDeviceClient';

describe('Razer 90-byte report framing and CRC', () => {
  it('computes XOR checksum over bytes 2..87 into byte 88', () => {
    const pkt = buildRazerReport(V2X_COMMANDS.getFirmwareVersion);
    expect(pkt.length).toBe(90);
    expect(pkt[0]).toBe(RazerStatus.NewCommand);
    expect(pkt[1]).toBe(DEATHADDER_V2X_TX_ID);
    expect(pkt[5]).toBe(0x02);
    expect(pkt[6]).toBe(0x00);
    expect(pkt[7]).toBe(0x81);
    expect(pkt[88]).toBe(0x02 ^ 0x00 ^ 0x81);
    expect(calculateRazerCrc(pkt)).toBe(pkt[88]);
  });

  it('normalizes 91-byte envelope by stripping leading report ID byte', () => {
    const pkt = buildRazerReport(V2X_COMMANDS.getBatteryLevel);
    const envelope = new Uint8Array(91);
    envelope[0] = 0x00;
    envelope.set(pkt, 1);
    const norm = normalizeFeatureReportResponse(envelope);
    expect(norm.length).toBe(90);
    const parsed = parseRazerReport(envelope);
    expect(parsed.crcValid).toBe(true);
    expect(parsed.header.commandClass).toBe(0x07);
    expect(parsed.header.commandId).toBe(0x80);
  });
});

describe('DeathAdder V2 X button mapping codecs', () => {
  it('round-trips mouse, keyboard, DPI, media, hypershift, double click, and disabled bindings', () => {
    const keyC = findKeyByDomCode('KeyC');
    expect(keyC).toBeDefined();
    if (!keyC) return;

    const samples = [
      { kind: 'disabled' as const },
      { kind: 'mouse' as const, mouseButtonId: RazerButtonId.MouseButton5 },
      { kind: 'double_click' as const },
      {
        kind: 'keyboard' as const,
        razerKeyId: keyC.razerKeyId,
        modifiers: { ctrl: true, shift: false, alt: false, win: false },
      },
      { kind: 'dpi' as const, action: 'CYCLE_UP' as const },
      { kind: 'dpi' as const, action: 'CLUTCH' as const, clutchX: 400, clutchY: 400 },
      { kind: 'media' as const, media: 'VolumeUp' as const },
      { kind: 'hypershift' as const },
    ];

    for (const sample of samples) {
      const encoded = encodeButtonBinding(sample);
      const decoded = decodeButtonBinding(encoded.fnId, encoded.dataSize, encoded.dataBytes);
      expect(decoded).toEqual(sample);
      expect(formatBindingLabel(decoded).length).toBeGreaterThan(0);
    }
  });

  it('encodes Right Click -> Keyboard Function -> Q (KeyQ) into a valid 10-arg Razer 0x02/0x0C report and clamps out-of-range clutch/raw sizes', async () => {
    const keyQ = findKeyByDomCode('KeyQ');
    expect(keyQ?.razerKeyId).toBe(17);

    const demo = createDemoTransport();
    const capturedTx: Uint8Array[] = [];
    const client = new V2XDeviceClient({
      id: 'demo',
      displayName: 'Capture Wrapper',
      isWirelessReceiver: false,
      sendFeatureReport: async (reportId, payload90) => {
        capturedTx.push(payload90.slice());
        await demo.sendFeatureReport(reportId, payload90);
      },
      receiveFeatureReport: (reportId) => demo.receiveFeatureReport(reportId),
    });

    await client.setButtonAssignment(RazerButtonId.RightClick, 'standard', {
      kind: 'keyboard',
      razerKeyId: keyQ?.razerKeyId ?? 17,
      modifiers: { ctrl: false, shift: false, alt: false, win: false },
    });

    const tx = capturedTx[0];
    expect(tx).toBeDefined();
    const parsed = parseRazerReport(tx);
    expect(parsed.crcValid).toBe(true);
    expect(parsed.header.commandClass).toBe(0x02);
    expect(parsed.header.commandId).toBe(0x0c);
    expect(parsed.header.dataSize).toBe(10);
    expect(Array.from(parsed.args)).toEqual([0x01, 0x02, 0x00, 0x02, 0x02, 0x00, 17, 0, 0, 0]);

    const layer = await client.getButtonLayerList('standard');
    expect(layer[RazerButtonId.RightClick]).toEqual({
      kind: 'keyboard',
      razerKeyId: 17,
      modifiers: { ctrl: false, shift: false, alt: false, win: false },
    });

    const clampedClutch = encodeButtonBinding({
      kind: 'dpi',
      action: 'CLUTCH',
      clutchX: 99999,
      clutchY: 10,
    });
    expect(
      decodeButtonBinding(clampedClutch.fnId, clampedClutch.dataSize, clampedClutch.dataBytes),
    ).toEqual({
      kind: 'dpi',
      action: 'CLUTCH',
      clutchX: 14000,
      clutchY: 100,
    });

    const boundedRaw = encodeButtonBinding({
      kind: 'raw',
      fnId: 0x12,
      dataSize: 99,
      payload: [1, 2, 3, 4, 5, 6],
    });
    expect(boundedRaw.dataSize).toBe(5);
  });
});

describe('V2XDeviceClient full end-to-end protocol flow (Demo Simulator)', () => {
  it('reads snapshot and applies DPI stages, polling rate, power timers, and button bindings', async () => {
    const client = new V2XDeviceClient(createDemoTransport());
    const snap = await client.readFullSnapshot();

    expect(snap.firmwareVersion).toBe('v1.2');
    expect(snap.serialNumber).toBe('PM2525H22401033');
    expect(snap.pollingRate).toBe(1000);
    expect(snap.stages.length).toBe(5);
    expect(Object.keys(snap.buttons.standard).length).toBe(9);

    await client.setPollingRate(500);
    await client.setDpiStages(2, [
      { x: 400, y: 400 },
      { x: 1200, y: 1400 },
      { x: 3200, y: 3200 },
    ]);
    await client.setIdleTimeSec(180);
    await client.setLowBatteryThreshold(15);
    await client.setButtonAssignment(RazerButtonId.MouseButton4, 'hypershift', {
      kind: 'media',
      media: 'MediaPlayOrPause',
    });

    const updated = await client.readFullSnapshot();
    expect(updated.pollingRate).toBe(500);
    expect(updated.activeStageIndex).toBe(2);
    expect(updated.stages).toEqual([
      { x: 400, y: 400 },
      { x: 1200, y: 1400 },
      { x: 3200, y: 3200 },
    ]);
    expect(updated.idleTimeSec).toBe(180);
    expect(updated.lowBatteryThresholdPercent).toBe(15);
    expect(updated.buttons.hypershift[RazerButtonId.MouseButton4]).toEqual({
      kind: 'media',
      media: 'MediaPlayOrPause',
    });
  });
});
