import { expect, test } from '@playwright/test';

test.describe('AirStrings Checkpoint 7 — AirDrums Spatial Percussion Studio', () => {
  test('navigates from Drum Kit to AirDrums, dismisses onboarding, switches tabs and presets cleanly', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/play/drums');
    await expect(page.getByRole('link', { name: /AirDrums/i })).toBeVisible();
    await page.getByRole('link', { name: /AirDrums/i }).click();

    await expect(page).toHaveURL(/\/play\/drums\/air$/);
    await expect(page.getByTestId('airdrums-workspace')).toBeVisible();
    await expect(page.getByTestId('airdrums-onboarding')).toBeVisible();

    // Continue with keyboard dismisses onboarding
    await page.getByTestId('onboard-keyboard').click();
    await expect(page.getByTestId('airdrums-onboarding')).toHaveCount(0);

    // Preset selector switches to beginner 4-pad layout
    await page.getByTestId('airdrums-preset-select').selectOption('beginner');

    // Kick pad & Spacebar trigger cleanly
    await page.getByTestId('airdrums-kick-pad').dispatchEvent('pointerdown');
    await page.keyboard.press('Space');
    await page.keyboard.press('KeyF'); // Snare

    // Switch through all 4 tabs
    await page.getByTestId('airdrums-tab-learn').click();
    await expect(page.getByTestId('ghost-drummer-panel')).toBeVisible();
    await page.getByTestId('ghost-start-btn').click();
    await expect(page.getByTestId('ghost-start-btn')).toContainText('Stop Guide');
    await page.getByTestId('ghost-start-btn').click();

    await page.getByTestId('airdrums-tab-calibrate').click();
    await expect(page.getByTestId('airdrums-calibration-wizard')).toBeVisible();
    await page.getByTestId('cal-next-btn').click();
    await expect(page.getByTestId('cal-sample-left')).toBeVisible();
    await expect(page.getByTestId('cal-sample-right')).toBeVisible();

    await page.getByTestId('airdrums-tab-customize').click();
    await expect(page.getByTestId('airdrums-customize-panel')).toBeVisible();

    await page.getByTestId('airdrums-tab-play').click();

    // Settings drawer & Diagnostics HUD
    await page.getByTestId('airdrums-settings-btn').click();
    await expect(page.getByText('AirDrums Settings')).toBeVisible();
    await page.getByRole('button', { name: 'Toggle diagnostics' }).click();
    await expect(page.getByTestId('airdrums-diagnostics')).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('remains playable when camera permission is denied or unavailable', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          getUserMedia: async () => {
            const err = new Error('Permission denied');
            err.name = 'NotAllowedError';
            throw err;
          },
        },
      });
    });

    await page.goto('/play/drums/air');
    await page.getByRole('button', { name: 'Start Camera' }).click();
    // Friendly error notice appears and kit stays interactive
    await expect(page.getByTestId('airdrums-workspace')).toContainText(/permission|denied|camera/i);
    await expect(page.getByTestId('airdrums-canvas')).toBeVisible();
    await page.getByTestId('airdrums-kick-pad').dispatchEvent('pointerdown');
  });

  test('switches Air / Surface / Precision modes, opens Strike Inspector, and handles mic denial gracefully', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));

    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          getUserMedia: async () => {
            const err = new Error('Mic denied');
            err.name = 'NotAllowedError';
            throw err;
          },
        },
      });
    });

    await page.goto('/play/drums/air');
    await page.getByTestId('onboard-keyboard').click();
    await page.getByTestId('airdrums-preset-select').selectOption('starter');

    // Mode switcher: Surface shows Mic toggle; denial falls back cleanly
    await page.getByTestId('airdrums-mode-surface').click();
    await expect(page.getByTestId('airdrums-mic-toggle')).toBeVisible();
    await page.getByTestId('airdrums-mic-toggle').click();
    await expect(page.getByTestId('airdrums-workspace')).toContainText(/microphone|denied|air mode/i);

    // Precision mode hides Mic toggle
    await page.getByTestId('airdrums-mode-precision').click();
    await expect(page.getByTestId('airdrums-mic-toggle')).toHaveCount(0);

    // Strike Inspector drawer opens and exposes Export JSON
    await page.getByTestId('airdrums-inspector-btn').click();
    await expect(page.getByTestId('strike-inspector-panel')).toBeVisible();
    await expect(page.getByTestId('inspector-export-json')).toBeVisible();

    expect(errors).toEqual([]);
  });
});
