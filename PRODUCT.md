# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary user — Razer DeathAdder V2 X HyperSpeed owner (`VID 0x1532 / PID 0x009C`):** Windows 10/11 desktop gamers, competitive FPS players, and workstation users who want to configure onboard button mappings, Razer Hypershift bindings, DPI sensitivity stages, HyperSpeed 2.4 GHz polling rate, and AA/AAA power-saving timers directly in a browser—without installing heavy desktop driver suites or granting administrator elevation.
- **Secondary user — Unrestricted Chromium / Linux `udev` user:** Hardware owners running Linux with `udev` HID permissions or unblocked Chromium builds who connect directly via browser `navigator.hid` WebHID.
- **Evaluator / protocol tinkerer / offline user:** First-time visitors, QA verifiers, and hardware protocol researchers inspecting 90-byte Razer HID feature reports, testing presets, or exploring device capabilities through the built-in virtual `0x009C` Demo Simulator when no physical mouse is attached.

## Product Purpose

Deliver a clean-room, local-only browser hardware configurator for the **Razer DeathAdder V2 X HyperSpeed** (`1532:009C`), pairing Razer Synapse Web's workflow with verified `0x009C` 90-byte HID Feature Report firmware commands.

Success means an owner can inspect live hardware state, safely remap all 9 physical inputs across Standard and Hypershift layers, tune up to 5 onboard DPI stages and 2.4 GHz polling rates, manage battery telemetry and sleep/low-power thresholds, import/export JSON profiles, and observe every raw HID transaction—with automatic, non-destructive fallback to a full stateful Demo Simulator whenever physical hardware is absent.

## Positioning

Unlike WebHID-only browser configurators that fail on stock Windows—because the DeathAdder V2 X HyperSpeed exposes its sole 91-byte Feature Report endpoint on `MI_00` (`UsagePage 0x0001 / Usage 0x0002`, a Top-Level Mouse collection blocked by Windows Chromium)—this application bundles a zero-elevation **Windows Local HID Bridge** (`127.0.0.1:41932`, opening `MI_00` via Win32 `HidD_SetFeature` / `HidD_GetFeature` with `desiredAccess = 0`) alongside direct **Browser WebHID** and a full **Demo Simulator**.

Unlike cloud-account desktop suites, all changes write locally to the mouse's single onboard hardware profile slot (`0x05 / 0x81 = 1`) over serialized, CRC-checked 90-byte feature reports, with live packet-level transparency and zero external network telemetry.

## Operating Context

### Transport Modes (Hardware / Bridge vs. Demo Simulator)

1. **Startup Auto-Detection:** On load, the app probes `/api/hid/status`. If the local Windows HID Bridge is running and detects `1532:009C`, it attaches the live **Windows HID Bridge (`MI_00`)** transport and reads a full hardware snapshot. If the bridge is running without a mouse attached—or if no local bridge is reachable—the app surfaces a clear status banner explaining the fallback and attaches the **Demo Simulator** so every control remains functional.
2. **Windows HID Bridge (`bridge`):** Works in Chrome, Edge, and Firefox on Windows 10/11 by forwarding 90-byte reports over `http://127.0.0.1:41932` to an unprivileged helper targeting `MI_00`. Uses wireless receiver pacing delays (`32 ms` send delay, `25 ms` retry delay, up to `4 × 4` attempts).
3. **Browser WebHID (`webhid`):** Uses `navigator.hid.requestDevice` filtered to vendor `0x1532` (`PID 0x009C`, usage pages `0x000C` / `0x0001`) for Linux `udev` or unrestricted Chromium setups. When Windows Chromium blocks Mouse Top-Level Collection `0001:0002`, the transport catches `SecurityError`/`NotAllowedError` and directs the user to switch to the Windows HID Bridge.
4. **Demo Simulator (`demo`):** Stateful in-memory virtual `0x009C` firmware emulator reporting firmware `v1.2`, serial `PM2525H22401033`, simulated `20%` (`0x33`) battery, `1000 Hz` polling rate, 5 onboard DPI stages (`1600`, `800`, `1600`, `3200`, `6400`), `420s` idle sleep, `5%` (`0x0d`) low-battery threshold, and full Standard/Hypershift button persistence across the session with `0 ms` delay.

### Four Primary Screens

1. **Customize:** Interactive top-down ergonomic mouse schematic paired with a per-button binding editor covering all 9 physical inputs (`Left Click`, `Right Click`, `Scroll Click`, `Scroll Up`, `Scroll Down`, `Edge Top (DPI +)`, `Edge Bottom (DPI -)`, `Side Front (MB5)`, `Side Back (MB4)`) across two layers (**Standard** and **Hypershift**), supporting Default restore, Mouse Function (+ Double Click), Keyboard Function (live keypress capture or manual `RAZER_KEY_CATALOG` selection + `Ctrl`/`Shift`/`Alt`/`Win` modifiers), Sensitivity actions (Stage Up/Down, Cycle Up/Down, Sensitivity Clutch hold DPI), Multimedia commands, Razer Hypershift trigger, Disable, and full Layer Reset.
2. **Performance:** Configures 1–5 onboard DPI stages (`100–14,000 DPI` in `50 DPI` steps) with linked or independent X/Y sensitivity, quick DPI presets (`400`, `800`, `1600`, `3200`, `6400`, `14000`), stage add/remove/active-stage sync, and HyperSpeed 2.4 GHz wireless polling rate (`125 Hz / 8.0 ms`, `500 Hz / 2.0 ms`, `1000 Hz / 1.0 ms`).
3. **Power:** Displays AA/AAA hybrid battery charge telemetry (`0..255` raw mapped to `0..100%` via `0x07 / 0x80`) with manual battery polling, configures the wireless idle sleep timer (`1–15 minutes` / `60–900 seconds` via `0x07 / 0x83` & `0x03`), and tunes the Low Power Mode warning threshold (`5%–25%` mapped to raw `0x0C..0x3F` via `0x07 / 0x81` & `0x01`).
4. **Profiles & HID Lab:** Exports complete device configuration as versioned JSON (`version: 1`, device `1532:009C`), imports and flashes JSON profiles to hardware, provides one-click hardware presets (*Esports FPS 1000 Hz / 800 DPI* and *Desktop / Productivity + Media Hypershift*), enumerates discovered HID collections (`UsagePage`, `Usage`, `FeatureLen`, `InLen`, `OutLen`), and streams a live 90-byte HID Packet Inspector (up to 120 recent traces with command class/ID, status, latency, TX header, and RX arguments).

## Capabilities and Constraints

### Safety & Firmware Invariants

- **Locked Primary Left Click Protection:** On the **Standard** layer, physical `Left Click` (`buttonId = 1`) cannot be rebound away from Left Click or disabled unless another physical button on the Standard layer is already assigned to `Left Click`. All non-`Default` editor categories and the Apply action remain locked with an explicit protection notice until another input holds `Left Click`.
- **Hypershift Trigger Eligibility:** Only the 6 eligible buttons (`Right Click`, `Scroll Click`, `Edge Top (DPI +)`, `Edge Bottom (DPI -)`, `Side Front (MB5)`, `Side Back (MB4)`) can be assigned `Razer Hypershift`, and only on the **Standard** layer. `Left Click`, `Scroll Up`, and `Scroll Down` cannot be Hypershift hold triggers.
- **DPI & Stage Bounds:** Optical 5G sensor sensitivity is strictly clamped to `100–14,000 DPI` in `50 DPI` increments (`V2X_MIN_DPI = 100`, `V2X_MAX_DPI = 14000`, `V2X_DPI_STEP = 50`). Onboard stage count is bounded to `1..5` (`V2X_MAX_STAGES = 5`), with 1-based active stage indexing (`1..stages.length`). Sensitivity Clutch defaults to `400 DPI` and honors `100–14,000 DPI`.
- **Polling Rate Bounds:** Only hardware-supported HyperSpeed rates are valid: `125 Hz` (`0x08`), `500 Hz` (`0x02`), and `1000 Hz` (`0x01`).
- **Battery & Power Limits:**
  - Wireless idle sleep timer is clamped to `60–900` seconds (`1–15` minutes).
  - Low Power Mode threshold is clamped to `5%–25%` and encoded to firmware range `0x0C..0x3F`.
  - Low-battery alert surfaces in both the status header and Power telemetry view whenever `batteryPercent <= 20%` (with critical visual state at `<= 15%`).
- **Single Onboard Profile Limit:** Hardware memory exposes `1` onboard profile slot (`0x05 / 0x81 = 1`); multi-slot onboard switching does not exist on `0x009C`, so backup/switching relies on JSON export/import and preset flashing.
- **Non-RGB Hardware Reality:** The Razer DeathAdder V2 X HyperSpeed has **zero RGB LEDs** and runs on a single AA or AAA battery (up to ~235 hours on 2.4 GHz). Lighting/Chroma tabs must never be fabricated.
- **Protocol Framing & Serialization:** All HID commands use 90-byte payloads (91-byte Feature Report envelope with leading `0x00` Report ID), transaction ID `0x1F`, XOR checksum over bytes `2..87` stored at byte `88`, and strict sequential command queueing to prevent radio packet collisions.
- **Zero-Elevation Local Bridge:** The Windows HID helper must connect exclusively to `1532:009C` `MI_00` using `desiredAccess = 0` over loopback `127.0.0.1` (default port `41932`) without modifying other HID devices or requiring UAC elevation.

## Brand Commitments

- **Product Identity:** **Synapse Web · V2 X Edition** (`Synapse Web — Razer DeathAdder V2 X HyperSpeed`).
- **Voice & Terminology:** Clean-room hardware engineering utility—explicitly uses verified hardware terminology (`VID 0x1532 · PID 0x009C · 2.4 GHz`, `MI_00`, `Hypershift`, DPI stages, polling Hz, firmware command bytes) and states recovery actions plainly when hardware or WebHID permissions are missing.
- **Hardware Fidelity:** Visually represents the real right-handed ergonomic DeathAdder V2 X HyperSpeed layout—two stacked top-left DPI edge buttons on the left trigger rim, tactile notched wheel, dual thumb buttons (`MB5` / `MB4`), and non-illuminated `V2 X` palm emblem.

## Evidence on Hand

- **Working Web Configurator & Verified Protocol:** `V2XDeviceClient`, `buttonCodecs`, `razerReport`, three transport adapters (`bridge`, `webhid`, `demo`), four functional UI views (`Customize`, `Performance`, `Power`, `Profiles & HID Lab`), and local Windows HID bridge (`bridge.mjs` + `RazerHidHelper.cs`).
- **Automated Protocol Test Suite:** Vitest suite validating 90-byte XOR CRC framing, 91-byte envelope normalization, round-trip button encoding/decoding across all binding types, and end-to-end `V2XDeviceClient` state mutations on the Demo Simulator.
- **Explicit Absences (Do Not Fabricate):** No cloud account login or remote profile sync, no multi-step timed macro recorder, no Razer Chroma RGB lighting engine, no Bluetooth Low Energy pairing UI, and no live physical hardware telemetry claims while operating in Demo Simulator mode.

## Product Principles

1. **Hardware Truth Over Feature Bloat:** Expose only commands, limits, and physical geometry verified for `1532:009C` firmware; never invent RGB lighting, extra profile slots, or unsupported polling rates.
2. **Prevent Accidental Lockouts:** Enforce Standard-layer Primary Left Click protection and provide one-click per-layer factory reset so experimentation stays reversible.
3. **Graceful Transport Continuity:** Bridge Windows Chromium's Mouse TLC restriction without elevation, explain WebHID restrictions accurately, and keep Demo Simulator available immediately so the tool is inspectable even offline.
4. **Read-Back Verification:** Re-query device memory after mutations (DPI stages, polling rate, button layers, sleep timer, low-battery threshold) so displayed state reflects committed hardware memory.
5. **Protocol Transparency:** Keep transport status, HID interface descriptors, and live 90-byte TX/RX traces inspectable at all times.

## Accessibility & Inclusion

- **Contrast & Legibility Floor:** Required conformance to **WCAG 2.1 AA** (`>= 4.5:1` contrast for normal text, `>= 3:1` for large text and non-text UI boundaries/indicators), readable functional typography (`>= 12px` across all operational labels, badges, metadata, and table cells), and explicit non-color-only cues (`aria-pressed`, `aria-checked`, `role="status"`, text labels).
- **Keyboard & Assistive Access:** Full keyboard operability across section navigation, mouse schematic hotspots and callouts (`Enter`/`Space`, visible focus indicators), sliders, selects, modifier toggles, and profile actions.
- **Reduced Motion Compliance:** Global respect for `prefers-reduced-motion: reduce`, disabling pulsing markers, sweep animations, and spark bursts when reduced motion is preferred.
- **Viewport Integrity:** Complete, unclipped access to header telemetry, navigation, transport switching, and workspace controls across desktop (`1280x800`) and mobile (`390x844`) viewports.
