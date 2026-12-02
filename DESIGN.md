---
name: Synapse Web — Razer DeathAdder V2 X HyperSpeed
description: Razer Synapse Dark Hardware Studio design system pairing matte charcoal surfaces with Razer Acid Green (#44d62c), Hypershift Amber (#F59E0B), and accessible WCAG 2.1 AA destructive tokens.
colors:
  canvas-void: "#101010"
  header-obsidian: "#121212"
  popover-charcoal: "#141414"
  rail-charcoal: "#161616"
  callout-base: "#171717"
  card-graphite: "#181818"
  muted-track: "#202020"
  secondary-slate: "#262626"
  accent-hover: "#2c2c2c"
  border-hairline: "#2e2e2e"
  input-hairline: "#343434"
  boundary-accessible: "#6b7280"
  ink-muted: "#9ba0a6"
  ink-primary: "#f3f3f3"
  ink-peak: "#ffffff"
  primary: "#44d62c"
  primary-foreground: "#071205"
  mint-tint-ink: "#dffbd9"
  nav-active-tint: "rgba(68, 214, 44, 0.15)"
  hypershift-amber: "#F59E0B"
  amber-tint-ink: "#fee685"
  destructive-solid: "#c62828"
  destructive-text: "#ff8585"
typography:
  display:
    fontFamily: "Bahnschrift, Barlow Semi Condensed, Segoe UI, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "0.05em"
  headline:
    fontFamily: "Bahnschrift, Barlow Semi Condensed, Segoe UI, system-ui, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Bahnschrift, Barlow Semi Condensed, Segoe UI, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "0em"
  body:
    fontFamily: "Segoe UI, Roboto, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.45
    letterSpacing: "0em"
  label:
    fontFamily: "Segoe UI, Roboto, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "0.06em"
  mono:
    fontFamily: "Cascadia Mono, Consolas, monospace"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.35
    letterSpacing: "0em"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  base: "16px"
  lg: "20px"
  xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    typography: "{typography.display}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "36px"
  button-hypershift:
    backgroundColor: "{colors.hypershift-amber}"
    textColor: "{colors.primary-foreground}"
    typography: "{typography.display}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "36px"
  button-destructive:
    backgroundColor: "{colors.destructive-solid}"
    textColor: "{colors.ink-peak}"
    typography: "{typography.display}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "36px"
  button-secondary:
    backgroundColor: "{colors.secondary-slate}"
    textColor: "{colors.ink-primary}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "36px"
  card-panel:
    backgroundColor: "{colors.card-graphite}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.xl}"
    padding: "20px 24px"
  nav-tab-active:
    backgroundColor: "{colors.nav-active-tint}"
    textColor: "{colors.ink-primary}"
    typography: "{typography.display}"
    rounded: "{rounded.md}"
    padding: "10px 14px"
  pill-switch-active:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "4px 14px"
    height: "28px"
---

# Design System: Synapse Web · Razer DeathAdder V2 X HyperSpeed

Razer Synapse Dark Hardware Studio system—stepped charcoal surfaces (`#101010`–`#262626`), Standard Acid Green (`#44d62c`), Hypershift Amber (`#F59E0B`), WCAG 2.1 AA contrast (`>= 4.5:1`), `>= 12px` functional text, and zero glow or side-stripe clutter.

## 1. Visual Theme & Atmosphere

- **Hardware Workstation:** Low-glare obsidian studio framing an interactive top-down V2 X schematic and live HID telemetry.
- **Dual-Layer Telegraphy:** Toggling **Standard** (`#44d62c`) vs. **Hypershift** (`#F59E0B`) shifts accents, active pills, callouts, and CTAs so target layers stay unmistakable.
- **Non-RGB Restraint:** V2 X HyperSpeed has zero LEDs; visual hierarchy comes from tonal depth, `1px` borders, `tabular-nums`, and restrained motion-safe spotlights (`0.10–0.12`).

## 2. Color Palette & Roles

All text, badges, alerts, and controls satisfy **WCAG 2.1 AA** (`>= 4.5:1` normal text, `>= 3:1` large text and non-text interactive boundaries).

- **Surfaces:** `#101010` (`--background`, pill tracks, input troughs), `#121212` (header), `#141414` (`--popover`), `#161616` (sidebar rail), `#171717` (SVG callouts; `#242b22` Standard, `#2b241c` Hypershift), `#181818` (`--card`), stage gradient (`#2a2a2a` -> `#1c1c1c` -> `#151515`), `#202020` (`--muted`), `#262626` (`--secondary`), `#2c2c2c` (`--accent`).
- **Acid Green (`#44d62c`) + `#071205`:** `9.88:1` on `#101010`, `9.72:1` on `#121212`, `9.22:1` on `#181818`; `#071205` on `#44d62c` is `9.93:1`. Mint status text `#dffbd9` / `#e6fce1` hits `10.94:1–14.06:1` on `12%–20%` `#44d62c` dark tints.
- **Hypershift & Warning Amber (`#F59E0B`):** `8.86:1` on `#101010`, `8.27:1` on `#181818`; `#071205` on `#F59E0B` is `8.91:1` (`#461901` is `6.98:1`); `#fee685` / `#fef3c6` hit `10.92:1–12.08:1` on dark amber tints.
- **Accessible Destructive (`#c62828` / `#ff8585`):** Solid destructive controls use `#c62828` + `#ffffff` (`5.62:1`, replacing legacy `#e14d4d` at `3.91:1`). Destructive alerts, validation copy, and error badges use `#ff8585` (`8.11:1` on `#101010`, `7.56:1` on `#181818`, `6.89:1` on `15%` `#c62828` tint, replacing `#e14d4d` at `3.88:1`).
- **Ink & Boundaries:** Primary `#f3f3f3` (`17.15:1` on `#101010`, `16.00:1` on `#181818`), peak `#ffffff` (`19.03:1`), muted `#9ba0a6` (`7.22:1` on `#101010`, `6.74:1` on `#181818`, `6.81:1` on `#171717`, replacing `#5e6268` at `2.92:1`). Hairlines `#2e2e2e` (`1.31:1–1.40:1`) and `#343434` (`1.43:1`) are dividers only; interactive boundaries use `>= 3:1` strokes like `#6b7280` (`3.67:1` on `#181818`, `3.94:1` on `#101010`) or active `#44d62c` / `#F59E0B`.

## 3. Typography Rules

- **Families:** Display (`Bahnschrift, Barlow Semi Condensed, Segoe UI, system-ui, sans-serif`) for wordmark, headings, nav, metrics, and CTAs; Sans (`Segoe UI, Roboto, system-ui, sans-serif`) for body and labels; Mono (`Cascadia Mono, Consolas, monospace`) strictly for hardware IDs, serials, hex bytes, and HID traces with `tabular-nums`.
- **12px Functional Minimum:** All functional text—badges, SN, sidebar VID/PID & transport header, slider ticks, stage/Hz sub-labels, tables, and SVG callouts—MUST be **`>= 12px` (`0.75rem`)**. Zero `10px` (`undersized-ui-text`) or `11px` (`tiny-text`) copy.
- **Scale:** Battery hero `36px` (`700`, `1.1`); Polling rate `20px` (`700`, `1.2`); Titles & Stage DPI `16px` (`700`, uppercase `+0.05em`); Nav & Body `14px` (`600` nav / `400–500` body, `1.45`); Badges / Telemetry / Tables floor `12px` (`500–700`, `1.35`, `tabular-nums`).

## 4. Component Stylings

- **Buttons (`6px` radius, `36px` / `32px` height):** Primary `#44d62c` + `#071205` (or `#F59E0B` + `#071205` Hypershift); Destructive `#c62828` + `#ffffff`; Secondary `#262626` + `#f3f3f3`; Outline `#101010` + `#6b7280`. Focus uses `3px` `--ring` (`#44d62c`).
- **Layer Pill (`Standard` / `Hypershift`):** `#101010` rounded-full track (`1px` border). Active pill uses `#44d62c` + `#071205` or `#F59E0B` + `#071205`, `28px` height, `14px` horizontal padding, zero box-shadow glow.
- **Nav Tabs (No Inset Stripe):** Active tab uses `15%` `#44d62c` tinted fill (`20%` hover), full `1px` `50%` `#44d62c` perimeter border, `#f3f3f3` Display text, `#44d62c` leading icon, and a `6px` trailing `#44d62c` status dot (`aria-current="page"`). Ban `shadow-[inset_3px_0_0_*]` (`side-tab`).
- **Cards, Fields & Badges:** `#181818` cards (`12px` radius, `1px` border, `20px–24px` padding, no nested cards). Inputs (`36px`, `#101010`, `#6b7280` border) and key-capture frames highlight with `2px` border + `15%` tint (zero `0 0 16px` halo). Badges (`>= 12px`) use solid status dots (zero `0 0 8px` dot glow) and `#ff8585` on `15%` `#c62828` for errors.

## 5. Layout Principles

- **Rhythm (`4px` base):** `8px` control groups, `12px–16px` field gaps, `20px–24px` cards/gutters (`16px` mobile).
- **Shell & Views:** Intrinsic header (`min-height: 58px`) over `248px` rail + `1fr` workspace (`>= 768px`). *Customize* splits `1fr` schematic + `380px` editor (`>= 1280px`); *Performance* uses 2 columns (`>= 1024px`); *Power* spans Battery across 2 columns above Sleep & Low Power cards; *Profiles & HID Lab* stacks Presets, HID Discovery, and a `340px` bounded Packet Inspector.

## 6. Depth & Elevation

- **Tonal Stacking First:** Surface luminance steps (`#101010` -> `#181818` -> `#262626`) and `1px` perimeter borders establish hierarchy.
- **Directional Shadows Only:** Cards use subtle vertical offset (`0 1px 2px 0 rgba(0,0,0,0.35), 0 18px 36px -24px rgba(0,0,0,0.6)`); popovers use `0 8px 24px -4px rgba(0,0,0,0.55)`.
- **Zero-Offset `dark-glow` Ban:** Colored zero-offset box-shadows (`shadow-[0_0_*]`) are banned on pills, dots, capture frames, and buttons.

## 7. Do's and Don'ts

- **Do** enforce `>= 12px` across every functional label, badge, table cell, slider tick, and SVG callout.
- **Do** use `#c62828` + `#ffffff` (`5.62:1`) for destructive fills and `#ff8585` (`>= 6.89:1`) for destructive text/badges.
- **Do** style active tabs/pills with full borders, `#44d62c` / `#F59E0B` tonal fills, and a trailing status indicator; size headers intrinsically (`grid-rows-[auto_1fr]`) and honor `prefers-reduced-motion: reduce`.
- **Don't** emit `text-[10px]` / `text-[11px]` (`tiny-text` / `undersized-ui-text`), sub-3:1 `#5e6268` SVG labels, `dark-glow` shadows, or inset `side-tab` stripes (`shadow-[inset_3px_0_0_*]`).
- **Don't** pair `#ffffff` or dark tinted surfaces with `#e14d4d` (`3.91:1` / `3.88:1`), clip mobile headers behind a fixed `58px` row (`[text-occlusion]`), nest cards, or invent RGB lighting.

## 8. Responsive Behavior

- **Desktop (`1280x800`):** Single-row `58px+` header, `248px` rail, side-by-side schematic + `380px` editor in *Customize*, 2-column grids in *Performance* and *Power*, full-width tables.
- **Mobile (`390x844`):** `min-h-dvh` + `grid-rows-[auto_1fr]` with vertical scroll so wrapped header badges never suffer `[text-occlusion]`. Sidebar collapses to a full-width top strip (`16px` gutter, wrapping 4-section nav, full-width transport buttons); schematic scales fluidly (`w-full`), editor stacks below, and tables scroll horizontally inside cards (`overflow-x-auto`).

## 9. Agent Prompt Guide

- **Tokens:** Canvas `#101010`, header `#121212`, sidebar `#161616`, cards `#181818`, secondary `#262626`, active nav `15%` `#44d62c` tint, primary ink `#f3f3f3`, muted `#9ba0a6`, interactive border `#6b7280`, Standard `#44d62c` + `#071205` (`9.93:1`), Hypershift `#F59E0B` + `#071205` (`8.91:1`), destructive `#c62828` + `#ffffff` (`5.62:1`) and `#ff8585` text (`>= 6.89:1`).
- **Rules:** `Bahnschrift` display, `Segoe UI` body, `Cascadia Mono` (`tabular-nums`) telemetry; strict `>= 12px` text floor; zero `dark-glow` halos or `side-tab` stripes; `grid-rows-[auto_1fr]` across `1280x800` and `390x844`; `prefers-reduced-motion: reduce`; enforce Standard Left Click lock, `100–14,000 DPI` / `1–5` stages, `125 / 500 / 1000 Hz`, `60–900s` sleep, `5%–25%` low power, zero RGB.
