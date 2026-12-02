import {
  Activity,
  Battery,
  MousePointerClick,
  Pause,
  Play,
  RefreshCw,
  Sliders,
  Terminal,
  Usb,
  X,
} from 'lucide-react';
import { MotionConfig } from 'motion/react';
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ClickSpark,
  CountUp,
  LatticeLoader,
  ShapeGrid,
  ShinyText,
  SpotlightCard,
} from '@/components/react-bits';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { TooltipProvider } from '@/components/ui/tooltip';
import razerThsLogo from './assets/razer-ths.png';
import { CustomizeTab } from './components/CustomizeTab';
import { DiagnosticsTab, type SavedV2XProfile } from './components/DiagnosticsTab';
import { PerformanceTab } from './components/PerformanceTab';
import { PowerTab } from './components/PowerTab';
import {
  type ButtonBinding,
  type LayerMode,
  type RazerButtonIdValue,
  V2X_BUTTONS,
} from './protocol/buttonCodecs';
import {
  type DeviceSnapshot,
  type DpiStage,
  type HidEndpointDescriptor,
  type PacketTraceEntry,
  type PollingRateHz,
  V2XDeviceClient,
} from './protocol/v2xDeviceClient';
import {
  createBridgeTransport,
  getPlatformCapabilities,
  probeBridgeStatus,
  resolveBridgeBaseUrl,
  shouldAutoProbeBridge,
} from './transport/bridgeTransport';
import { createDemoTransport } from './transport/demoTransport';
import { connectViaWebHid } from './transport/webhidTransport';

type NavSection = 'customize' | 'performance' | 'power' | 'diagnostics';

export const App: React.FC = () => {
  const [section, setSection] = useState<NavSection>('customize');
  const [client, setClient] = useState<V2XDeviceClient | null>(null);
  const [snapshot, setSnapshot] = useState<DeviceSnapshot | null>(null);
  const [endpoints, setEndpoints] = useState<HidEndpointDescriptor[]>([]);
  const [traces, setTraces] = useState<PacketTraceEntry[]>([]);
  const [busy, setBusy] = useState<boolean>(false);
  const [banner, setBanner] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [bridgeAvailable, setBridgeAvailable] = useState<boolean>(false);
  const [livePaused, setLivePaused] = useState<boolean>(false);
  const [liveRttMs, setLiveRttMs] = useState<number | null>(null);
  const [liveStatusError, setLiveStatusError] = useState<string | null>(null);
  const [docHidden, setDocHidden] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.hidden : false,
  );

  const clientRef = useRef<V2XDeviceClient | null>(null);
  const traceUnsubRef = useRef<(() => void) | null>(null);
  const connectEpochRef = useRef<number>(0);
  const busyRef = useRef<boolean>(false);
  const stagesRef = useRef<DpiStage[] | undefined>(undefined);

  const setBusyState = useCallback((next: boolean) => {
    busyRef.current = next;
    setBusy(next);
  }, []);

  busyRef.current = busy;
  stagesRef.current = snapshot?.stages;

  const attachClient = useCallback(
    async (
      nextClient: V2XDeviceClient,
      options?: { initialBanner?: { kind: 'info' | 'error'; text: string } | null },
    ) => {
      const epoch = ++connectEpochRef.current;
      const previousClient = clientRef.current;
      const unsubNextTrace = nextClient.onTrace((entry) => {
        setTraces((prev) => [entry, ...prev].slice(0, 120));
      });

      setBusyState(true);
      try {
        const eps = (await nextClient.getTransport().getEndpoints?.()) ?? [];
        const snap = await nextClient.readFullSnapshot();

        if (connectEpochRef.current !== epoch) {
          unsubNextTrace();
          try {
            await nextClient.getTransport().close?.();
          } catch {
            // Ignore close errors for superseded connection attempts.
          }
          return;
        }

        traceUnsubRef.current?.();
        traceUnsubRef.current = unsubNextTrace;

        if (previousClient && previousClient !== nextClient) {
          try {
            await previousClient.getTransport().close?.();
          } catch {
            // Ignore close failures on the previous transport when switching transports.
          }
        }

        clientRef.current = nextClient;
        setClient(nextClient);
        setEndpoints(eps);
        setSnapshot(snap);
        setLiveRttMs(null);
        setLivePaused(false);
        setLiveStatusError(null);
        setBanner(options?.initialBanner ?? null);
      } catch (err) {
        unsubNextTrace();
        try {
          await nextClient.getTransport().close?.();
        } catch {
          // Ignore close errors when rolling back a failed connection attempt.
        }

        if (connectEpochRef.current !== epoch) {
          return;
        }

        if (nextClient.getTransport().id === 'bridge' || !previousClient) {
          if (previousClient) {
            traceUnsubRef.current?.();
            traceUnsubRef.current = null;
            try {
              await previousClient.getTransport().close?.();
            } catch {
              // Ignore close errors while falling back to Demo Simulator.
            }
          }
          const demoClient = new V2XDeviceClient(createDemoTransport());
          const unsubDemoTrace = demoClient.onTrace((entry) => {
            setTraces((prev) => [entry, ...prev].slice(0, 120));
          });
          traceUnsubRef.current = unsubDemoTrace;
          clientRef.current = demoClient;
          setClient(demoClient);
          const demoEps = (await demoClient.getTransport().getEndpoints?.()) ?? [];
          setEndpoints(demoEps);
          const demoSnap = await demoClient.readFullSnapshot();
          setSnapshot(demoSnap);
          setLiveRttMs(null);
          setLivePaused(false);
          setLiveStatusError(null);
          const errText = err instanceof Error ? err.message : String(err);
          setBanner({
            kind: 'error',
            text:
              nextClient.getTransport().id === 'bridge'
                ? `Windows HID Bridge read failed (${errText}) — using Demo Simulator.`
                : `${errText} — using Demo Simulator.`,
          });
          return;
        }
        throw err;
      } finally {
        if (connectEpochRef.current === epoch) {
          setBusyState(false);
        }
      }
    },
    [setBusyState],
  );

  const connectAuto = useCallback(async () => {
    if (!shouldAutoProbeBridge()) {
      setBridgeAvailable(false);
      await attachClient(new V2XDeviceClient(createDemoTransport()));
      return;
    }

    const startEpoch = connectEpochRef.current;
    const status = await probeBridgeStatus();
    if (connectEpochRef.current !== startEpoch) {
      return;
    }
    setBridgeAvailable(Boolean(status));
    if (status?.deviceConnected) {
      await attachClient(new V2XDeviceClient(createBridgeTransport()));
      return;
    }

    await attachClient(new V2XDeviceClient(createDemoTransport()), {
      initialBanner:
        status && !status.deviceConnected
          ? {
              kind: 'info',
              text: 'Windows HID Bridge is online, but 1532:009C is not plugged in — showing Demo Simulator until mouse connects.',
            }
          : {
              kind: 'info',
              text: 'Running in Demo Simulator mode. Start Start-Synapse-Web.bat or `node server/bridge.mjs` for live Windows HID communication, or try WebHID.',
            },
    });
  }, [attachClient]);

  useEffect(() => {
    void connectAuto();
    return () => {
      traceUnsubRef.current?.();
      traceUnsubRef.current = null;
      void clientRef.current?.getTransport().close?.();
    };
  }, [connectAuto]);

  useEffect(() => {
    const onVisibilityChange = () => {
      setDocHidden(document.hidden);
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  const transportId = client?.getTransport().id ?? 'demo';
  const isLiveHardware = transportId === 'bridge' || transportId === 'webhid';
  const platformCaps = getPlatformCapabilities();

  useEffect(() => {
    if (!client || !isLiveHardware || livePaused || docHidden) {
      return;
    }

    let cancelled = false;
    let consecutiveFailures = 0;

    const poll = async () => {
      if (cancelled || busyRef.current) return;
      try {
        const telemetry = await client.pollTelemetry(stagesRef.current, {
          busy: busyRef.current,
        });
        if (cancelled || !telemetry) return;
        consecutiveFailures = 0;
        setLiveStatusError(null);
        setLiveRttMs(telemetry.rttMs);
        setSnapshot((prev) =>
          prev
            ? {
                ...prev,
                batteryPercent: telemetry.batteryPercent,
                batteryRaw: telemetry.batteryRaw,
                activeDpi: telemetry.activeDpi,
                activeStageIndex: telemetry.activeStageIndex ?? prev.activeStageIndex,
              }
            : prev,
        );
      } catch (err) {
        if (cancelled) return;
        consecutiveFailures++;
        const msg = err instanceof Error ? err.message : String(err);
        const isFatal = /blocked|NotAllowedError|SecurityError|disconnected|closed/i.test(msg);
        if (isFatal || consecutiveFailures >= 3) {
          setLiveStatusError(msg);
          setLivePaused(true);
          setBanner({
            kind: 'error',
            text: isFatal
              ? msg
              : `Live telemetry paused after ${consecutiveFailures} failed reads (${msg}). Wake the mouse or check the transport connection, then press Resume.`,
          });
        }
      }
    };

    void poll();
    const timerId = window.setInterval(() => {
      void poll();
    }, 2000);

    return () => {
      cancelled = true;
      window.clearInterval(timerId);
    };
  }, [client, isLiveHardware, livePaused, docHidden]);

  async function handleConnectBridge() {
    setBusyState(true);
    try {
      const status = await probeBridgeStatus();
      setBridgeAvailable(Boolean(status));
      if (!status) {
        const statusUrl = `${resolveBridgeBaseUrl()}/api/hid/status`;
        throw new Error(
          `Windows HID Bridge not reachable at ${statusUrl}. Run Start-Synapse-Web.bat or \`node server/bridge.mjs\` locally, then retry.`,
        );
      }
      if (!status.deviceConnected) {
        setEndpoints(status.endpoints ?? []);
        throw new Error(
          'Bridge running, but Razer DeathAdder V2 X HyperSpeed (1532:009C) was not detected.',
        );
      }
      await attachClient(new V2XDeviceClient(createBridgeTransport()));
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyState(false);
    }
  }

  async function handleConnectWebHid() {
    setBusyState(true);
    try {
      const tr = await connectViaWebHid();
      await attachClient(new V2XDeviceClient(tr));
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyState(false);
    }
  }

  async function handleConnectDemo() {
    await attachClient(new V2XDeviceClient(createDemoTransport()));
  }

  async function handleSyncFromMouse() {
    if (!client) return;
    setBusyState(true);
    try {
      const snap = await client.readFullSnapshot();
      setSnapshot(snap);
      setBanner({ kind: 'info', text: 'Synchronized all settings from hardware memory.' });
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyState(false);
    }
  }

  async function handleAssignButton(
    buttonId: RazerButtonIdValue,
    layer: LayerMode,
    binding: ButtonBinding,
  ) {
    if (!client || !snapshot) return;
    setBusyState(true);
    try {
      const refreshedLayer = await client.runExclusive(async () => {
        await client.setButtonAssignment(buttonId, layer, binding);
        return client.getButtonLayerList(layer);
      });
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              buttons: {
                ...prev.buttons,
                [layer]: refreshedLayer,
              },
            }
          : prev,
      );
      setBanner(null);
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyState(false);
    }
  }

  async function handleResetLayer(layer: LayerMode) {
    if (!client || !snapshot) return;
    setBusyState(true);
    try {
      const refreshed = await client.runExclusive(async () => {
        for (const meta of V2X_BUTTONS) {
          await client.setButtonAssignment(meta.id, layer, meta.defaultBinding);
        }
        return client.getButtonLayerList(layer);
      });
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              buttons: { ...prev.buttons, [layer]: refreshed },
            }
          : prev,
      );
      setBanner({ kind: 'info', text: `Restored factory defaults for ${layer} layer.` });
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyState(false);
    }
  }

  async function handleApplyDpiStages(activeIndex: number, nextStages: DpiStage[]) {
    if (!client || !snapshot) return;
    setBusyState(true);
    try {
      const { verified, verifiedXY } = await client.runExclusive(async () => {
        await client.setDpiStages(activeIndex, nextStages);
        const selected = nextStages[Math.max(0, activeIndex - 1)] ?? nextStages[0];
        if (selected) {
          await client.setDpiXY(selected.x, selected.y);
        }
        const nextVerified = await client.getDpiStages();
        const nextVerifiedXY = await client.getDpiXY();
        return { verified: nextVerified, verifiedXY: nextVerifiedXY };
      });
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              activeStageIndex: verified.activeStageIndex,
              stages: verified.stages,
              activeDpi: verifiedXY,
            }
          : prev,
      );
      setBanner(null);
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyState(false);
    }
  }

  async function handleChangePollingRate(hz: PollingRateHz) {
    if (!client || !snapshot) return;
    setBusyState(true);
    try {
      const verified = await client.runExclusive(async () => {
        await client.setPollingRate(hz);
        return client.getPollingRate();
      });
      setSnapshot((prev) => (prev ? { ...prev, pollingRate: verified } : prev));
      setBanner(null);
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyState(false);
    }
  }

  async function handleRefreshBattery() {
    if (!client || !snapshot) return;
    setBusyState(true);
    try {
      const bat = await client.getBatteryPercent();
      setSnapshot((prev) =>
        prev ? { ...prev, batteryPercent: bat.percent, batteryRaw: bat.raw } : prev,
      );
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyState(false);
    }
  }

  async function handleSaveIdleMinutes(minutes: number) {
    if (!client || !snapshot) return;
    setBusyState(true);
    try {
      const sec = await client.setIdleTimeSec(minutes * 60);
      setSnapshot((prev) => (prev ? { ...prev, idleTimeSec: sec } : prev));
      setBanner(null);
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyState(false);
    }
  }

  async function handleSaveLowBatteryPercent(percent: number) {
    if (!client || !snapshot) return;
    setBusyState(true);
    try {
      const saved = await client.setLowBatteryThreshold(percent);
      setSnapshot((prev) =>
        prev
          ? { ...prev, lowBatteryThresholdPercent: saved.percent, lowBatteryRaw: saved.raw }
          : prev,
      );
      setBanner(null);
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyState(false);
    }
  }

  async function handleApplyProfile(profile: SavedV2XProfile) {
    if (!client) return;
    setBusyState(true);
    try {
      const snap = await client.runExclusive(async () => {
        await client.setPollingRate(profile.pollingRate);
        await client.setDpiStages(profile.activeStageIndex, profile.stages);
        const activeStage = profile.stages[Math.max(0, profile.activeStageIndex - 1)];
        if (activeStage) await client.setDpiXY(activeStage.x, activeStage.y);
        await client.setIdleTimeSec(profile.idleTimeSec);
        await client.setLowBatteryThreshold(profile.lowBatteryThresholdPercent);
        for (const meta of V2X_BUTTONS) {
          const std = profile.buttons.standard[meta.id];
          if (std) await client.setButtonAssignment(meta.id, 'standard', std);
          const hs = profile.buttons.hypershift[meta.id];
          if (hs) await client.setButtonAssignment(meta.id, 'hypershift', hs);
        }
        return client.readFullSnapshot();
      });
      setSnapshot(snap);
      setBanner({ kind: 'info', text: `Flashed preset "${profile.name}" to hardware.` });
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyState(false);
    }
  }

  return (
    <MotionConfig reducedMotion="user">
      <TooltipProvider>
        <div className="grid min-h-screen grid-rows-[auto_1fr] bg-background text-foreground md:h-screen md:grid-rows-[minmax(58px,auto)_1fr] md:overflow-hidden">
          <header className="flex min-h-[58px] flex-wrap items-center justify-between gap-x-6 gap-y-2.5 border-b border-border/80 bg-[#121212] px-4 py-2.5 md:px-6 md:py-2">
            <div className="flex min-w-0 items-center gap-3">
              <img src={razerThsLogo} alt="" className="size-7 shrink-0 object-contain" />
              <div className="min-w-0">
                <div className="font-display text-base leading-[1.15] font-semibold tracking-tight">
                  <ShinyText
                    text="Synapse Web · V2 X Edition"
                    color="#f3f3f3"
                    shineColor="#9ef58e"
                    speed={2.4}
                    delay={5}
                    shineWidth={30}
                  />
                </div>
                <div className="mt-0.5 text-xs font-medium text-muted-foreground">
                  Onboard Hardware Studio
                </div>
              </div>
            </div>

            <div className="flex min-w-0 flex-wrap items-center gap-2">
              {busy && (
                <div className="flex items-center rounded-full border border-primary/40 bg-primary/10 px-2.5 py-1 text-[#dffbd9]">
                  <LatticeLoader
                    label="Syncing"
                    pattern="orbit"
                    grid={3}
                    cellSize={4}
                    gap={1.5}
                    fontSize={12}
                    color="#44d62c"
                    showTimer={false}
                  />
                </div>
              )}

              <Badge
                variant="outline"
                className={
                  isLiveHardware
                    ? 'max-w-full gap-2 border-primary/45 bg-primary/12 px-2.5 py-1 text-xs text-[#dffbd9]'
                    : 'max-w-full gap-2 border-border/80 bg-card/80 px-2.5 py-1 text-xs text-muted-foreground'
                }
              >
                <span className="relative flex size-2 shrink-0" aria-hidden="true">
                  {isLiveHardware && (
                    <span className="absolute inline-flex h-full w-full rounded-full bg-primary opacity-75 motion-safe:animate-ping" />
                  )}
                  <span
                    className={`relative inline-flex size-2 rounded-full ${
                      isLiveHardware ? 'bg-primary' : 'bg-muted-foreground'
                    }`}
                  />
                </span>
                <span className="truncate">
                  {client?.getTransport().displayName ?? 'Connecting...'}
                </span>
              </Badge>

              {isLiveHardware && (
                <div
                  className="flex items-center gap-1 rounded-full border border-border/80 bg-card/80 px-2.5 py-0.5 text-xs tabular-nums"
                  title={liveStatusError ?? undefined}
                >
                  <span
                    className={
                      liveStatusError
                        ? 'text-red-300'
                        : livePaused || docHidden
                          ? 'text-muted-foreground'
                          : 'font-medium text-[#dffbd9]'
                    }
                  >
                    {liveStatusError
                      ? 'Offline'
                      : livePaused || docHidden
                        ? 'Paused'
                        : liveRttMs !== null
                          ? `Live · ${liveRttMs} ms`
                          : 'Live · -- ms'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setLiveStatusError(null);
                      setLivePaused((prev) => !prev);
                    }}
                    aria-label={livePaused ? 'Resume live telemetry' : 'Pause live telemetry'}
                    aria-pressed={livePaused}
                    className="ml-1 inline-flex size-5 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    {livePaused ? (
                      <Play className="size-3" aria-hidden="true" />
                    ) : (
                      <Pause className="size-3" aria-hidden="true" />
                    )}
                  </button>
                </div>
              )}

              {snapshot && (
                <>
                  <Badge
                    variant="outline"
                    className={
                      snapshot.batteryPercent <= 20
                        ? 'gap-1.5 border-amber-500/45 bg-amber-500/12 px-2.5 py-1 text-xs text-amber-200 tabular-nums'
                        : 'gap-1.5 border-border/80 bg-card/80 px-2.5 py-1 text-xs text-muted-foreground tabular-nums'
                    }
                  >
                    <Battery className="size-3.5" aria-hidden="true" />
                    <span className="inline-flex items-baseline">
                      <CountUp
                        to={snapshot.batteryPercent}
                        duration={0.35}
                        className="inline-block min-w-[3ch] text-right tabular-nums"
                      />
                      <span>%</span>
                    </span>
                  </Badge>

                  <Badge
                    variant="outline"
                    className="gap-1.5 border-border/80 bg-card/80 px-2.5 py-1 text-xs text-muted-foreground tabular-nums"
                  >
                    <Activity className="size-3.5" aria-hidden="true" />
                    <span className="inline-flex items-baseline gap-1">
                      <CountUp
                        to={snapshot.activeDpi.x}
                        duration={0.35}
                        className="inline-block min-w-[5ch] text-right tabular-nums"
                      />
                      <span>DPI · {snapshot.pollingRate} Hz</span>
                    </span>
                  </Badge>

                  <Badge
                    variant="outline"
                    className="max-w-full border-border/80 bg-card/80 px-2.5 py-1 font-mono text-xs text-muted-foreground tabular-nums"
                  >
                    {snapshot.firmwareVersion} · SN {snapshot.serialNumber}
                  </Badge>
                </>
              )}

              <ClickSpark className="inline-block" disabled={busy || !client}>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy || !client}
                  onClick={handleSyncFromMouse}
                  className="font-display font-semibold"
                >
                  <RefreshCw className={busy ? 'size-3.5 motion-safe:animate-spin' : 'size-3.5'} />{' '}
                  Sync
                </Button>
              </ClickSpark>
            </div>
          </header>

          <div className="grid grid-cols-1 md:min-h-0 md:grid-cols-[248px_1fr] md:overflow-hidden">
            <aside className="flex min-w-0 flex-col gap-4 border-b border-border/80 bg-[#161616] p-4 md:overflow-y-auto md:border-r md:border-b-0">
              <SpotlightCard
                intensity={0.07}
                borderGlow={0.22}
                className="bg-gradient-to-b from-[#1b1b1b] to-[#151515] py-3.5"
              >
                <CardContent className="px-4">
                  <div className="flex items-center gap-3">
                    <img src={razerThsLogo} alt="" className="size-7 shrink-0 object-contain" />
                    <div className="min-w-0 font-display text-sm leading-snug font-semibold text-foreground">
                      Razer DeathAdder V2 X HyperSpeed
                    </div>
                  </div>
                  <div className="mt-2 font-mono text-xs text-muted-foreground tabular-nums">
                    VID 0x1532 · PID 0x009C · 2.4 GHz
                  </div>
                </CardContent>
              </SpotlightCard>

              <nav className="flex flex-wrap gap-1.5 md:flex-col" aria-label="Device Sections">
                {(
                  [
                    { id: 'customize' as NavSection, label: 'Customize', icon: MousePointerClick },
                    { id: 'performance' as NavSection, label: 'Performance', icon: Sliders },
                    { id: 'power' as NavSection, label: 'Power', icon: Battery },
                    {
                      id: 'diagnostics' as NavSection,
                      label: 'Profiles & HID Lab',
                      icon: Terminal,
                    },
                  ] as const
                ).map(({ id, label, icon: Icon }) => {
                  const active = section === id;
                  return (
                    <Button
                      key={id}
                      type="button"
                      variant="ghost"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => setSection(id)}
                      className={
                        active
                          ? 'justify-start gap-2.5 border border-primary/45 bg-primary/12 px-3 py-2.5 font-display text-sm font-semibold text-foreground hover:bg-primary/18 dark:hover:bg-primary/18'
                          : 'justify-start gap-2.5 border border-transparent px-3 py-2.5 font-display text-sm font-medium text-muted-foreground hover:bg-white/5 hover:text-foreground dark:hover:bg-white/5'
                      }
                    >
                      <Icon className={`size-4 ${active ? 'text-primary' : ''}`} />
                      <span>{label}</span>
                      {active && (
                        <span
                          className="ml-auto size-1.5 shrink-0 rounded-full bg-primary"
                          aria-hidden="true"
                        />
                      )}
                    </Button>
                  );
                })}
              </nav>

              <div className="mt-auto flex flex-col gap-1.5 pt-3">
                <Separator className="mb-1.5" />
                <div className="px-0.5 text-xs font-semibold text-muted-foreground">
                  Hardware Transport
                </div>
                <p className="px-0.5 text-xs leading-snug text-muted-foreground">
                  {platformCaps.isAndroid
                    ? 'Android Chrome has no WebHID — Demo mode active.'
                    : platformCaps.isWindows
                      ? 'Windows: use Connect Bridge (WebHID blocks mice).'
                      : platformCaps.hasWebHid
                        ? 'Direct WebHID available on this browser.'
                        : 'WebHID unavailable here — Demo mode active.'}
                </p>
                {(
                  [
                    {
                      id: 'bridge',
                      label: bridgeAvailable ? 'Live Windows Bridge' : 'Connect Bridge',
                      disabled: busy,
                      onClick: handleConnectBridge,
                      icon: Usb,
                      title: 'Connect via local Windows HID Bridge (node server/bridge.mjs)',
                    },
                    {
                      id: 'webhid',
                      label: 'WebHID Direct',
                      disabled: busy || !platformCaps.hasWebHid,
                      onClick: handleConnectWebHid,
                      icon: undefined,
                      title: platformCaps.hasWebHid
                        ? platformCaps.isWindows
                          ? 'Direct browser WebHID picker (Windows Chromium blocks Mouse 0001:0002 feature reports — use Connect Bridge if writes are blocked)'
                          : 'Direct browser WebHID picker (macOS / Linux)'
                        : 'WebHID is not supported in this browser',
                    },
                    {
                      id: 'demo',
                      label: 'Demo Simulator',
                      disabled: busy,
                      onClick: handleConnectDemo,
                      icon: undefined,
                      title: undefined,
                    },
                  ] as const
                ).map(({ id, label, disabled, onClick, icon: Icon, title }) => {
                  const active = transportId === id;
                  return (
                    <Button
                      key={id}
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={disabled}
                      onClick={onClick}
                      title={title}
                      aria-pressed={active}
                      className={
                        active
                          ? 'w-full justify-start gap-2 border-primary/50 bg-primary/12 font-medium text-foreground hover:bg-primary/18 dark:border-primary/50 dark:bg-primary/12 dark:hover:bg-primary/18'
                          : 'w-full justify-start gap-2 border-border/80 bg-transparent font-normal text-muted-foreground hover:bg-white/5 hover:text-foreground dark:border-border/80 dark:bg-transparent dark:hover:bg-white/5'
                      }
                    >
                      {Icon && (
                        <Icon
                          className={`size-3.5 shrink-0 ${active ? 'text-primary' : ''}`}
                          aria-hidden="true"
                        />
                      )}
                      <span>{label}</span>
                      {active && (
                        <span
                          className="ml-auto size-2 shrink-0 rounded-full bg-primary"
                          aria-hidden="true"
                        />
                      )}
                    </Button>
                  );
                })}
              </div>
            </aside>

            <div className="synapse-canvas relative min-w-0 md:h-full md:min-h-0 md:overflow-hidden">
              <ShapeGrid
                shape="hexagon"
                direction="none"
                lineColor="#1f2a1d"
                hoverColor="#44d62c"
                opacity={0.15}
                className="pointer-events-none absolute inset-0 z-0"
              />
              <main className="relative z-10 min-w-0 p-4 md:h-full md:overflow-y-auto md:p-6">
                {banner && (
                  <Alert
                    role="status"
                    variant={banner.kind === 'error' ? 'destructive' : 'default'}
                    className={
                      banner.kind === 'error'
                        ? 'mb-4 flex min-w-0 items-start justify-between gap-3 overflow-hidden border-destructive/55 bg-destructive/15 py-2.5 text-red-200 sm:items-center'
                        : 'mb-4 flex min-w-0 items-start justify-between gap-3 overflow-hidden border-primary/45 bg-primary/10 py-2.5 text-[#dffbd9] sm:items-center'
                    }
                  >
                    <AlertDescription className="block min-w-0 flex-1 break-words [overflow-wrap:anywhere] text-current">
                      {banner.text}
                    </AlertDescription>
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      onClick={() => setBanner(null)}
                      className="ml-3 shrink-0"
                    >
                      <X className="size-3.5" /> Dismiss
                    </Button>
                  </Alert>
                )}

                {!snapshot ? (
                  <Card className="border-border bg-card py-6">
                    <CardContent className="flex items-center">
                      <LatticeLoader
                        label="Reading device state..."
                        pattern="orbit"
                        grid={3}
                        cellSize={5}
                        gap={2}
                        fontSize={13}
                        color="#44d62c"
                        showTimer={false}
                      />
                    </CardContent>
                  </Card>
                ) : section === 'customize' ? (
                  <CustomizeTab
                    bindings={snapshot.buttons}
                    busy={busy}
                    onAssignButton={handleAssignButton}
                    onResetLayer={handleResetLayer}
                  />
                ) : section === 'performance' ? (
                  <PerformanceTab
                    stages={snapshot.stages}
                    activeStageIndex={snapshot.activeStageIndex}
                    pollingRate={snapshot.pollingRate}
                    busy={busy}
                    onApplyDpiStages={handleApplyDpiStages}
                    onChangePollingRate={handleChangePollingRate}
                  />
                ) : section === 'power' ? (
                  <PowerTab
                    batteryPercent={snapshot.batteryPercent}
                    batteryRaw={snapshot.batteryRaw}
                    idleTimeSec={snapshot.idleTimeSec}
                    lowBatteryPercent={snapshot.lowBatteryThresholdPercent}
                    lowBatteryRaw={snapshot.lowBatteryRaw}
                    busy={busy}
                    onRefreshBattery={handleRefreshBattery}
                    onSaveIdleMinutes={handleSaveIdleMinutes}
                    onSaveLowBatteryPercent={handleSaveLowBatteryPercent}
                  />
                ) : (
                  <DiagnosticsTab
                    snapshot={snapshot}
                    transportName={client?.getTransport().displayName ?? ''}
                    endpoints={endpoints}
                    traces={traces}
                    busy={busy}
                    onApplyProfile={handleApplyProfile}
                    onClearTraces={() => setTraces([])}
                  />
                )}
              </main>
            </div>
          </div>
        </div>
      </TooltipProvider>
    </MotionConfig>
  );
};
