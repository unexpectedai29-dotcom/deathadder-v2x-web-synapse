export const RazerButtonId = {
  LeftClick: 1,
  RightClick: 2,
  ScrollClick: 3,
  MouseButton4: 4,
  MouseButton5: 5,
  ScrollUp: 9,
  ScrollDown: 10,
  DpiUp: 11,
  DpiDown: 12,
} as const;

export type RazerButtonIdValue = (typeof RazerButtonId)[keyof typeof RazerButtonId];

export const RazerFunctionId = {
  Disable: 0,
  MouseButton: 1,
  KeyboardKey: 2,
  Dpi: 6,
  MediaKey: 10,
  DoubleClick: 11,
  Hypershift: 12,
} as const;

export const RazerLayerMode = {
  Normal: 0,
  Hypershift: 1,
} as const;

export type LayerMode = 'standard' | 'hypershift';

export const RazerDpiSubFn = {
  DpiUp: 1,
  DpiDown: 2,
  SensitivityClutch: 5,
  CycleUp: 6,
  CycleDown: 7,
} as const;

export type DpiSubAction = 'DPI_UP' | 'DPI_DOWN' | 'CYCLE_UP' | 'CYCLE_DOWN' | 'CLUTCH';

export type MediaActionId =
  | 'MuteVolume'
  | 'VolumeDown'
  | 'VolumeUp'
  | 'MediaPlayOrPause'
  | 'PreviousTrack'
  | 'NextTrack'
  | 'MediaStop';

export const MEDIA_USAGE_BY_ID: Record<MediaActionId, number> = {
  MuteVolume: 0x00e2,
  VolumeUp: 0x00e9,
  VolumeDown: 0x00ea,
  MediaPlayOrPause: 0x00cd,
  PreviousTrack: 0x00b6,
  NextTrack: 0x00b5,
  MediaStop: 0x00b7,
};

export const MEDIA_LABELS: Record<MediaActionId, string> = {
  MuteVolume: 'Mute Volume',
  VolumeUp: 'Volume Up',
  VolumeDown: 'Volume Down',
  MediaPlayOrPause: 'Play / Pause',
  PreviousTrack: 'Previous Track',
  NextTrack: 'Next Track',
  MediaStop: 'Stop Media',
};

export const RazerModifierBit = {
  LeftCtrl: 0x01,
  LeftShift: 0x02,
  LeftAlt: 0x04,
  LeftWin: 0x08,
  RightCtrl: 0x10,
  RightShift: 0x20,
  RightAlt: 0x40,
  RightWin: 0x80,
} as const;

export interface ModifierFlags {
  ctrl: boolean;
  shift: boolean;
  alt: boolean;
  win: boolean;
}

export interface KeyDefinition {
  readonly razerKeyId: number;
  readonly code: string;
  readonly label: string;
}

/**
 * Razer matrix key IDs extracted from Synapse Web firmware mapping table (not raw USB HID usages).
 */
export const RAZER_KEY_CATALOG: readonly KeyDefinition[] = [
  { razerKeyId: 110, code: 'Escape', label: 'Esc' },
  { razerKeyId: 112, code: 'F1', label: 'F1' },
  { razerKeyId: 113, code: 'F2', label: 'F2' },
  { razerKeyId: 114, code: 'F3', label: 'F3' },
  { razerKeyId: 115, code: 'F4', label: 'F4' },
  { razerKeyId: 116, code: 'F5', label: 'F5' },
  { razerKeyId: 117, code: 'F6', label: 'F6' },
  { razerKeyId: 118, code: 'F7', label: 'F7' },
  { razerKeyId: 119, code: 'F8', label: 'F8' },
  { razerKeyId: 120, code: 'F9', label: 'F9' },
  { razerKeyId: 121, code: 'F10', label: 'F10' },
  { razerKeyId: 122, code: 'F11', label: 'F11' },
  { razerKeyId: 123, code: 'F12', label: 'F12' },
  { razerKeyId: 1, code: 'Backquote', label: '`' },
  { razerKeyId: 2, code: 'Digit1', label: '1' },
  { razerKeyId: 3, code: 'Digit2', label: '2' },
  { razerKeyId: 4, code: 'Digit3', label: '3' },
  { razerKeyId: 5, code: 'Digit4', label: '4' },
  { razerKeyId: 6, code: 'Digit5', label: '5' },
  { razerKeyId: 7, code: 'Digit6', label: '6' },
  { razerKeyId: 8, code: 'Digit7', label: '7' },
  { razerKeyId: 9, code: 'Digit8', label: '8' },
  { razerKeyId: 10, code: 'Digit9', label: '9' },
  { razerKeyId: 11, code: 'Digit0', label: '0' },
  { razerKeyId: 12, code: 'Minus', label: '-' },
  { razerKeyId: 13, code: 'Equal', label: '=' },
  { razerKeyId: 15, code: 'Backspace', label: 'Backspace' },
  { razerKeyId: 16, code: 'Tab', label: 'Tab' },
  { razerKeyId: 17, code: 'KeyQ', label: 'Q' },
  { razerKeyId: 18, code: 'KeyW', label: 'W' },
  { razerKeyId: 19, code: 'KeyE', label: 'E' },
  { razerKeyId: 20, code: 'KeyR', label: 'R' },
  { razerKeyId: 21, code: 'KeyT', label: 'T' },
  { razerKeyId: 22, code: 'KeyY', label: 'Y' },
  { razerKeyId: 23, code: 'KeyU', label: 'U' },
  { razerKeyId: 24, code: 'KeyI', label: 'I' },
  { razerKeyId: 25, code: 'KeyO', label: 'O' },
  { razerKeyId: 26, code: 'KeyP', label: 'P' },
  { razerKeyId: 27, code: 'BracketLeft', label: '[' },
  { razerKeyId: 28, code: 'BracketRight', label: ']' },
  { razerKeyId: 29, code: 'Backslash', label: '\\' },
  { razerKeyId: 31, code: 'KeyA', label: 'A' },
  { razerKeyId: 32, code: 'KeyS', label: 'S' },
  { razerKeyId: 33, code: 'KeyD', label: 'D' },
  { razerKeyId: 34, code: 'KeyF', label: 'F' },
  { razerKeyId: 35, code: 'KeyG', label: 'G' },
  { razerKeyId: 36, code: 'KeyH', label: 'H' },
  { razerKeyId: 37, code: 'KeyJ', label: 'J' },
  { razerKeyId: 38, code: 'KeyK', label: 'K' },
  { razerKeyId: 39, code: 'KeyL', label: 'L' },
  { razerKeyId: 40, code: 'Semicolon', label: ';' },
  { razerKeyId: 41, code: 'Quote', label: "'" },
  { razerKeyId: 43, code: 'Enter', label: 'Enter' },
  { razerKeyId: 46, code: 'KeyZ', label: 'Z' },
  { razerKeyId: 47, code: 'KeyX', label: 'X' },
  { razerKeyId: 48, code: 'KeyC', label: 'C' },
  { razerKeyId: 49, code: 'KeyV', label: 'V' },
  { razerKeyId: 50, code: 'KeyB', label: 'B' },
  { razerKeyId: 51, code: 'KeyN', label: 'N' },
  { razerKeyId: 52, code: 'KeyM', label: 'M' },
  { razerKeyId: 53, code: 'Comma', label: ',' },
  { razerKeyId: 54, code: 'Period', label: '.' },
  { razerKeyId: 55, code: 'Slash', label: '/' },
  { razerKeyId: 61, code: 'Space', label: 'Space' },
  { razerKeyId: 75, code: 'Insert', label: 'Insert' },
  { razerKeyId: 76, code: 'Delete', label: 'Delete' },
  { razerKeyId: 80, code: 'Home', label: 'Home' },
  { razerKeyId: 81, code: 'End', label: 'End' },
  { razerKeyId: 85, code: 'PageUp', label: 'Page Up' },
  { razerKeyId: 86, code: 'PageDown', label: 'Page Down' },
  { razerKeyId: 83, code: 'ArrowUp', label: 'Arrow Up' },
  { razerKeyId: 84, code: 'ArrowDown', label: 'Arrow Down' },
  { razerKeyId: 79, code: 'ArrowLeft', label: 'Arrow Left' },
  { razerKeyId: 89, code: 'ArrowRight', label: 'Arrow Right' },
];

const KEY_BY_ID = new Map(RAZER_KEY_CATALOG.map((k) => [k.razerKeyId, k]));
const KEY_BY_CODE = new Map(RAZER_KEY_CATALOG.map((k) => [k.code, k]));

export type ButtonBinding =
  | { kind: 'disabled' }
  | { kind: 'mouse'; mouseButtonId: RazerButtonIdValue }
  | { kind: 'double_click' }
  | { kind: 'keyboard'; razerKeyId: number; modifiers: ModifierFlags }
  | { kind: 'dpi'; action: DpiSubAction; clutchX?: number; clutchY?: number }
  | { kind: 'media'; media: MediaActionId }
  | { kind: 'hypershift' }
  | { kind: 'raw'; fnId: number; dataSize: number; payload: number[] };

export interface PhysicalButtonMeta {
  readonly id: RazerButtonIdValue;
  readonly name: string;
  readonly shortLabel: string;
  readonly side: 'left' | 'right';
  readonly supportsHypershiftTrigger: boolean;
  readonly defaultBinding: ButtonBinding;
}

export const V2X_BUTTONS: readonly PhysicalButtonMeta[] = [
  {
    id: RazerButtonId.LeftClick,
    name: 'Left Click',
    shortLabel: 'LMB',
    side: 'left',
    supportsHypershiftTrigger: false,
    defaultBinding: { kind: 'mouse', mouseButtonId: RazerButtonId.LeftClick },
  },
  {
    id: RazerButtonId.RightClick,
    name: 'Right Click',
    shortLabel: 'RMB',
    side: 'right',
    supportsHypershiftTrigger: true,
    defaultBinding: { kind: 'mouse', mouseButtonId: RazerButtonId.RightClick },
  },
  {
    id: RazerButtonId.ScrollClick,
    name: 'Scroll Click',
    shortLabel: 'MMB',
    side: 'left',
    supportsHypershiftTrigger: true,
    defaultBinding: { kind: 'mouse', mouseButtonId: RazerButtonId.ScrollClick },
  },
  {
    id: RazerButtonId.ScrollUp,
    name: 'Scroll Up',
    shortLabel: 'SCR UP',
    side: 'right',
    supportsHypershiftTrigger: false,
    defaultBinding: { kind: 'mouse', mouseButtonId: RazerButtonId.ScrollUp },
  },
  {
    id: RazerButtonId.ScrollDown,
    name: 'Scroll Down',
    shortLabel: 'SCR DN',
    side: 'right',
    supportsHypershiftTrigger: false,
    defaultBinding: { kind: 'mouse', mouseButtonId: RazerButtonId.ScrollDown },
  },
  {
    id: RazerButtonId.DpiUp,
    name: 'Edge Top (DPI +)',
    shortLabel: 'DPI +',
    side: 'left',
    supportsHypershiftTrigger: true,
    defaultBinding: { kind: 'dpi', action: 'DPI_UP' },
  },
  {
    id: RazerButtonId.DpiDown,
    name: 'Edge Bottom (DPI -)',
    shortLabel: 'DPI -',
    side: 'left',
    supportsHypershiftTrigger: true,
    defaultBinding: { kind: 'dpi', action: 'DPI_DOWN' },
  },
  {
    id: RazerButtonId.MouseButton5,
    name: 'Side Front (MB5)',
    shortLabel: 'MB5',
    side: 'left',
    supportsHypershiftTrigger: true,
    defaultBinding: { kind: 'mouse', mouseButtonId: RazerButtonId.MouseButton5 },
  },
  {
    id: RazerButtonId.MouseButton4,
    name: 'Side Back (MB4)',
    shortLabel: 'MB4',
    side: 'left',
    supportsHypershiftTrigger: true,
    defaultBinding: { kind: 'mouse', mouseButtonId: RazerButtonId.MouseButton4 },
  },
];

const MOUSE_BUTTON_NAMES: Record<number, string> = {
  [RazerButtonId.LeftClick]: 'Left Click',
  [RazerButtonId.RightClick]: 'Right Click',
  [RazerButtonId.ScrollClick]: 'Scroll Click',
  [RazerButtonId.MouseButton4]: 'Mouse Button 4',
  [RazerButtonId.MouseButton5]: 'Mouse Button 5',
  [RazerButtonId.ScrollUp]: 'Scroll Up',
  [RazerButtonId.ScrollDown]: 'Scroll Down',
};

export function findKeyByDomCode(code: string): KeyDefinition | undefined {
  return KEY_BY_CODE.get(code);
}

export function encodeModifiers(m: ModifierFlags): number {
  let mask = 0;
  if (m.ctrl) mask |= RazerModifierBit.LeftCtrl;
  if (m.shift) mask |= RazerModifierBit.LeftShift;
  if (m.alt) mask |= RazerModifierBit.LeftAlt;
  if (m.win) mask |= RazerModifierBit.LeftWin;
  return mask;
}

export function decodeModifiers(mask: number): ModifierFlags {
  return {
    ctrl: Boolean(mask & (RazerModifierBit.LeftCtrl | RazerModifierBit.RightCtrl)),
    shift: Boolean(mask & (RazerModifierBit.LeftShift | RazerModifierBit.RightShift)),
    alt: Boolean(mask & (RazerModifierBit.LeftAlt | RazerModifierBit.RightAlt)),
    win: Boolean(mask & (RazerModifierBit.LeftWin | RazerModifierBit.RightWin)),
  };
}

export function encodeButtonBinding(binding: ButtonBinding): {
  fnId: number;
  dataSize: number;
  dataBytes: Uint8Array;
} {
  const dataBytes = new Uint8Array(5);
  switch (binding.kind) {
    case 'disabled':
      return { fnId: RazerFunctionId.Disable, dataSize: 0, dataBytes };

    case 'mouse':
      dataBytes[0] = binding.mouseButtonId & 0xff;
      return { fnId: RazerFunctionId.MouseButton, dataSize: 1, dataBytes };

    case 'double_click':
      dataBytes[0] = 1;
      return { fnId: RazerFunctionId.DoubleClick, dataSize: 1, dataBytes };

    case 'keyboard':
      dataBytes[0] = encodeModifiers(binding.modifiers);
      dataBytes[1] = binding.razerKeyId & 0xff;
      return { fnId: RazerFunctionId.KeyboardKey, dataSize: 2, dataBytes };

    case 'dpi': {
      switch (binding.action) {
        case 'DPI_UP':
          dataBytes[0] = RazerDpiSubFn.DpiUp;
          return { fnId: RazerFunctionId.Dpi, dataSize: 1, dataBytes };
        case 'DPI_DOWN':
          dataBytes[0] = RazerDpiSubFn.DpiDown;
          return { fnId: RazerFunctionId.Dpi, dataSize: 1, dataBytes };
        case 'CYCLE_UP':
          dataBytes[0] = RazerDpiSubFn.CycleUp;
          return { fnId: RazerFunctionId.Dpi, dataSize: 1, dataBytes };
        case 'CYCLE_DOWN':
          dataBytes[0] = RazerDpiSubFn.CycleDown;
          return { fnId: RazerFunctionId.Dpi, dataSize: 1, dataBytes };
        case 'CLUTCH': {
          const rawX = Number.isFinite(binding.clutchX) ? Number(binding.clutchX) : 400;
          const rawY = Number.isFinite(binding.clutchY) ? Number(binding.clutchY) : rawX;
          const x = Math.max(100, Math.min(14000, Math.round(rawX)));
          const y = Math.max(100, Math.min(14000, Math.round(rawY)));
          dataBytes[0] = RazerDpiSubFn.SensitivityClutch;
          dataBytes[1] = (x >> 8) & 0xff;
          dataBytes[2] = x & 0xff;
          dataBytes[3] = (y >> 8) & 0xff;
          dataBytes[4] = y & 0xff;
          return { fnId: RazerFunctionId.Dpi, dataSize: 5, dataBytes };
        }
      }
      break;
    }

    case 'media': {
      const usage = MEDIA_USAGE_BY_ID[binding.media];
      if (usage === undefined) {
        throw new Error(`Unsupported media binding: ${String(binding.media)}`);
      }
      dataBytes[0] = (usage >> 8) & 0xff;
      dataBytes[1] = usage & 0xff;
      return { fnId: RazerFunctionId.MediaKey, dataSize: 2, dataBytes };
    }

    case 'hypershift':
      dataBytes[0] = 1;
      return { fnId: RazerFunctionId.Hypershift, dataSize: 1, dataBytes };

    case 'raw': {
      const boundedLen = Math.max(0, Math.min(5, Math.trunc(binding.dataSize)));
      for (let i = 0; i < Math.min(binding.payload.length, 5); i++) {
        dataBytes[i] = binding.payload[i] & 0xff;
      }
      return { fnId: binding.fnId & 0xff, dataSize: boundedLen, dataBytes };
    }
  }
}

export function decodeButtonBinding(
  fnId: number,
  dataSize: number,
  data: Uint8Array | number[],
): ButtonBinding {
  const b0 = data[0] ?? 0;
  const b1 = data[1] ?? 0;
  const b2 = data[2] ?? 0;
  const b3 = data[3] ?? 0;
  const b4 = data[4] ?? 0;

  switch (fnId) {
    case RazerFunctionId.Disable:
      return { kind: 'disabled' };

    case RazerFunctionId.MouseButton:
      return { kind: 'mouse', mouseButtonId: b0 as RazerButtonIdValue };

    case RazerFunctionId.DoubleClick:
      return { kind: 'double_click' };

    case RazerFunctionId.KeyboardKey:
      return {
        kind: 'keyboard',
        modifiers: decodeModifiers(b0),
        razerKeyId: b1,
      };

    case RazerFunctionId.Dpi: {
      if (b0 === RazerDpiSubFn.DpiUp) return { kind: 'dpi', action: 'DPI_UP' };
      if (b0 === RazerDpiSubFn.DpiDown) return { kind: 'dpi', action: 'DPI_DOWN' };
      if (b0 === RazerDpiSubFn.CycleUp) return { kind: 'dpi', action: 'CYCLE_UP' };
      if (b0 === RazerDpiSubFn.CycleDown) return { kind: 'dpi', action: 'CYCLE_DOWN' };
      if (b0 === RazerDpiSubFn.SensitivityClutch) {
        return {
          kind: 'dpi',
          action: 'CLUTCH',
          clutchX: (b1 << 8) | b2,
          clutchY: (b3 << 8) | b4,
        };
      }
      return { kind: 'raw', fnId, dataSize, payload: [b0, b1, b2, b3, b4] };
    }

    case RazerFunctionId.MediaKey: {
      const usage = (b0 << 8) | b1;
      const entry = (Object.entries(MEDIA_USAGE_BY_ID) as [MediaActionId, number][]).find(
        ([, val]) => val === usage,
      );
      if (entry) return { kind: 'media', media: entry[0] };
      return { kind: 'raw', fnId, dataSize, payload: [b0, b1, b2, b3, b4] };
    }

    case RazerFunctionId.Hypershift:
      return { kind: 'hypershift' };

    default:
      return { kind: 'raw', fnId, dataSize, payload: [b0, b1, b2, b3, b4] };
  }
}

export function formatBindingLabel(binding: ButtonBinding): string {
  switch (binding.kind) {
    case 'disabled':
      return 'Disabled';
    case 'mouse':
      return MOUSE_BUTTON_NAMES[binding.mouseButtonId] ?? `Mouse #${binding.mouseButtonId}`;
    case 'double_click':
      return 'Double Click';
    case 'keyboard': {
      const mods: string[] = [];
      if (binding.modifiers.ctrl) mods.push('Ctrl');
      if (binding.modifiers.shift) mods.push('Shift');
      if (binding.modifiers.alt) mods.push('Alt');
      if (binding.modifiers.win) mods.push('Win');
      const key = KEY_BY_ID.get(binding.razerKeyId)?.label ?? `Key#${binding.razerKeyId}`;
      return [...mods, key].join(' + ');
    }
    case 'dpi': {
      switch (binding.action) {
        case 'DPI_UP':
          return 'Sensitivity Stage Up';
        case 'DPI_DOWN':
          return 'Sensitivity Stage Down';
        case 'CYCLE_UP':
          return 'Cycle Up Sensitivity';
        case 'CYCLE_DOWN':
          return 'Cycle Down Sensitivity';
        case 'CLUTCH':
          return `Sensitivity Clutch (${binding.clutchX ?? 400} DPI)`;
      }
      break;
    }
    case 'media':
      return MEDIA_LABELS[binding.media] ?? `Media (${String(binding.media)})`;
    case 'hypershift':
      return 'Razer Hypershift';
    case 'raw':
      return `Custom Fn 0x${binding.fnId.toString(16)}`;
  }
}

export function getBindingCategoryLabel(binding: ButtonBinding): string {
  switch (binding.kind) {
    case 'disabled':
      return 'DISABLED';
    case 'mouse':
    case 'double_click':
      return 'MOUSE';
    case 'keyboard':
      return 'KEYBOARD';
    case 'dpi':
      return 'SENSITIVITY';
    case 'media':
      return 'MULTIMEDIA';
    case 'hypershift':
      return 'HYPERSHIFT';
    case 'raw':
      return 'RAW';
  }
}
