import { ChevronDown, Plus, Trash2 } from 'lucide-react';
import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { ClickSpark, CountUp, GlareHover, SpotlightCard } from '@/components/react-bits';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { clamp } from '@/protocol/razerReport';
import {
  type DpiStage,
  type PollingRateHz,
  V2X_DPI_STEP,
  V2X_MAX_DPI,
  V2X_MAX_STAGES,
  V2X_MIN_DPI,
} from '@/protocol/v2xDeviceClient';

interface PerformanceTabProps {
  stages: DpiStage[];
  activeStageIndex: number;
  pollingRate: PollingRateHz;
  busy: boolean;
  onApplyDpiStages: (activeIndex: number, nextStages: DpiStage[]) => Promise<void>;
  onChangePollingRate: (hz: PollingRateHz) => Promise<void>;
}

const DPI_PRESETS = [400, 800, 1600, 3200, 6400, 14000];

export const PerformanceTab: React.FC<PerformanceTabProps> = ({
  stages,
  activeStageIndex,
  pollingRate,
  busy,
  onApplyDpiStages,
  onChangePollingRate,
}) => {
  const [draftStages, setDraftStages] = useState<DpiStage[]>(stages);
  const [draftActive, setDraftActive] = useState<number>(activeStageIndex);
  const [splitXY, setSplitXY] = useState<boolean>(() => stages.some((st) => st.x !== st.y));
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(() =>
    stages.some((st) => st.x !== st.y),
  );
  const [isSliderDragging, setIsSliderDragging] = useState<boolean>(false);
  const sliderPointerDownRef = useRef<boolean>(false);

  useEffect(() => {
    setDraftStages(stages);
    setDraftActive(activeStageIndex);
    if (stages.some((st) => st.x !== st.y)) {
      setSplitXY(true);
      setAdvancedOpen(true);
    }
  }, [stages, activeStageIndex]);

  useEffect(() => {
    const endDrag = () => {
      sliderPointerDownRef.current = false;
      setIsSliderDragging(false);
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    return () => {
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
    };
  }, []);

  const safeIndex = clamp(draftActive - 1, 0, Math.max(0, draftStages.length - 1));
  const currentStage = draftStages[safeIndex] ?? { x: 1600, y: 1600 };
  const dpiCountDuration = isSliderDragging ? 0 : 0.3;

  function updateStageValue(axis: 'x' | 'y' | 'both', rawVal: number) {
    const val = clamp(Math.round(rawVal / V2X_DPI_STEP) * V2X_DPI_STEP, V2X_MIN_DPI, V2X_MAX_DPI);
    setDraftStages((prev) =>
      prev.map((st, idx) => {
        if (idx !== safeIndex) return st;
        if (axis === 'both') return { x: val, y: val };
        if (axis === 'x') return { x: val, y: splitXY ? st.y : val };
        return { x: st.x, y: val };
      }),
    );
  }

  function addStage() {
    if (draftStages.length >= V2X_MAX_STAGES) return;
    const last = draftStages[draftStages.length - 1];
    const nextVal = clamp((last?.x ?? 1600) + 800, V2X_MIN_DPI, V2X_MAX_DPI);
    const next = [...draftStages, { x: nextVal, y: nextVal }];
    setDraftStages(next);
    setDraftActive(next.length);
  }

  function removeCurrentStage() {
    if (draftStages.length <= 1) return;
    const next = draftStages.filter((_, i) => i !== safeIndex);
    const nextActive = clamp(draftActive, 1, next.length);
    setDraftStages(next);
    setDraftActive(nextActive);
  }

  const hasUnsavedDpi =
    draftActive !== activeStageIndex || JSON.stringify(draftStages) !== JSON.stringify(stages);

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
      <SpotlightCard spotlightColor="#44d62c" intensity={0.07} borderGlow={0.22} className="py-5">
        <CardHeader className="px-6">
          <div className="flex flex-wrap items-center gap-2.5">
            <CardTitle className="font-display text-base font-bold tracking-normal text-foreground">
              Sensitivity Stages
            </CardTitle>
            <Badge
              variant="outline"
              className="border-primary/45 bg-primary/10 font-mono text-xs font-semibold text-primary tabular-nums"
            >
              Stage {draftActive} · <CountUp to={currentStage.x} duration={dpiCountDuration} />
              {currentStage.x !== currentStage.y && (
                <>
                  /
                  <CountUp to={currentStage.y} duration={dpiCountDuration} />
                </>
              )}{' '}
              DPI
            </Badge>
          </div>
          <CardDescription className="text-xs text-muted-foreground">
            Configure up to 5 onboard DPI stages (5G optical sensor: 100 – 14,000 DPI).
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col gap-4 px-6">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 sm:gap-1.5 xl:gap-2">
            {draftStages.map((st, idx) => {
              const stageNum = idx + 1;
              const active = stageNum === draftActive;
              return (
                <div key={stageNum} className="min-w-0">
                  <GlareHover
                    variant="sheen"
                    glareColor="#44d62c"
                    glareOpacity={0.09}
                    className="w-full rounded-lg"
                  >
                    <Button
                      type="button"
                      variant="outline"
                      aria-pressed={active}
                      onClick={() => setDraftActive(stageNum)}
                      className={
                        active
                          ? 'h-auto w-full min-w-0 flex-col items-start gap-0.5 whitespace-normal rounded-lg border-primary/80 bg-primary/14 px-2 py-2 text-left text-foreground hover:bg-primary/18 dark:border-primary/80 dark:bg-primary/14 dark:hover:bg-primary/18 focus-visible:ring-inset xl:px-3'
                          : 'h-auto w-full min-w-0 flex-col items-start gap-0.5 whitespace-normal rounded-lg border-[#62666e] bg-[#121212] px-2 py-2 text-left text-muted-foreground hover:border-[#8a9099] hover:bg-[#1c1c1c] hover:text-foreground dark:border-[#62666e] dark:bg-[#121212] dark:hover:border-[#8a9099] dark:hover:bg-[#1c1c1c] focus-visible:ring-inset xl:px-3'
                      }
                    >
                      <span
                        className={`text-xs leading-tight font-medium ${
                          active ? 'text-primary' : 'text-muted-foreground'
                        }`}
                      >
                        Stage {stageNum}
                      </span>
                      <span className="flex max-w-full flex-wrap items-baseline gap-x-0.5 font-display text-base leading-tight font-bold tabular-nums">
                        <CountUp to={st.x} duration={dpiCountDuration} />
                        {st.x !== st.y && (
                          <span className="text-xs font-semibold text-muted-foreground">
                            /<CountUp to={st.y} duration={dpiCountDuration} />
                          </span>
                        )}
                      </span>
                    </Button>
                  </GlareHover>
                </div>
              );
            })}
          </div>

          <Separator className="bg-border/70" />

          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="dpi-x-input" className="text-sm font-medium text-foreground">
                {splitXY ? 'X Axis (Horizontal) DPI' : 'Sensitivity (DPI)'}
              </Label>
              <Input
                id="dpi-x-input"
                type="number"
                className="h-8 w-24 border-[#62666e] bg-background text-right font-mono text-sm tabular-nums dark:border-[#62666e] dark:bg-background"
                min={V2X_MIN_DPI}
                max={V2X_MAX_DPI}
                step={V2X_DPI_STEP}
                value={currentStage.x}
                onChange={(e) =>
                  updateStageValue(splitXY ? 'x' : 'both', Number(e.target.value) || V2X_MIN_DPI)
                }
              />
            </div>

            <Slider
              aria-label={splitXY ? 'X Axis DPI' : 'Sensitivity DPI'}
              min={V2X_MIN_DPI}
              max={V2X_MAX_DPI}
              step={V2X_DPI_STEP}
              value={[currentStage.x]}
              onPointerDown={() => {
                sliderPointerDownRef.current = true;
              }}
              onValueChange={([v]) => {
                if (sliderPointerDownRef.current) {
                  setIsSliderDragging(true);
                }
                updateStageValue(splitXY ? 'x' : 'both', v);
              }}
              onValueCommit={() => {
                sliderPointerDownRef.current = false;
                setIsSliderDragging(false);
              }}
            />
            <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
              <span>100 DPI</span>
              <span>7,000 DPI</span>
              <span>14,000 DPI</span>
            </div>
          </div>

          {splitXY && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="dpi-y-input" className="text-sm font-medium text-foreground">
                  Y Axis (Vertical) DPI
                </Label>
                <Input
                  id="dpi-y-input"
                  type="number"
                  className="h-8 w-24 border-[#62666e] bg-background text-right font-mono text-sm tabular-nums dark:border-[#62666e] dark:bg-background"
                  min={V2X_MIN_DPI}
                  max={V2X_MAX_DPI}
                  step={V2X_DPI_STEP}
                  value={currentStage.y}
                  onChange={(e) => updateStageValue('y', Number(e.target.value) || V2X_MIN_DPI)}
                />
              </div>

              <Slider
                aria-label="Y Axis DPI"
                min={V2X_MIN_DPI}
                max={V2X_MAX_DPI}
                step={V2X_DPI_STEP}
                value={[currentStage.y]}
                onPointerDown={() => {
                  sliderPointerDownRef.current = true;
                }}
                onValueChange={([v]) => {
                  if (sliderPointerDownRef.current) {
                    setIsSliderDragging(true);
                  }
                  updateStageValue('y', v);
                }}
                onValueCommit={() => {
                  sliderPointerDownRef.current = false;
                  setIsSliderDragging(false);
                }}
              />
            </div>
          )}

          <div className="flex flex-col gap-3">
            <button
              type="button"
              aria-expanded={advancedOpen}
              aria-controls="advanced-sensitivity-panel"
              onClick={() => setAdvancedOpen((prev) => !prev)}
              className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-[#343434] bg-[#141414] px-3.5 py-2.5 text-left text-xs font-medium text-muted-foreground transition-colors outline-none hover:border-[#62666e] hover:bg-[#1a1a1a] hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <span>Advanced Sensitivity &amp; Stages</span>
              <ChevronDown
                aria-hidden="true"
                className={`size-4 shrink-0 transition-transform duration-200 ${
                  advancedOpen ? 'rotate-180 text-foreground' : ''
                }`}
              />
            </button>

            {advancedOpen && (
              <div
                id="advanced-sensitivity-panel"
                className="flex flex-col gap-4 rounded-lg border border-[#2e2e2e] bg-[#141414] p-3.5"
              >
                <div className="flex items-center justify-between gap-3">
                  <Label htmlFor="xy-split-switch" className="text-xs font-medium text-foreground">
                    Enable Independent X-Y Sensitivity
                  </Label>
                  <Switch
                    id="xy-split-switch"
                    checked={splitXY}
                    onCheckedChange={(nextSplit) => {
                      setSplitXY(nextSplit);
                      if (!nextSplit) {
                        setDraftStages((prev) =>
                          prev.map((st, idx) => (idx === safeIndex ? { x: st.x, y: st.x } : st)),
                        );
                      }
                    }}
                  />
                </div>

                <Separator className="bg-border/60" />

                <div className="flex flex-col gap-2">
                  <span className="text-xs font-medium text-muted-foreground">
                    Quick DPI Presets
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {DPI_PRESETS.map((val) => {
                      const matched = currentStage.x === val && currentStage.y === val;
                      return (
                        <Button
                          key={val}
                          type="button"
                          size="xs"
                          variant="outline"
                          className={
                            matched
                              ? 'h-7 border-primary/70 bg-primary/12 px-2.5 font-mono text-xs text-primary hover:bg-primary/18 dark:border-primary/70 dark:bg-primary/12 dark:hover:bg-primary/18'
                              : 'h-7 border-[#62666e] bg-[#121212] px-2.5 font-mono text-xs text-muted-foreground hover:border-[#8a9099] hover:bg-[#1c1c1c] hover:text-foreground dark:border-[#62666e] dark:bg-[#121212] dark:hover:border-[#8a9099] dark:hover:bg-[#1c1c1c]'
                          }
                          onClick={() => updateStageValue('both', val)}
                        >
                          {val}
                        </Button>
                      );
                    })}
                  </div>
                </div>

                <Separator className="bg-border/60" />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-muted-foreground">
                    Stage Management ({draftStages.length} / {V2X_MAX_STAGES})
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy || draftStages.length >= V2X_MAX_STAGES}
                      onClick={addStage}
                      className="text-xs font-medium"
                    >
                      <Plus className="size-3.5" /> Add Stage
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy || draftStages.length <= 1}
                      onClick={removeCurrentStage}
                      className="text-xs font-medium"
                    >
                      <Trash2 className="size-3.5" /> Remove
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <ClickSpark
            className="w-fit"
            sparkColor={['#44d62c', '#9ef58e']}
            sparkCount={7}
            sparkRadius={22}
            duration={360}
            disabled={busy}
          >
            <Button
              type="button"
              className="w-fit font-display text-sm font-bold tracking-normal"
              disabled={busy}
              onClick={() => onApplyDpiStages(draftActive, draftStages)}
            >
              {hasUnsavedDpi ? 'Save & Sync DPI to Mouse' : 'Re-sync Active DPI to Mouse'}
            </Button>
          </ClickSpark>
        </CardContent>
      </SpotlightCard>

      <SpotlightCard spotlightColor="#44d62c" intensity={0.07} borderGlow={0.22} className="py-5">
        <CardHeader className="px-6">
          <div className="flex flex-wrap items-center gap-2.5">
            <CardTitle className="font-display text-base font-bold tracking-normal text-foreground">
              Polling Rate
            </CardTitle>
            <Badge
              variant="outline"
              className="border-primary/45 bg-primary/10 font-mono text-xs font-semibold text-primary tabular-nums"
            >
              {pollingRate} Hz · {(1000 / pollingRate).toFixed(1)} ms
            </Badge>
          </div>
          <CardDescription className="text-xs text-muted-foreground">
            HyperSpeed 2.4 GHz wireless dongle report frequency. Higher rates reduce latency; lower
            rates extend battery life.
          </CardDescription>
        </CardHeader>

        <CardContent className="px-6">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {(
              [
                { hz: 125 as PollingRateHz, ms: '8.0 ms (Battery)' },
                { hz: 500 as PollingRateHz, ms: '2.0 ms (Balanced)' },
                { hz: 1000 as PollingRateHz, ms: '1.0 ms (Esports)' },
              ] as const
            ).map((opt) => {
              const active = pollingRate === opt.hz;
              return (
                <GlareHover
                  key={opt.hz}
                  variant="sheen"
                  glareColor="#44d62c"
                  glareOpacity={busy ? 0 : 0.09}
                  className="w-full rounded-lg"
                >
                  <Button
                    type="button"
                    variant="outline"
                    aria-pressed={active}
                    disabled={busy}
                    onClick={() => onChangePollingRate(opt.hz)}
                    className={
                      active
                        ? 'h-auto w-full flex-col items-start gap-1.5 whitespace-normal rounded-lg border-primary/85 bg-primary/14 px-3.5 py-3 text-left text-foreground hover:bg-primary/18 dark:border-primary/85 dark:bg-primary/14 dark:hover:bg-primary/18 focus-visible:ring-inset'
                        : 'h-auto w-full flex-col items-start gap-1.5 whitespace-normal rounded-lg border-[#62666e] bg-[#121212] px-3.5 py-3 text-left text-muted-foreground hover:border-[#8a9099] hover:bg-[#1c1c1c] hover:text-foreground dark:border-[#62666e] dark:bg-[#121212] dark:hover:border-[#8a9099] dark:hover:bg-[#1c1c1c] focus-visible:ring-inset'
                    }
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span
                        className={`text-xs font-medium ${
                          active ? 'text-primary' : 'text-muted-foreground'
                        }`}
                      >
                        {active ? 'Active' : 'Standby'}
                      </span>
                      <span
                        aria-hidden="true"
                        className={
                          active
                            ? 'flex size-3.5 shrink-0 items-center justify-center rounded-full border border-primary bg-primary/20'
                            : 'size-3.5 shrink-0 rounded-full border border-[#6b7280] bg-transparent'
                        }
                      >
                        {active && <span className="size-1.5 rounded-full bg-primary" />}
                      </span>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <span
                        className={`font-display text-xl leading-tight font-bold tabular-nums ${
                          active ? 'text-foreground' : 'text-muted-foreground'
                        }`}
                      >
                        {opt.hz} Hz
                      </span>
                      <span
                        className={`text-xs leading-snug ${
                          active ? 'text-[#dffbd9]' : 'text-muted-foreground'
                        }`}
                      >
                        {opt.ms}
                      </span>
                    </div>
                  </Button>
                </GlareHover>
              );
            })}
          </div>
        </CardContent>
      </SpotlightCard>
    </div>
  );
};
