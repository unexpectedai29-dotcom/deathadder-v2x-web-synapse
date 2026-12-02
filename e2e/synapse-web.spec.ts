import fs from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';

interface LayoutAuditResult {
  innerWidth: number;
  scrollWidth: number;
  headerRect: { top: number; right: number; bottom: number; left: number };
  asideRect: { top: number; right: number; bottom: number; left: number };
  mainRect: { top: number; right: number; bottom: number; left: number };
  headerAsideOverlapPx: number;
  headerMainOverlapPx: number;
  clippedHeaderElements: string[];
}

async function bootIntoDemoSimulator(page: Page): Promise<void> {
  await page.goto('/');

  // Wait for initial connectAuto() probe + read-only snapshot load to settle
  // so an in-flight bridge connection cannot overwrite our Demo Simulator switch.
  const syncBtn = page.getByRole('button', { name: 'Sync' });
  await expect(syncBtn).toBeEnabled({ timeout: 20_000 });

  const demoBtn = page.getByRole('button', { name: 'Demo Simulator' });
  await expect(demoBtn).toBeVisible();
  await expect(demoBtn).toBeEnabled();

  // Force Demo Simulator before any setting mutation so physical hardware stays untouched.
  await demoBtn.click();

  await expect(page.getByText('Demo Simulator (Virtual 0x009C)')).toBeVisible();
  await expect(syncBtn).toBeEnabled();
  await expect(page.getByText('v1.2 · SN PM2525H22401033')).toBeVisible();
}

async function auditViewportLayout(page: Page): Promise<LayoutAuditResult> {
  return page.evaluate(() => {
    const header = document.querySelector('header');
    const aside = document.querySelector('aside');
    const main = document.querySelector('main');
    if (!header || !aside || !main) {
      throw new Error('Expected <header>, <aside>, and <main> elements in document');
    }

    const toBox = (rect: DOMRect) => ({
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
      left: rect.left,
    });

    const overlapArea = (a: DOMRect, b: DOMRect): number => {
      const x = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
      const y = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      return Math.round(x * y * 100) / 100;
    };

    const headerDomRect = header.getBoundingClientRect();
    const asideDomRect = aside.getBoundingClientRect();
    const mainDomRect = main.getBoundingClientRect();

    const clippedHeaderElements: string[] = [];
    for (const el of header.querySelectorAll('div, span, button')) {
      const text = el.textContent?.trim();
      if (!text) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (
        r.bottom > headerDomRect.bottom + 1.5 ||
        (asideDomRect.top >= headerDomRect.bottom - 2 && r.bottom > asideDomRect.top + 0.5)
      ) {
        clippedHeaderElements.push(
          `${el.tagName.toLowerCase()}(${text.slice(0, 32)}): bottom=${r.bottom.toFixed(1)}, headerBottom=${headerDomRect.bottom.toFixed(1)}, asideTop=${asideDomRect.top.toFixed(1)}`,
        );
      }
    }

    const subtitleEl = Array.from(header.querySelectorAll('div')).find(
      (el) => el.textContent?.trim() === 'Onboard Hardware Studio',
    );
    if (subtitleEl) {
      const sr = subtitleEl.getBoundingClientRect();
      const hit = document.elementFromPoint(sr.left + sr.width / 2, sr.top + sr.height / 2);
      if (!hit || !header.contains(hit)) {
        clippedHeaderElements.push(
          `occluded-subtitle(hit=${hit ? hit.tagName.toLowerCase() : 'null'})`,
        );
      }
    }

    return {
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      headerRect: toBox(headerDomRect),
      asideRect: toBox(asideDomRect),
      mainRect: toBox(mainDomRect),
      headerAsideOverlapPx: overlapArea(headerDomRect, asideDomRect),
      headerMainOverlapPx: overlapArea(headerDomRect, mainDomRect),
      clippedHeaderElements,
    };
  });
}

test.describe('DeathAdder V2 X Synapse Web E2E', () => {
  let consoleErrors: string[] = [];
  let pageErrors: string[] = [];

  test.beforeEach(({ page }) => {
    consoleErrors = [];
    pageErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });
  });

  test.afterEach(() => {
    expect(consoleErrors, 'Expected zero console.error messages').toEqual([]);
    expect(pageErrors, 'Expected zero uncaught pageerror exceptions').toEqual([]);
  });

  test('boots cleanly in Demo Simulator with zero console or page errors', async ({ page }) => {
    await bootIntoDemoSimulator(page);

    const header = page.locator('header');
    await expect(header).toContainText('Synapse Web · V2 X Edition');
    await expect(header).toContainText('Onboard Hardware Studio');
    await expect(header).toContainText('20%');
    await expect(header).toContainText('1600');
    await expect(header).toContainText('DPI · 1000 Hz');

    const nav = page.getByRole('navigation', { name: 'Device Sections' });
    await expect(nav.getByRole('button', { name: 'Customize' })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Performance' })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Power' })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Profiles & HID Lab' })).toBeVisible();
  });

  test('Customize: toggles Hypershift switch, selects Side Front (MB5) via click and Enter, applies Multimedia binding, and resets layer', async ({
    page,
  }) => {
    await bootIntoDemoSimulator(page);

    const layerSwitch = page.getByRole('switch', { name: 'Hypershift layer' });
    const editor = page.locator('[aria-label="Button Binding Editor"]');

    await expect(layerSwitch).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByText(/Button Assignments \(standard layer\)/i)).toBeVisible();
    await expect(editor.getByText('STANDARD', { exact: true })).toBeVisible();

    // Toggle Standard <-> Hypershift via click
    await layerSwitch.click();
    await expect(layerSwitch).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByText(/Button Assignments \(hypershift layer\)/i)).toBeVisible();
    await expect(editor.getByText('HYPERSHIFT', { exact: true })).toBeVisible();

    await layerSwitch.click();
    await expect(layerSwitch).toHaveAttribute('aria-checked', 'false');
    await expect(editor.getByText('STANDARD', { exact: true })).toBeVisible();

    // Toggle Standard <-> Hypershift via keyboard Space and Enter
    await layerSwitch.focus();
    await page.keyboard.press('Space');
    await expect(layerSwitch).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByText(/Button Assignments \(hypershift layer\)/i)).toBeVisible();

    await layerSwitch.focus();
    await page.keyboard.press('Enter');
    await expect(layerSwitch).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByText(/Button Assignments \(standard layer\)/i)).toBeVisible();

    // Select a different callout first, then select Side Front (MB5) callout via click and Enter
    const mb4Callout = page.getByRole('button', { name: /^Side Back \(MB4\) callout:/ });
    const mb5Callout = page.getByRole('button', { name: /^Side Front \(MB5\) callout:/ });
    const dpiUpCallout = page.getByRole('button', { name: /^Edge Top \(DPI \+\) callout:/ });

    await mb4Callout.locator('rect').last().click();
    await expect(mb4Callout).toHaveAttribute('aria-pressed', 'true');
    await expect(editor.getByText('Side Back (MB4)')).toBeVisible();

    await mb5Callout.locator('rect').last().click();
    await expect(mb5Callout).toHaveAttribute('aria-pressed', 'true');
    await expect(editor.getByText('Side Front (MB5)')).toBeVisible();
    await expect(editor.getByText('Current: Mouse Button 5')).toBeVisible();

    await dpiUpCallout.locator('rect').last().click();
    await expect(dpiUpCallout).toHaveAttribute('aria-pressed', 'true');
    await expect(editor.getByText('Edge Top (DPI +)')).toBeVisible();

    await mb5Callout.focus();
    await page.keyboard.press('Enter');
    await expect(mb5Callout).toHaveAttribute('aria-pressed', 'true');
    await expect(editor.getByText('Side Front (MB5)')).toBeVisible();

    // Change binding to Multimedia -> Volume Up and Apply
    await editor.getByRole('button', { name: 'Multimedia' }).click();
    await editor.locator('#media-fn-select').click();
    await page.getByRole('option', { name: 'Volume Up' }).click();
    await editor.getByRole('button', { name: /Apply to Mouse \(Volume Up\)/i }).click();

    await expect(editor.getByText('Current: Volume Up')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Side Front (MB5) callout: Volume Up (MULTIMEDIA)' }),
    ).toBeVisible();

    // Reset Layer back to factory default
    await page.getByRole('button', { name: 'Reset Layer' }).click();
    await expect(page.getByRole('status')).toContainText(
      'Restored factory defaults for standard layer.',
    );
    await expect(editor.getByText('Current: Mouse Button 5')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Side Front (MB5) callout: Mouse Button 5 (MOUSE)' }),
    ).toBeVisible();
  });

  test('Performance: toggles independent X-Y sensitivity, updates DPI via preset and sliders, saves DPI, and switches Polling Rate 125 <-> 1000 Hz', async ({
    page,
  }) => {
    await bootIntoDemoSimulator(page);

    await page.getByRole('button', { name: 'Performance' }).click();
    await expect(page.getByText('Sensitivity Stages')).toBeVisible();
    await expect(page.getByText('Polling Rate')).toBeVisible();

    const advancedBtn = page.getByRole('button', { name: /Advanced Sensitivity & Stages/i });
    await expect(advancedBtn).toHaveAttribute('aria-expanded', 'false');
    await advancedBtn.click();
    await expect(advancedBtn).toHaveAttribute('aria-expanded', 'true');

    const xySwitch = page.locator('#xy-split-switch');
    await expect(xySwitch).toHaveAttribute('aria-checked', 'false');
    await expect(page.locator('#dpi-y-input')).toBeHidden();

    await xySwitch.click();
    await expect(xySwitch).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByText('X Axis (Horizontal) DPI')).toBeVisible();
    await expect(page.getByText('Y Axis (Vertical) DPI')).toBeVisible();
    await expect(page.locator('#dpi-y-input')).toBeVisible();

    // Select a DPI preset and fine-tune X/Y sliders independently
    await page.getByRole('button', { name: '3200', exact: true }).click();
    await expect(page.locator('#dpi-x-input')).toHaveValue('3200');
    await expect(page.locator('#dpi-y-input')).toHaveValue('3200');

    const xSliderThumb = page.locator('[aria-label="X Axis DPI"] [role="slider"]');
    await xSliderThumb.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#dpi-x-input')).toHaveValue('3300');

    const ySliderThumb = page.locator('[aria-label="Y Axis DPI"] [role="slider"]');
    await ySliderThumb.focus();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('#dpi-y-input')).toHaveValue('3000');

    await page.getByRole('button', { name: 'Save & Sync DPI to Mouse' }).click();
    await expect(page.getByRole('button', { name: 'Re-sync Active DPI to Mouse' })).toBeVisible();
    await expect(page.locator('header')).toContainText('3300');
    await expect(page.getByRole('button', { name: /Stage 1.*3300.*3000/i })).toBeVisible();

    // Switch Polling Rate 125 Hz -> 1000 Hz
    const rate125 = page.getByRole('button', { name: /125 Hz/i });
    const rate1000 = page.getByRole('button', { name: /1000 Hz/i });

    await expect(rate1000).toHaveAttribute('aria-pressed', 'true');
    await rate125.click();
    await expect(rate125).toHaveAttribute('aria-pressed', 'true');
    await expect(rate1000).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('header')).toContainText('125 Hz');

    await rate1000.click();
    await expect(rate1000).toHaveAttribute('aria-pressed', 'true');
    await expect(rate125).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('header')).toContainText('1000 Hz');
  });

  test('Power & Profiles/HID Lab: polls battery, updates power sliders, flashes Esports 1000Hz preset, exports JSON, and verifies HID interface and packet traces', async ({
    page,
  }) => {
    await bootIntoDemoSimulator(page);

    // Power tab
    await page.getByRole('button', { name: 'Power' }).click();
    await expect(page.getByText('AA / AAA Hybrid Battery Telemetry')).toBeVisible();

    await page.getByRole('button', { name: 'Poll Battery' }).click();
    await expect(page.getByText('raw 0x33 / 0xFF')).toBeVisible();
    await expect(page.getByText(/Battery is at 20%/)).toBeVisible();

    const powerSavingBtn = page.getByRole('button', { name: /Power Saving & Thresholds/i });
    await expect(powerSavingBtn).toHaveAttribute('aria-expanded', 'false');
    await powerSavingBtn.click();
    await expect(powerSavingBtn).toHaveAttribute('aria-expanded', 'true');

    const idleSliderThumb = page.locator('[aria-label="Idle Sleep Minutes"] [role="slider"]');
    await idleSliderThumb.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(page.getByText('9 min (540s)')).toBeVisible();
    await page.getByRole('button', { name: 'Apply Sleep Timer (9 min)' }).click();
    await expect(page.getByRole('button', { name: 'Apply Sleep Timer (9 min)' })).toBeEnabled();

    const lowBatSliderThumb = page.locator(
      '[aria-label="Low Battery Threshold Percent"] [role="slider"]',
    );
    await lowBatSliderThumb.focus();
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('ArrowRight');
    }
    await page.getByRole('button', { name: 'Save Threshold (10%)' }).click();
    await expect(page.getByText('10% (0x1A)')).toBeVisible();

    // Profiles & HID Lab tab
    await page.getByRole('button', { name: 'Profiles & HID Lab' }).click();
    await expect(
      page.getByText('Windows HID Interface Discovery (Demo Simulator (Virtual 0x009C))'),
    ).toBeVisible();

    const hidDisclosureBtn = page.getByRole('button', {
      name: /Windows HID Interface Discovery/i,
    });
    await expect(hidDisclosureBtn).toHaveAttribute('aria-expanded', 'false');
    await hidDisclosureBtn.click();
    await expect(hidDisclosureBtn).toHaveAttribute('aria-expanded', 'true');

    // Verify simulated HID interface table
    const hidCard = page.locator('[data-slot="card"]', {
      hasText: 'Windows HID Interface Discovery',
    });
    await expect(hidCard.getByRole('cell', { name: '0x0001' })).toBeVisible();
    await expect(hidCard.getByRole('cell', { name: '0x0002' })).toBeVisible();
    await expect(
      hidCard.getByRole('cell', { name: 'Razer Protocol Feature Report Channel (Active)' }),
    ).toBeVisible();

    // Flash Esports 1000Hz Preset
    await page.getByRole('button', { name: 'Flash Esports 1000Hz Preset' }).click();
    await expect(page.getByRole('status')).toContainText(
      'Flashed preset "Esports FPS (1000 Hz / 800 DPI)" to hardware.',
    );
    await expect(page.locator('header')).toContainText('800');
    await expect(page.locator('header')).toContainText('1000 Hz');

    // Export Profile JSON download check
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export Profile JSON' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('deathadder-v2x-PM2525H22401033.json');

    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();
    if (downloadPath) {
      const exported = JSON.parse(await fs.readFile(downloadPath, 'utf8')) as {
        version: number;
        device: string;
        pollingRate: number;
        activeStageIndex: number;
        stages: Array<{ x: number; y: number }>;
        idleTimeSec: number;
        lowBatteryThresholdPercent: number;
      };
      expect(exported.version).toBe(1);
      expect(exported.device).toBe('Razer DeathAdder V2 X HyperSpeed (1532:009C)');
      expect(exported.pollingRate).toBe(1000);
      expect(exported.activeStageIndex).toBe(2);
      expect(exported.stages).toEqual([
        { x: 400, y: 400 },
        { x: 800, y: 800 },
        { x: 1600, y: 1600 },
        { x: 3200, y: 3200 },
      ]);
      expect(exported.idleTimeSec).toBe(600);
      expect(exported.lowBatteryThresholdPercent).toBe(10);
    }

    // Verify Live 90-Byte Razer HID Packet Inspector rows
    const inspectorDisclosureBtn = page.getByRole('button', {
      name: /Live 90-Byte Razer HID Packet Inspector/i,
    });
    await expect(inspectorDisclosureBtn).toHaveAttribute('aria-expanded', 'false');
    await inspectorDisclosureBtn.click();
    await expect(inspectorDisclosureBtn).toHaveAttribute('aria-expanded', 'true');

    const traceCard = page.locator('[data-slot="card"]', {
      hasText: 'Live 90-Byte Razer HID Packet Inspector',
    });
    const traceRows = traceCard.locator('tbody tr');
    await expect(traceRows.first()).toBeVisible();
    expect(await traceRows.count()).toBeGreaterThan(5);
    await expect(traceRows.first()).toContainText('SUCCESS');
    await expect(traceCard.locator('tbody')).toContainText('Set Polling Rate');
  });

  test('Responsive Desktop (1280x800) and Mobile (390x844): zero horizontal overflow and zero header/aside overlap', async ({
    page,
  }) => {
    const viewports = [
      { name: 'desktop', width: 1280, height: 800 },
      { name: 'mobile', width: 390, height: 844 },
    ] as const;

    const tabs = ['Customize', 'Performance', 'Power', 'Profiles & HID Lab'] as const;

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await bootIntoDemoSimulator(page);

      for (const tabLabel of tabs) {
        await page.getByRole('button', { name: tabLabel }).click();
        await page.evaluate(() => window.scrollTo(0, 0));

        const layout = await auditViewportLayout(page);
        expect(
          layout.scrollWidth,
          `${vp.name} (${vp.width}x${vp.height}) [${tabLabel}] horizontal overflow`,
        ).toBeLessThanOrEqual(layout.innerWidth);
        expect(
          layout.headerAsideOverlapPx,
          `${vp.name} (${vp.width}x${vp.height}) [${tabLabel}] <header>/<aside> bounding-box overlap`,
        ).toBe(0);
        expect(
          layout.headerMainOverlapPx,
          `${vp.name} (${vp.width}x${vp.height}) [${tabLabel}] <header>/<main> bounding-box overlap`,
        ).toBe(0);
        expect(
          layout.clippedHeaderElements,
          `${vp.name} (${vp.width}x${vp.height}) [${tabLabel}] header text occlusion/clipping`,
        ).toEqual([]);
      }
    }
  });
});
