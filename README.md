# Synapse Web — Razer DeathAdder V2 X HyperSpeed Edition (`1532:009C`)

[![Live Website — Open Synapse Web](https://img.shields.io/badge/Live_Website-Open_Synapse_Web-44d62c?style=for-the-badge&logo=githubpages&logoColor=white)](https://unexpectedai29-dotcom.github.io/deathadder-v2x-web-synapse/)

**Permanent Website:** **[https://unexpectedai29-dotcom.github.io/deathadder-v2x-web-synapse/](https://unexpectedai29-dotcom.github.io/deathadder-v2x-web-synapse/)**

Clean-room browser configurator built specifically for the **Razer DeathAdder V2 X HyperSpeed** (`VID 0x1532 / PID 0x009C`) by combining Razer Synapse Web's 90-byte feature report UX & button codec architecture with verified `0x009C` firmware protocol commands.

## How to Open & Connect

1. **Global Browser Preview & Demo Simulator (Anywhere — Desktop, Mobile & Android):**
   Open [https://unexpectedai29-dotcom.github.io/deathadder-v2x-web-synapse/](https://unexpectedai29-dotcom.github.io/deathadder-v2x-web-synapse/) in any modern browser. When no local bridge or physical mouse is attached (including Android Chrome, where `navigator.hid` is unavailable and WebUSB blocks `USB_CLASS_HID` `0x03` mice), it launches the full stateful **Demo Simulator (`Virtual 0x009C`)** so you can inspect, test, and export profiles anywhere.
2. **Windows Local HID Bridge (One-Click Standalone Download — Full Hardware Read/Write on Windows 10/11):**
   Windows Chromium blocks WebHID access to Top-Level Mouse collections (`UsagePage 0x0001 / Usage 0x0002`), where DeathAdder V2 X HyperSpeed exposes its 91-byte Feature Report endpoint (`MI_00`). From the live site:
   - Click **Download Windows Bridge** (or click **Connect Bridge** -> **Download Windows Bridge**) to download **`Synapse-Web-Bridge.zip`** (`./downloads/Synapse-Web-Bridge.zip`), extract all files, and double-click **`Start-Synapse-Web.bat`**.
   - **Zero extra installs or admin rights required:** `Start-Synapse-Web.bat` binds only to `127.0.0.1:41932` with `desiredAccess = 0` (**no UAC elevation**). If Node.js is installed it launches `server/bridge.mjs`; if Node.js is not installed it compiles and runs `server/RazerHidHelper.cs` automatically using the built-in Windows `.NET Framework` `csc.exe` compiler.
   - Standalone runs open `https://unexpectedai29-dotcom.github.io/deathadder-v2x-web-synapse/?bridge=1`, or you can click **Retry Bridge** in your open tab (click **Allow** if Chrome/Edge prompts for **Local network access**).
   - If running from a cloned local repository (`npm ci && npm run build`), `Start-Synapse-Web.bat` serves the local app directly at `http://127.0.0.1:41932/`.
3. **WebHID Direct (`navigator.hid` on macOS / Linux Chrome & Edge):**
   Click **WebHID Direct** in the left **Hardware Transport** panel on macOS or Linux (with `udev` HID permissions) to pair with `1532:009C` directly in Chrome or Edge.

## Why DeathAdder V2 X HyperSpeed Needs a Local Windows HID Bridge

Flagship Synapse Web mice expose their 91-byte Feature Report endpoint on a non-Mouse HID collection (`UsagePage 0x000C` / `0x0001`), whereas **DeathAdder V2 X HyperSpeed (`1532:009C`)** exposes its sole 91-byte Feature Report endpoint on `MI_00` (`UsagePage 0x0001 / Usage 0x0002`, Mouse). Because Windows Chromium restricts WebHID writes on top-level Mouse collections (`0x0001:0x0002`), this repository provides:

1. **Windows Local HID Bridge** (`server/bridge.mjs` + `server/RazerHidHelper.cs`, packaged in `Synapse-Web-Bridge.zip` on build): Opens `MI_00` via Win32 `HidD_SetFeature` / `HidD_GetFeature` with `desiredAccess = 0` (**no admin elevation required**) so Chrome/Edge/Firefox on Windows configure your physical mouse over `http://127.0.0.1:41932` (with CORS + Private Network Access headers for `https://unexpectedai29-dotcom.github.io` and loopback).
2. **WebHID Direct** (`navigator.hid`): Included for macOS, Linux `udev`, and unrestricted Chromium setups.
3. **Demo Simulator**: Full stateful virtual `0x009C` firmware mode when no mouse is attached (including Android mobile browsers).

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

## Quick Start (Local Development & Windows Bridge)

```powershell
# Install dependencies and build production bundle once
npm ci
npm run build

# Option A: Launch Windows HID Bridge + local app with one click
.\Start-Synapse-Web.bat

# Option B: Launch from terminal and open http://127.0.0.1:41932
npm start
```

For hot-reload development (`http://localhost:5173` + bridge on `41932`):

```powershell
npm run dev
```

Run tests:

```powershell
npm test
```
