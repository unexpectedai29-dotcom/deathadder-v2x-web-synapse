import { BatteryCharging, ChevronDown, RefreshCw } from 'lucide-react';
import type React from 'react';
import { useEffect, useState } from 'react';
import { ClickSpark, CountUp, SpotlightCard } from '@/components/react-bits';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Progress } from '@/components/ui/progress';
import { Slider } from '@/components/ui/slider';

interface PowerTabProps {
  batteryPercent: number;
  batteryRaw: number;
  idleTimeSec: number;
  lowBatteryPercent: number;
  lowBatteryRaw: number;
  busy: boolean;
  onRefreshBattery: () => Promise<void>;
  onSaveIdleMinutes: (minutes: number) => Promise<void>;
  onSaveLowBatteryPercent: (percent: number) => Promise<void>;
}

export const PowerTab: React.FC<PowerTabProps> = ({
  batteryPercent,
  batteryRaw,
  idleTimeSec,
  lowBatteryPercent,
  lowBatteryRaw,
  busy,
  onRefreshBattery,
  onSaveIdleMinutes,
  onSaveLowBatteryPercent,
}) => {
  const [idleMin, setIdleMin] = useState<number>(
    Math.max(1, Math.min(15, Math.round(idleTimeSec / 60))),
  );
  const [lowPct, setLowPct] = useState<number>(lowBatteryPercent);
  const [thresholdsOpen, setThresholdsOpen] = useState<boolean>(false);

  useEffect(() => {
    setIdleMin(Math.max(1, Math.min(15, Math.round(idleTimeSec / 60))));
  }, [idleTimeSec]);

  useEffect(() => {
    setLowPct(lowBatteryPercent);
  }, [lowBatteryPercent]);

  const progressColor =
    batteryPercent <= 15
      ? '[&_[data-slot=progress-indicator]]:bg-destructive'
      : batteryPercent <= 25
        ? '[&_[data-slot=progress-indicator]]:bg-amber-500'
        : '[&_[data-slot=progress-indicator]]:bg-primary';

  const heroSpotlightColor =
    batteryPercent <= 15 ? '#c62828' : batteryPercent <= 25 ? '#f59e0b' : '#44d62c';

  const batteryIconColor =
    batteryPercent <= 15
      ? 'text-[#ff8585]'
      : batteryPercent <= 25
        ? 'text-amber-400'
        : 'text-primary';

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <SpotlightCard
        spotlightColor={heroSpotlightColor}
        intensity={0.07}
        borderGlow={0.22}
        className="min-w-0 py-5"
      >
        <CardHeader className="px-6">
          <CardTitle className="font-display text-base font-semibold text-foreground">
            AA / AAA Hybrid Battery Telemetry
          </CardTitle>
          <CardDescription>
            DeathAdder V2 X HyperSpeed runs on one AA or AAA battery via the angled dual-slot bay
            (up to ~235 hours on HyperSpeed 2.4 GHz). Reporting uses firmware command{' '}
            <code className="rounded bg-background/70 px-1.5 py-0.5 font-mono text-xs text-foreground">
              0x07 / 0x80
            </code>
            .
          </CardDescription>
          <CardAction>
            <ClickSpark className="inline-block" disabled={busy}>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={onRefreshBattery}
              >
                <RefreshCw className={busy ? 'size-3.5 motion-safe:animate-spin' : 'size-3.5'} />{' '}
                Poll Battery
              </Button>
            </ClickSpark>
          </CardAction>
        </CardHeader>

        <CardContent className="flex flex-col gap-3.5 px-6">
          <div className="flex flex-wrap items-baseline gap-3">
            <BatteryCharging
              className={`size-6 self-center ${batteryIconColor}`}
              aria-hidden="true"
            />
            <span className="font-display text-4xl font-bold tracking-tight tabular-nums">
              <CountUp
                to={batteryPercent}
                duration={0.35}
                suffix="%"
                className="inline-block min-w-[4.2ch] tabular-nums"
              />
            </span>
            <span className="rounded-md border border-border/80 bg-background/70 px-2.5 py-0.5 font-mono text-xs text-muted-foreground tabular-nums">
              raw 0x{batteryRaw.toString(16).padStart(2, '0').toUpperCase()} / 0xFF
            </span>
          </div>

          <Progress
            aria-label="Battery charge level"
            value={batteryPercent}
            className={`h-2.5 border border-border/80 bg-background ${progressColor}`}
          />

          {batteryPercent <= 20 && (
            <Alert className="mt-1 border-amber-500/40 bg-amber-500/10 text-amber-200">
              <AlertDescription className="text-amber-200">
                Battery is at {batteryPercent}% — consider replacing the AA/AAA cell soon to avoid
                wireless dropouts.
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
      </SpotlightCard>

      <Collapsible open={thresholdsOpen} onOpenChange={setThresholdsOpen}>
        <div className="rounded-xl border border-border bg-card shadow-[0_1px_2px_0_rgba(0,0,0,0.35)]">
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="flex w-full items-center justify-between gap-3 rounded-xl px-6 py-4 text-left transition-colors hover:bg-white/[0.03] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                <span className="font-display text-sm font-semibold text-foreground">
                  Power Saving &amp; Thresholds
                </span>
                <Badge
                  variant="outline"
                  className="border-border/80 bg-background/70 font-mono text-xs text-muted-foreground tabular-nums"
                >
                  {idleMin} min sleep · {lowPct}% low
                </Badge>
              </div>
              <ChevronDown
                className={`size-4 shrink-0 text-muted-foreground transition-transform duration-200 ${
                  thresholdsOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
          </CollapsibleTrigger>

          <CollapsibleContent className="border-t border-border/70 p-5">
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <SpotlightCard intensity={0.07} borderGlow={0.22} className="min-w-0 py-5">
                <CardHeader className="px-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="font-display text-base font-semibold text-foreground">
                      Wireless Power Saving (Sleep)
                    </CardTitle>
                    <span className="rounded-md border border-primary/35 bg-primary/10 px-2.5 py-0.5 font-mono text-xs font-semibold text-[#dffbd9] tabular-nums">
                      {idleMin} min ({idleMin * 60}s)
                    </span>
                  </div>
                  <CardDescription>
                    Automatically put the optical sensor and 2.4 GHz radio into idle sleep when the
                    mouse is stationary. Move or click to wake immediately.
                  </CardDescription>
                </CardHeader>

                <CardContent className="flex flex-col gap-4 px-6">
                  <div className="flex flex-col gap-2">
                    <Slider
                      aria-label="Idle Sleep Minutes"
                      min={1}
                      max={15}
                      step={1}
                      value={[idleMin]}
                      onValueChange={([v]) => setIdleMin(v)}
                    />
                    <div className="flex justify-between font-mono text-xs text-muted-foreground tabular-nums">
                      <span>1 min (60s)</span>
                      <span>8 min</span>
                      <span>15 min (900s)</span>
                    </div>
                  </div>

                  <ClickSpark className="inline-block w-fit" disabled={busy}>
                    <Button
                      type="button"
                      className="w-fit font-display font-semibold"
                      disabled={busy}
                      onClick={() => onSaveIdleMinutes(idleMin)}
                    >
                      Apply Sleep Timer ({idleMin} min)
                    </Button>
                  </ClickSpark>
                </CardContent>
              </SpotlightCard>

              <SpotlightCard intensity={0.07} borderGlow={0.22} className="min-w-0 py-5">
                <CardHeader className="px-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="font-display text-base font-semibold text-foreground">
                      Low Power Mode Threshold
                    </CardTitle>
                    <span className="rounded-md border border-primary/35 bg-primary/10 px-2.5 py-0.5 font-mono text-xs font-semibold text-[#dffbd9] tabular-nums">
                      {lowPct}% (0x{lowBatteryRaw.toString(16).padStart(2, '0').toUpperCase()})
                    </span>
                  </div>
                  <CardDescription>
                    Enter battery-conservation warning below this charge percentage. Firmware maps{' '}
                    <code className="rounded bg-background/70 px-1.5 py-0.5 font-mono text-xs text-foreground">
                      0x0C..0x3F
                    </code>{' '}
                    (~5% to 25%).
                  </CardDescription>
                </CardHeader>

                <CardContent className="flex flex-col gap-4 px-6">
                  <div className="flex flex-col gap-2">
                    <Slider
                      aria-label="Low Battery Threshold Percent"
                      min={5}
                      max={25}
                      step={1}
                      value={[lowPct]}
                      onValueChange={([v]) => setLowPct(v)}
                    />
                    <div className="flex justify-between font-mono text-xs text-muted-foreground tabular-nums">
                      <span>5%</span>
                      <span>15%</span>
                      <span>25%</span>
                    </div>
                  </div>

                  <ClickSpark className="inline-block w-fit" disabled={busy}>
                    <Button
                      type="button"
                      className="w-fit font-display font-semibold"
                      disabled={busy}
                      onClick={() => onSaveLowBatteryPercent(lowPct)}
                    >
                      Save Threshold ({lowPct}%)
                    </Button>
                  </ClickSpark>
                </CardContent>
              </SpotlightCard>
            </div>
          </CollapsibleContent>
        </div>
      </Collapsible>
    </div>
  );
};
