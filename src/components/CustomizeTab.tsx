import { AlertTriangle, ChevronDown, Keyboard, RotateCcw } from 'lucide-react';
import type React from 'react';
import { useEffect, useState } from 'react';
import { ClickSpark, SpotlightCard } from '@/components/react-bits';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Toggle } from '@/components/ui/toggle';
import {
  type ButtonBinding,
  type DpiSubAction,
  findKeyByDomCode,
  formatBindingLabel,
  type LayerMode,
  MEDIA_LABELS,
  type MediaActionId,
  type ModifierFlags,
  RAZER_KEY_CATALOG,
  RazerButtonId,
  type RazerButtonIdValue,
  V2X_BUTTONS,
} from '@/protocol/buttonCodecs';
import { V2X_MAX_DPI, V2X_MIN_DPI } from '@/protocol/v2xDeviceClient';
import { MouseSchematic } from './MouseSchematic';

interface CustomizeTabProps {
  bindings: {
    standard: Record<number, ButtonBinding>;
    hypershift: Record<number, ButtonBinding>;
  };
  busy: boolean;
  onAssignButton: (
    buttonId: RazerButtonIdValue,
    layer: LayerMode,
    binding: ButtonBinding,
  ) => Promise<void>;
  onResetLayer: (layer: LayerMode) => Promise<void>;
}

type EditorTab =
  | 'default'
  | 'mouse'
  | 'keyboard'
  | 'sensitivity'
  | 'multimedia'
  | 'hypershift'
  | 'disabled';

function tabFromBinding(b: ButtonBinding): EditorTab {
  switch (b.kind) {
    case 'disabled':
      return 'disabled';
    case 'mouse':
    case 'double_click':
      return 'mouse';
    case 'keyboard':
      return 'keyboard';
    case 'dpi':
      return 'sensitivity';
    case 'media':
      return 'multimedia';
    case 'hypershift':
      return 'hypershift';
    case 'raw':
      return 'default';
  }
}

export const CustomizeTab: React.FC<CustomizeTabProps> = ({
  bindings,
  busy,
  onAssignButton,
  onResetLayer,
}) => {
  const [layer, setLayer] = useState<LayerMode>('standard');
  const [selectedId, setSelectedId] = useState<RazerButtonIdValue>(RazerButtonId.MouseButton5);
  const currentLayerBindings = bindings[layer];
  const selectedMeta = V2X_BUTTONS.find((b) => b.id === selectedId) ?? V2X_BUTTONS[0];
  const currentBinding = currentLayerBindings[selectedId] ?? selectedMeta.defaultBinding;

  const [editorTab, setEditorTab] = useState<EditorTab>(() => tabFromBinding(currentBinding));
  const [listeningKey, setListeningKey] = useState(false);
  const [advancedKeyOpen, setAdvancedKeyOpen] = useState<boolean>(() => {
    if (currentBinding.kind !== 'keyboard') return false;
    const { ctrl, shift, alt, win } = currentBinding.modifiers;
    return ctrl || shift || alt || win;
  });

  const [mouseChoice, setMouseChoice] = useState<string>(String(RazerButtonId.LeftClick));
  const [keyId, setKeyId] = useState<number>(RAZER_KEY_CATALOG[28].razerKeyId);
  const [mods, setMods] = useState<ModifierFlags>({
    ctrl: false,
    shift: false,
    alt: false,
    win: false,
  });
  const [dpiAction, setDpiAction] = useState<DpiSubAction>('CYCLE_UP');
  const [clutchDpi, setClutchDpi] = useState<number>(400);
  const [mediaChoice, setMediaChoice] = useState<MediaActionId>('MediaPlayOrPause');

  useEffect(() => {
    const meta = V2X_BUTTONS.find((b) => b.id === selectedId) ?? V2X_BUTTONS[0];
    const nextBinding = bindings[layer][selectedId] ?? meta.defaultBinding;
    setListeningKey(false);
    setEditorTab(tabFromBinding(nextBinding));
    if (nextBinding.kind === 'double_click') {
      setMouseChoice('DOUBLE_CLICK');
      setAdvancedKeyOpen(false);
    } else if (nextBinding.kind === 'mouse') {
      setMouseChoice(String(nextBinding.mouseButtonId));
      setAdvancedKeyOpen(false);
    } else if (nextBinding.kind === 'keyboard') {
      setKeyId(nextBinding.razerKeyId);
      setMods(nextBinding.modifiers);
      const { ctrl, shift, alt, win } = nextBinding.modifiers;
      setAdvancedKeyOpen(ctrl || shift || alt || win);
    } else if (nextBinding.kind === 'dpi') {
      setDpiAction(nextBinding.action);
      if (nextBinding.clutchX) setClutchDpi(nextBinding.clutchX);
      setAdvancedKeyOpen(false);
    } else if (nextBinding.kind === 'media') {
      setMediaChoice(nextBinding.media);
      setAdvancedKeyOpen(false);
    } else {
      setAdvancedKeyOpen(false);
    }
  }, [bindings, layer, selectedId]);

  useEffect(() => {
    if (!listeningKey) return;
    const handler = (ev: KeyboardEvent) => {
      ev.preventDefault();
      ev.stopPropagation();
      const match = findKeyByDomCode(ev.code);
      if (match) {
        setKeyId(match.razerKeyId);
        setMods({
          ctrl: ev.ctrlKey,
          shift: ev.shiftKey,
          alt: ev.altKey,
          win: ev.metaKey,
        });
        setListeningKey(false);
      }
    };
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, [listeningKey]);

  const otherHasLeftClick = V2X_BUTTONS.some(
    (b) =>
      b.id !== selectedId &&
      currentLayerBindings[b.id]?.kind === 'mouse' &&
      (currentLayerBindings[b.id] as { kind: 'mouse'; mouseButtonId: number }).mouseButtonId ===
        RazerButtonId.LeftClick,
  );
  const isLockedPrimaryLeftClick =
    layer === 'standard' &&
    selectedId === RazerButtonId.LeftClick &&
    currentBinding.kind === 'mouse' &&
    currentBinding.mouseButtonId === RazerButtonId.LeftClick &&
    !otherHasLeftClick;

  function buildDraftBinding(): ButtonBinding {
    switch (editorTab) {
      case 'default':
        return selectedMeta.defaultBinding;
      case 'disabled':
        return { kind: 'disabled' };
      case 'hypershift':
        return { kind: 'hypershift' };
      case 'mouse':
        if (mouseChoice === 'DOUBLE_CLICK') return { kind: 'double_click' };
        return {
          kind: 'mouse',
          mouseButtonId: Number(mouseChoice) as RazerButtonIdValue,
        };
      case 'keyboard':
        return { kind: 'keyboard', razerKeyId: keyId, modifiers: mods };
      case 'sensitivity':
        return dpiAction === 'CLUTCH'
          ? { kind: 'dpi', action: 'CLUTCH', clutchX: clutchDpi, clutchY: clutchDpi }
          : { kind: 'dpi', action: dpiAction };
      case 'multimedia':
        return { kind: 'media', media: mediaChoice };
    }
  }

  const draft = buildDraftBinding();
  const isHypershift = layer === 'hypershift';
  const spotlightColor = isHypershift ? '#F59E0B' : '#44d62c';
  const sparkColor = isHypershift ? ['#F59E0B', '#FCD34D'] : ['#44d62c', '#9ef58e'];

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_380px] xl:items-start">
      <SpotlightCard
        spotlightColor={spotlightColor}
        borderColor={isHypershift ? 'rgba(245, 158, 11, 0.22)' : undefined}
        intensity={0.07}
        borderGlow={0.22}
        className="bg-card/90 py-5"
      >
        <CardHeader className="flex flex-col gap-2 px-6 pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <CardTitle className="font-display text-base font-semibold text-foreground">
                Button Assignments<span className="sr-only"> ({layer} layer)</span>
              </CardTitle>
              <Badge
                variant="outline"
                className={
                  isHypershift
                    ? 'border-amber-500/45 bg-amber-500/10 text-xs font-medium text-amber-200'
                    : 'border-primary/40 bg-primary/10 text-xs font-medium text-[#dffbd9]'
                }
              >
                {isHypershift ? 'Hypershift' : 'Standard'}
              </Badge>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                role="switch"
                aria-checked={isHypershift}
                aria-label="Hypershift layer"
                onClick={() =>
                  setLayer((prev) => (prev === 'standard' ? 'hypershift' : 'standard'))
                }
                className="group inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-background p-1 transition-colors outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <span
                  className={
                    !isHypershift
                      ? 'inline-flex h-6 items-center rounded-full bg-primary px-3.5 text-xs font-semibold text-[#071205] transition-colors group-hover:bg-primary/90'
                      : 'inline-flex h-6 items-center rounded-full px-3.5 text-xs font-medium text-muted-foreground transition-colors group-hover:text-foreground'
                  }
                >
                  Standard
                </span>
                <span
                  className={
                    isHypershift
                      ? 'inline-flex h-6 items-center rounded-full bg-amber-500 px-3.5 text-xs font-semibold text-[#071205] transition-colors group-hover:bg-amber-400'
                      : 'inline-flex h-6 items-center rounded-full px-3.5 text-xs font-medium text-muted-foreground transition-colors group-hover:text-foreground'
                  }
                >
                  Hypershift
                </span>
              </button>

              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => onResetLayer(layer)}
                title="Restore default Razer mappings on this layer"
                className="text-xs font-medium"
              >
                <RotateCcw className="size-3.5" /> Reset Layer
              </Button>
            </div>
          </div>

          <CardDescription className="text-xs text-muted-foreground">
            Select any mouse hotspot or callout to remap all 9 DeathAdder V2 X inputs.
          </CardDescription>
        </CardHeader>

        <CardContent className="flex justify-center px-4 pt-1">
          <MouseSchematic
            layer={layer}
            bindings={currentLayerBindings}
            selectedButtonId={selectedId}
            onSelectButton={setSelectedId}
          />
        </CardContent>
      </SpotlightCard>

      {/* Right Mapping Editor Panel */}
      <SpotlightCard
        spotlightColor={spotlightColor}
        borderColor={isHypershift ? 'rgba(245, 158, 11, 0.22)' : undefined}
        intensity={0.07}
        borderGlow={0.22}
        className="py-5"
        aria-label="Button Binding Editor"
      >
        <CardHeader className="px-6 pb-2">
          <div className="flex items-start justify-between gap-2.5">
            <CardTitle className="font-display text-lg font-semibold text-foreground">
              {selectedMeta.name}
            </CardTitle>
            <Badge
              variant="outline"
              className={
                isHypershift
                  ? 'border-amber-500/45 bg-amber-500/10 text-xs font-medium text-amber-200'
                  : 'border-primary/40 bg-primary/10 text-xs font-medium text-[#dffbd9]'
              }
            >
              {isHypershift ? 'HYPERSHIFT' : 'STANDARD'}
            </Badge>
          </div>
          <CardDescription className="text-sm text-muted-foreground">
            Current:{' '}
            <strong className="font-semibold text-foreground">
              {formatBindingLabel(currentBinding)}
            </strong>
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col gap-4 px-6">
          {isLockedPrimaryLeftClick && (
            <Alert className="border-primary/35 bg-primary/10 py-2.5 text-foreground">
              <AlertTriangle className="size-4 text-primary" />
              <AlertDescription className="text-xs leading-relaxed text-[#dffbd9]">
                Primary Left Click is protected until another button is assigned to Left Click.
              </AlertDescription>
            </Alert>
          )}

          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium text-muted-foreground">Function Category</span>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['default', 'Default'],
                  ['mouse', 'Mouse Function'],
                  ['keyboard', 'Keyboard Function'],
                  ['sensitivity', 'Sensitivity'],
                  ['multimedia', 'Multimedia'],
                  ...(layer === 'standard' && selectedMeta.supportsHypershiftTrigger
                    ? ([['hypershift', 'Razer Hypershift']] as const)
                    : []),
                  ['disabled', 'Disable'],
                ] as const
              ).map(([id, label]) => {
                const active = editorTab === id;
                return (
                  <Button
                    key={id}
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isLockedPrimaryLeftClick && id !== 'default'}
                    className={
                      active
                        ? isHypershift
                          ? 'h-9 justify-between border-amber-500/70 bg-amber-500/14 px-3 text-xs font-medium text-amber-100 hover:bg-amber-500/20 dark:border-amber-500/70 dark:bg-amber-500/14 dark:hover:bg-amber-500/20'
                          : 'h-9 justify-between border-primary/70 bg-primary/14 px-3 text-xs font-medium text-[#dffbd9] hover:bg-primary/20 dark:border-primary/70 dark:bg-primary/14 dark:hover:bg-primary/20'
                        : 'h-9 justify-between border-border/80 bg-[#141414] px-3 text-xs font-medium text-muted-foreground hover:border-[#3c3c3c] hover:bg-[#1e1e1e] hover:text-foreground dark:border-border/80 dark:bg-[#141414] dark:hover:bg-[#1e1e1e]'
                    }
                    onClick={() => setEditorTab(id)}
                  >
                    <span className="truncate">{label}</span>
                    {active && (
                      <span
                        aria-hidden="true"
                        className={
                          isHypershift
                            ? 'size-1.5 shrink-0 rounded-full bg-amber-400'
                            : 'size-1.5 shrink-0 rounded-full bg-primary'
                        }
                      />
                    )}
                  </Button>
                );
              })}
            </div>
          </div>

          <Separator className="bg-border/70" />

          {editorTab === 'default' && (
            <div className="flex flex-col gap-2">
              <Label className="text-xs font-medium text-muted-foreground">Factory Action</Label>
              <div className="flex h-9 items-center rounded-md border border-border/90 bg-background px-3 text-sm font-medium text-foreground">
                {formatBindingLabel(selectedMeta.defaultBinding)}
              </div>
            </div>
          )}

          {editorTab === 'mouse' && (
            <div className="flex flex-col gap-2">
              <Label
                htmlFor="mouse-fn-select"
                className="text-xs font-medium text-muted-foreground"
              >
                Mouse Action
              </Label>
              <Select value={mouseChoice} onValueChange={setMouseChoice}>
                <SelectTrigger id="mouse-fn-select" className="h-9 w-full bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={String(RazerButtonId.LeftClick)}>Left Click</SelectItem>
                  <SelectItem value={String(RazerButtonId.RightClick)}>Right Click</SelectItem>
                  <SelectItem value={String(RazerButtonId.ScrollClick)}>
                    Scroll Click (Middle)
                  </SelectItem>
                  <SelectItem value={String(RazerButtonId.MouseButton4)}>
                    Mouse Button 4 (Back)
                  </SelectItem>
                  <SelectItem value={String(RazerButtonId.MouseButton5)}>
                    Mouse Button 5 (Forward)
                  </SelectItem>
                  <SelectItem value={String(RazerButtonId.ScrollUp)}>Scroll Up</SelectItem>
                  <SelectItem value={String(RazerButtonId.ScrollDown)}>Scroll Down</SelectItem>
                  <SelectItem value="DOUBLE_CLICK">Double Click</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          {editorTab === 'keyboard' && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-2">
                <Label
                  htmlFor="key-catalog-select"
                  className="text-xs font-medium text-muted-foreground"
                >
                  Keyboard Key
                </Label>
                <Select value={String(keyId)} onValueChange={(val) => setKeyId(Number(val))}>
                  <SelectTrigger id="key-catalog-select" className="h-9 w-full bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-h-64">
                    {RAZER_KEY_CATALOG.map((k) => (
                      <SelectItem key={k.razerKeyId} value={String(k.razerKeyId)}>
                        {k.label} ({k.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  aria-expanded={advancedKeyOpen}
                  aria-controls="advanced-key-capture-panel"
                  onClick={() => {
                    setAdvancedKeyOpen((prev) => {
                      if (prev) setListeningKey(false);
                      return !prev;
                    });
                  }}
                  className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-[#343434] bg-[#141414] px-3 py-2 text-left text-xs font-medium text-muted-foreground transition-colors outline-none hover:border-[#62666e] hover:bg-[#1a1a1a] hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  <span>Advanced Key Capture</span>
                  <ChevronDown
                    aria-hidden="true"
                    className={`size-4 shrink-0 transition-transform duration-200 ${
                      advancedKeyOpen ? 'rotate-180 text-foreground' : ''
                    }`}
                  />
                </button>

                {advancedKeyOpen && (
                  <div
                    id="advanced-key-capture-panel"
                    className="flex flex-col gap-3 rounded-lg border border-[#2e2e2e] bg-[#141414] p-3"
                  >
                    <div className="flex flex-col gap-1.5">
                      <Label className="text-xs font-medium text-muted-foreground">
                        Capture Keypress
                      </Label>
                      <Button
                        type="button"
                        variant="outline"
                        aria-pressed={listeningKey}
                        className={
                          listeningKey
                            ? isHypershift
                              ? 'h-auto w-full border-2 border-amber-500 bg-amber-500/15 py-2 text-amber-200 hover:bg-amber-500/20 dark:border-amber-500 dark:bg-amber-500/15 dark:hover:bg-amber-500/20'
                              : 'h-auto w-full border-2 border-primary bg-primary/15 py-2 text-[#dffbd9] hover:bg-primary/20 dark:border-primary dark:bg-primary/15 dark:hover:bg-primary/20'
                            : 'h-auto w-full border-dashed border-input/85 bg-background py-2 text-foreground hover:bg-accent/70 dark:border-input/85 dark:bg-background dark:hover:bg-accent/70'
                        }
                        onClick={() => setListeningKey((v) => !v)}
                      >
                        <Keyboard className="size-4 shrink-0" />
                        <span className="truncate text-xs font-medium">
                          {listeningKey
                            ? 'Press any keyboard key now...'
                            : `Selected: ${RAZER_KEY_CATALOG.find((k) => k.razerKeyId === keyId)?.label ?? keyId} (click to capture)`}
                        </span>
                      </Button>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <Label className="text-xs font-medium text-muted-foreground">Modifiers</Label>
                      <div className="grid grid-cols-4 gap-2">
                        {(
                          [
                            ['ctrl', 'Ctrl'],
                            ['shift', 'Shift'],
                            ['alt', 'Alt'],
                            ['win', 'Win'],
                          ] as const
                        ).map(([prop, title]) => (
                          <Toggle
                            key={prop}
                            size="sm"
                            variant="outline"
                            pressed={mods[prop]}
                            onPressedChange={(next) =>
                              setMods((prev) => ({ ...prev, [prop]: next }))
                            }
                            className={
                              isHypershift
                                ? 'text-xs font-medium data-[state=on]:border-amber-500 data-[state=on]:bg-amber-500/15 data-[state=on]:text-amber-200'
                                : 'text-xs font-medium data-[state=on]:border-primary data-[state=on]:bg-primary/15 data-[state=on]:text-[#dffbd9]'
                            }
                          >
                            {title}
                          </Toggle>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {editorTab === 'sensitivity' && (
            <div className="flex flex-col gap-3.5">
              <div className="flex flex-col gap-2">
                <Label
                  htmlFor="dpi-subfn-select"
                  className="text-xs font-medium text-muted-foreground"
                >
                  Sensitivity Action
                </Label>
                <Select value={dpiAction} onValueChange={(v) => setDpiAction(v as DpiSubAction)}>
                  <SelectTrigger id="dpi-subfn-select" className="h-9 w-full bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DPI_UP">Sensitivity Stage Up</SelectItem>
                    <SelectItem value="DPI_DOWN">Sensitivity Stage Down</SelectItem>
                    <SelectItem value="CYCLE_UP">Cycle Up Sensitivity Stages</SelectItem>
                    <SelectItem value="CYCLE_DOWN">Cycle Down Sensitivity Stages</SelectItem>
                    <SelectItem value="CLUTCH">Sensitivity Clutch (Hold DPI)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {dpiAction === 'CLUTCH' && (
                <div className="flex flex-col gap-2">
                  <Label
                    htmlFor="clutch-dpi-input"
                    className="text-xs font-medium text-muted-foreground"
                  >
                    Clutch Hold DPI ({V2X_MIN_DPI}–{V2X_MAX_DPI})
                  </Label>
                  <Input
                    id="clutch-dpi-input"
                    type="number"
                    min={V2X_MIN_DPI}
                    max={V2X_MAX_DPI}
                    step={50}
                    className="h-9 bg-background font-mono tabular-nums"
                    value={clutchDpi}
                    onChange={(e) => setClutchDpi(Number(e.target.value) || 400)}
                  />
                </div>
              )}
            </div>
          )}

          {editorTab === 'multimedia' && (
            <div className="flex flex-col gap-2">
              <Label
                htmlFor="media-fn-select"
                className="text-xs font-medium text-muted-foreground"
              >
                Media Command
              </Label>
              <Select value={mediaChoice} onValueChange={(v) => setMediaChoice(v as MediaActionId)}>
                <SelectTrigger id="media-fn-select" className="h-9 w-full bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.entries(MEDIA_LABELS) as [MediaActionId, string][]).map(([id, text]) => (
                    <SelectItem key={id} value={id}>
                      {text}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {editorTab === 'hypershift' && (
            <p className="text-xs leading-relaxed text-muted-foreground">
              Holding this button activates the secondary{' '}
              <strong className="font-medium text-foreground">Hypershift</strong> mapping layer
              across all mouse buttons while held.
            </p>
          )}

          {editorTab === 'disabled' && (
            <p className="text-xs leading-relaxed text-muted-foreground">
              Input from this button is suppressed on the{' '}
              <strong className="font-medium text-foreground">
                {isHypershift ? 'Hypershift' : 'Standard'}
              </strong>{' '}
              layer until reassigned.
            </p>
          )}

          <div className="pt-1">
            <ClickSpark
              className="w-full"
              sparkColor={sparkColor}
              sparkCount={7}
              sparkRadius={20}
              sparkSize={10}
              duration={360}
              disabled={busy || isLockedPrimaryLeftClick}
            >
              <Button
                type="button"
                className={
                  isHypershift
                    ? 'h-auto min-h-9 w-full bg-amber-500 py-2 font-display text-sm font-semibold whitespace-normal text-[#071205] hover:bg-amber-400'
                    : 'h-auto min-h-9 w-full py-2 font-display text-sm font-semibold whitespace-normal text-[#071205]'
                }
                disabled={busy || isLockedPrimaryLeftClick}
                onClick={() => onAssignButton(selectedId, layer, draft)}
              >
                Apply to Mouse ({formatBindingLabel(draft)})
              </Button>
            </ClickSpark>
          </div>
        </CardContent>
      </SpotlightCard>
    </div>
  );
};
