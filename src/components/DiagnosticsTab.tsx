import { ChevronDown, Download, Trash2, Upload } from 'lucide-react';
import type React from 'react';
import { useRef, useState } from 'react';
import { ClickSpark, GlareHover, SpotlightCard } from '@/components/react-bits';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { type ButtonBinding, RazerButtonId, V2X_BUTTONS } from '@/protocol/buttonCodecs';
import type {
  DeviceSnapshot,
  HidEndpointDescriptor,
  PacketTraceEntry,
  PollingRateHz,
} from '@/protocol/v2xDeviceClient';

export interface SavedV2XProfile {
  version: 1;
  device: 'Razer DeathAdder V2 X HyperSpeed (1532:009C)';
  name: string;
  pollingRate: PollingRateHz;
  activeStageIndex: number;
  stages: { x: number; y: number }[];
  idleTimeSec: number;
  lowBatteryThresholdPercent: number;
  buttons: {
    standard: Record<number, ButtonBinding>;
    hypershift: Record<number, ButtonBinding>;
  };
}

interface DiagnosticsTabProps {
  snapshot: DeviceSnapshot;
  transportName: string;
  endpoints: HidEndpointDescriptor[];
  traces: PacketTraceEntry[];
  busy: boolean;
  onApplyProfile: (profile: SavedV2XProfile) => Promise<void>;
  onClearTraces: () => void;
}

export const DiagnosticsTab: React.FC<DiagnosticsTabProps> = ({
  snapshot,
  transportName,
  endpoints,
  traces,
  busy,
  onApplyProfile,
  onClearTraces,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [hidOpen, setHidOpen] = useState<boolean>(false);
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(false);

  function exportCurrentProfile() {
    const profile: SavedV2XProfile = {
      version: 1,
      device: 'Razer DeathAdder V2 X HyperSpeed (1532:009C)',
      name: 'deathadder-v2x-profile',
      pollingRate: snapshot.pollingRate,
      activeStageIndex: snapshot.activeStageIndex,
      stages: snapshot.stages,
      idleTimeSec: snapshot.idleTimeSec,
      lowBatteryThresholdPercent: snapshot.lowBatteryThresholdPercent,
      buttons: snapshot.buttons,
    };
    const blob = new Blob([JSON.stringify(profile, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `deathadder-v2x-${snapshot.serialNumber || 'profile'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImport(ev: React.ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as SavedV2XProfile;
      if (parsed.version !== 1 || !Array.isArray(parsed.stages)) {
        throw new Error('Invalid DeathAdder V2 X profile JSON');
      }
      await onApplyProfile(parsed);
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err));
    } finally {
      ev.target.value = '';
    }
  }

  function makePreset(preset: 'esports' | 'work'): SavedV2XProfile {
    const std: Record<number, ButtonBinding> = {};
    const hs: Record<number, ButtonBinding> = {};
    for (const b of V2X_BUTTONS) {
      std[b.id] = b.defaultBinding;
      hs[b.id] = b.defaultBinding;
    }

    if (preset === 'esports') {
      return {
        version: 1,
        device: 'Razer DeathAdder V2 X HyperSpeed (1532:009C)',
        name: 'Esports FPS (1000 Hz / 800 DPI)',
        pollingRate: 1000,
        activeStageIndex: 2,
        stages: [
          { x: 400, y: 400 },
          { x: 800, y: 800 },
          { x: 1600, y: 1600 },
          { x: 3200, y: 3200 },
        ],
        idleTimeSec: 600,
        lowBatteryThresholdPercent: 10,
        buttons: { standard: std, hypershift: hs },
      };
    }

    std[RazerButtonId.MouseButton4] = { kind: 'hypershift' };
    hs[RazerButtonId.ScrollClick] = { kind: 'media', media: 'MediaPlayOrPause' };
    hs[RazerButtonId.DpiUp] = { kind: 'media', media: 'VolumeUp' };
    hs[RazerButtonId.DpiDown] = { kind: 'media', media: 'VolumeDown' };

    return {
      version: 1,
      device: 'Razer DeathAdder V2 X HyperSpeed (1532:009C)',
      name: 'Desktop / Productivity + Media Hypershift',
      pollingRate: 500,
      activeStageIndex: 1,
      stages: [
        { x: 1600, y: 1600 },
        { x: 2400, y: 2400 },
        { x: 3200, y: 3200 },
      ],
      idleTimeSec: 300,
      lowBatteryThresholdPercent: 15,
      buttons: { standard: std, hypershift: hs },
    };
  }

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <SpotlightCard intensity={0.07} borderGlow={0.22} className="min-w-0 py-5">
        <CardHeader className="px-6">
          <CardTitle className="font-display text-base font-semibold text-foreground">
            Onboard Profile &amp; Quick Presets
          </CardTitle>
          <CardDescription>
            Onboard memory slot ({snapshot.profileCount}) — back up JSON or flash a preset.
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-wrap items-center gap-2.5 px-6">
          <ClickSpark className="inline-block">
            <GlareHover
              className="w-auto rounded-md"
              glareColor="#dffbd9"
              glareOpacity={0.09}
              variant="sheen"
            >
              <Button
                type="button"
                className="font-display font-semibold focus-visible:ring-inset"
                onClick={exportCurrentProfile}
              >
                <Download className="size-3.5" /> Export Profile JSON
              </Button>
            </GlareHover>
          </ClickSpark>
          <ClickSpark className="inline-block" disabled={busy}>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="border-border bg-background/70 hover:bg-accent"
            >
              <Upload className="size-3.5" /> Import &amp; Flash JSON
            </Button>
          </ClickSpark>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={handleImport}
          />
          <ClickSpark className="inline-block" disabled={busy}>
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => onApplyProfile(makePreset('esports'))}
            >
              Flash Esports 1000Hz Preset
            </Button>
          </ClickSpark>
          <ClickSpark className="inline-block" disabled={busy}>
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => onApplyProfile(makePreset('work'))}
            >
              Flash Desktop + Hypershift Media Preset
            </Button>
          </ClickSpark>
        </CardContent>
      </SpotlightCard>

      <Collapsible open={hidOpen} onOpenChange={setHidOpen}>
        <Card className="min-w-0 border-border bg-card py-0 shadow-[0_1px_2px_0_rgba(0,0,0,0.35),0_18px_36px_-24px_rgba(0,0,0,0.6)]">
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="flex w-full items-center justify-between gap-3 rounded-xl px-6 py-4 text-left transition-colors hover:bg-white/[0.03] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                <span className="font-display text-base font-semibold text-foreground">
                  Windows HID Interface Discovery ({transportName})
                </span>
                <Badge
                  variant="outline"
                  className="border-border/80 bg-background/70 font-mono text-xs text-muted-foreground tabular-nums"
                >
                  {endpoints.length} {endpoints.length === 1 ? 'endpoint' : 'endpoints'}
                </Badge>
              </div>
              <ChevronDown
                className={`size-4 shrink-0 text-muted-foreground transition-transform duration-200 ${
                  hidOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
          </CollapsibleTrigger>

          <CollapsibleContent className="border-t border-border/70 py-4">
            <CardHeader className="px-6 pb-3">
              <CardDescription>
                Razer DeathAdder V2 X HyperSpeed (
                <code className="rounded bg-background/70 px-1.5 py-0.5 font-mono text-xs text-foreground">
                  VID 0x1532 / PID 0x009C
                </code>
                ) exposes its 91-byte Razer Feature Report endpoint on{' '}
                <code className="rounded bg-background/70 px-1.5 py-0.5 font-mono text-xs text-foreground">
                  MI_00
                </code>{' '}
                (
                <code className="rounded bg-background/70 px-1.5 py-0.5 font-mono text-xs text-foreground">
                  UsagePage 0x0001 / Usage 0x0002
                </code>
                ).
              </CardDescription>
            </CardHeader>

            <CardContent className="px-6">
              <div className="overflow-x-auto rounded-lg border border-border/80 bg-background/50">
                <Table className="font-mono text-xs tabular-nums">
                  <TableHeader>
                    <TableRow className="border-border hover:bg-transparent">
                      {['UsagePage', 'Usage', 'FeatureLen', 'InLen', 'OutLen', 'Role'].map(
                        (col) => (
                          <TableHead
                            key={col}
                            className="px-3 py-2.5 font-sans text-xs font-semibold text-muted-foreground"
                          >
                            {col}
                          </TableHead>
                        ),
                      )}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {endpoints.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="px-3 py-3 text-muted-foreground">
                          No live endpoint enumeration available in current transport mode.
                        </TableCell>
                      </TableRow>
                    ) : (
                      endpoints.map((ep) => (
                        <TableRow
                          key={
                            ep.path ||
                            `${ep.vendorId}-${ep.productId}-${ep.usagePage}-${ep.usage}-${ep.featureReportByteLength}-${ep.inputReportByteLength}-${ep.outputReportByteLength}-${ep.productName}`
                          }
                          className="border-border/70"
                        >
                          <TableCell className="px-3 py-2.5">
                            0x{ep.usagePage.toString(16).padStart(4, '0').toUpperCase()}
                          </TableCell>
                          <TableCell className="px-3 py-2.5">
                            0x{ep.usage.toString(16).padStart(4, '0').toUpperCase()}
                          </TableCell>
                          <TableCell className="px-3 py-2.5">
                            {ep.featureReportByteLength === 91 ? (
                              <Badge
                                variant="outline"
                                className="gap-1.5 border-primary/50 bg-primary/12 font-mono text-xs text-[#dffbd9]"
                              >
                                <span className="relative flex size-1.5" aria-hidden="true">
                                  <span className="absolute inline-flex h-full w-full rounded-full bg-primary opacity-75 motion-safe:animate-ping" />
                                  <span className="relative inline-flex size-1.5 rounded-full bg-primary" />
                                </span>
                                91
                              </Badge>
                            ) : (
                              ep.featureReportByteLength
                            )}
                          </TableCell>
                          <TableCell className="px-3 py-2.5">{ep.inputReportByteLength}</TableCell>
                          <TableCell className="px-3 py-2.5">{ep.outputReportByteLength}</TableCell>
                          <TableCell className="px-3 py-2.5 font-sans">
                            {ep.featureReportByteLength === 91
                              ? 'Razer Protocol Feature Report Channel (Active)'
                              : ep.usagePage === 0x000c
                                ? 'Consumer Media Input'
                                : ep.usage === 6
                                  ? 'Keyboard Macro Endpoint'
                                  : 'Standard HID Input'}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </CollapsibleContent>
        </Card>
      </Collapsible>

      <Collapsible open={inspectorOpen} onOpenChange={setInspectorOpen}>
        <Card className="min-w-0 border-border bg-card py-0 shadow-[0_1px_2px_0_rgba(0,0,0,0.35),0_18px_36px_-24px_rgba(0,0,0,0.6)]">
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="flex w-full items-center justify-between gap-3 rounded-xl px-6 py-4 text-left transition-colors hover:bg-white/[0.03] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                <span className="font-display text-base font-semibold text-foreground">
                  Live 90-Byte Razer HID Packet Inspector
                </span>
                <Badge
                  variant="outline"
                  className="border-border/80 bg-background/70 font-mono text-xs text-muted-foreground tabular-nums"
                >
                  {traces.length} / 120
                </Badge>
              </div>
              <ChevronDown
                className={`size-4 shrink-0 text-muted-foreground transition-transform duration-200 ${
                  inspectorOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
          </CollapsibleTrigger>

          <CollapsibleContent className="border-t border-border/70 py-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-6">
              <p className="text-sm text-muted-foreground">
                Real-time 90-byte feature report TX/RX stream ({traces.length} of 120 buffered).
              </p>
              <Button type="button" size="sm" variant="outline" onClick={onClearTraces}>
                <Trash2 className="size-3.5" /> Clear Log
              </Button>
            </div>

            <CardContent className="px-6">
              <ScrollArea className="h-[340px] rounded-lg border border-border/80 bg-background/50">
                <Table className="font-mono text-xs tabular-nums">
                  <TableHeader>
                    <TableRow className="border-border hover:bg-transparent">
                      {[
                        '#',
                        'Time',
                        'Command',
                        'Cls / Cmd',
                        'Status',
                        'ms',
                        'TX Head',
                        'RX Args',
                      ].map((col) => (
                        <TableHead
                          key={col}
                          className="px-3 py-2.5 font-sans text-xs font-semibold text-muted-foreground"
                        >
                          {col}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {traces.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={8} className="px-3 py-3 text-muted-foreground">
                          No HID packets captured yet.
                        </TableCell>
                      </TableRow>
                    ) : (
                      traces.map((t) => (
                        <TableRow key={t.id} className="border-border/60">
                          <TableCell className="px-3 py-2.5">{t.id}</TableCell>
                          <TableCell className="px-3 py-2.5">{t.timestamp}</TableCell>
                          <TableCell className="px-3 py-2.5 font-sans">{t.label}</TableCell>
                          <TableCell className="px-3 py-2.5">
                            0x{t.commandClass.toString(16).padStart(2, '0')} / 0x
                            {t.commandId.toString(16).padStart(2, '0')}
                          </TableCell>
                          <TableCell className="px-3 py-2.5">
                            <Badge
                              variant="outline"
                              className={
                                t.status === 2
                                  ? 'border-primary/45 bg-primary/12 text-[#dffbd9]'
                                  : 'border-destructive/50 bg-destructive/15 text-red-300'
                              }
                            >
                              {t.statusText}
                            </Badge>
                          </TableCell>
                          <TableCell className="px-3 py-2.5">{t.latencyMs}</TableCell>
                          <TableCell className="max-w-[210px] px-3 py-2.5 break-all whitespace-normal">
                            {t.txHex}
                          </TableCell>
                          <TableCell className="max-w-[240px] px-3 py-2.5 break-all whitespace-normal">
                            {t.dataHex || '—'}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </ScrollArea>
            </CardContent>
          </CollapsibleContent>
        </Card>
      </Collapsible>
    </div>
  );
};
