# Synapse Web — Razer DeathAdder V2 X HyperSpeed Edition (`1532:009C`)

Clean-room browser configurator built specifically for the **Razer DeathAdder V2 X HyperSpeed** (`VID 0x1532 / PID 0x009C`) by combining Razer Synapse Web's 90-byte feature report UX & button codec architecture with verified `0x009C` firmware protocol commands.

## Why DeathAdder V2 X HyperSpeed Needs a Local Windows HID Bridge

Flagship Synapse Web mice expose their 91-byte Feature Report endpoint on a non-Mouse HID collection (`UsagePage 0x000C` / `0x0001`), whereas **DeathAdder V2 X HyperSpeed (`1532:009C`)** exposes its sole 91-byte Feature Report endpoint on `MI_00` (`UsagePage 0x0001 / Usage 0x0002`, Mouse). Because Windows Chromium blocks WebHID access to top-level Mouse collections (`0x0001:0x0002`), this app provides:

1. **Windows Local HID Bridge** (`server/bridge.mjs` + `server/RazerHidHelper.cs`): Opens `MI_00` via Win32 `HidD_SetFeature` / `HidD_GetFeature` with `desiredAccess = 0` (**no admin elevation required**) so any desktop browser (`Chrome`, `Edge`, `Firefox`) configures your physical mouse seamlessly over `http://127.0.0.1:41932`.
2. **Direct Browser WebHID** (`navigator.hid`): Included for unrestricted Chromium builds / Linux `udev` setups.
3. **Demo Simulator**: Full stateful virtual `0x009C` firmware mode when no mouse is attached.

## Verified `0x009C` Protocol Commands

- `0x00 / 0x81` (`tx=0x1F`): Get Firmware Version (`v1.2`)
- `0x00 / 0x82`: Get Serial Number
- `0x00 / 0x85` & `0x05`: Get / Set Polling Rate (`125 Hz`, `500 Hz`, `1000 Hz`)
- `0x04 / 0x85` & `0x05`: Get / Set Active DPI X/Y (`100 – 14,000 DPI`)
- `0x04 / 0x86` & `0x06`: Get / Set Onboard DPI Stages (up to 5 stages, independent X/Y supported)
- `0x07 / 0x80`: Get Battery Level (`0..255 -> 0..100%`)
- `0x07 / 0x81` & `0x01` (`tx=0x1F`): Get / Set Low Power Mode Threshold (`0x0C..0x3F`)
- `0x07 / 0x83` & `0x03`: Get / Set Wireless Idle Sleep Timer (`60..900` seconds / `1..15` minutes)
- `0x02 / 0x8E` & `0x8C` & `0x0C`: Read / Write all 9 physical inputs (`Left`, `Right`, `Scroll Click`, `Scroll Up/Down`, `MB4`, `MB5`, `DPI+`, `DPI-`) across **Standard** and **Hypershift** layers (Mouse, Keyboard `KEY_ID_*` + modifiers, DPI, Media, Double Click, Razer Hypershift, Disable).

## Quick Start

```powershell
# Build & launch production app + Windows HID bridge (single server on port 41932)
npm run build
npm start
# Open http://127.0.0.1:41932 in your browser
```

For hot-reload development (`http://localhost:5173` + bridge on `41932`):

```powershell
npm run dev
```

Run tests:

```powershell
npm test
```
