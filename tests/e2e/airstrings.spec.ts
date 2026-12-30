import { expect, test } from '@playwright/test';

test.describe('AirStrings Checkpoint 2 E2E', () => {
  test('loads Virtual Harp by default with zero unexpected console errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/play/harp');
    await expect(page.getByText('AirStrings').first()).toBeVisible();
    await expect(page.getByTestId('instrument-harp')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('instrument-stage')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('full Virtual Harp pointer sweep triggers all 8 strings and reverse sweep triggers 8 more', async ({
    page,
  }) => {
    await page.goto('/play/harp');
    await page.getByRole('button', { name: 'Try with Mouse' }).click();
    await page.keyboard.press('d');

    const pluckCount = page.getByTestId('diag-pluck-count');
    await expect(pluckCount).toHaveText('0');

    const stage = page.getByTestId('instrument-stage');
    const box = await stage.boundingBox();
    const midY = box!.y + box!.height * 0.5;

    // Sweep left -> right across all 8 harp strings
    await page.mouse.move(box!.x + box!.width * 0.04, midY);
    await page.mouse.move(box!.x + box!.width * 0.96, midY, { steps: 10 });
    await expect(pluckCount).toHaveText('8');

    // Sweep right -> left back across all 8 harp strings
    await page.mouse.move(box!.x + box!.width * 0.04, midY, { steps: 10 });
    await expect(pluckCount).toHaveText('16');
  });

  test('switching between Single String and Virtual Harp updates string count and clears unwanted triggers', async ({
    page,
  }) => {
    await page.goto('/play/harp');
    await page.getByRole('button', { name: 'Try with Mouse' }).click();
    await page.keyboard.press('d');

    await page.getByTestId('instrument-single').click();
    await expect(page.getByLabel('Developer diagnostics')).toContainText('Single String (1)');

    const stage = page.getByTestId('instrument-stage');
    const box = await stage.boundingBox();
    const midY = box!.y + box!.height * 0.5;
    await page.mouse.move(box!.x + box!.width * 0.3, midY);
    await page.mouse.move(box!.x + box!.width * 0.7, midY, { steps: 6 });
    await expect(page.getByTestId('diag-pluck-count')).toHaveText('1');

    await page.getByTestId('instrument-harp').click();
    await page.getByTestId('string-count-select').selectOption('12');
    await expect(page.getByLabel('Developer diagnostics')).toContainText('Virtual Harp (12)');
  });

  test('Custom Studio creates, plays, edits, undoes, redoes, and saves strings locally', async ({
    page,
  }) => {
    await page.goto('/play/harp');
    await page.getByTestId('instrument-custom').click();
    await page.keyboard.press('d');

    const stage = page.getByTestId('instrument-stage');
    const box = await stage.boundingBox();

    // Drag to create two diagonal strings
    await page.mouse.move(box!.x + box!.width * 0.3, box!.y + box!.height * 0.3);
    await page.mouse.down();
    await page.mouse.move(box!.x + box!.width * 0.5, box!.y + box!.height * 0.7, { steps: 6 });
    await page.mouse.up();

    await page.mouse.move(box!.x + box!.width * 0.6, box!.y + box!.height * 0.25);
    await page.mouse.down();
    await page.mouse.move(box!.x + box!.width * 0.75, box!.y + box!.height * 0.75, { steps: 6 });
    await page.mouse.up();

    await expect(page.getByLabel('Developer diagnostics')).toContainText('Custom Studio (2)');

    // Short drag rejected
    await page.mouse.move(box!.x + box!.width * 0.5, box!.y + box!.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box!.x + box!.width * 0.51, box!.y + box!.height * 0.5);
    await page.mouse.up();
    await expect(page.getByLabel('Developer diagnostics')).toContainText('Custom Studio (2)');

    // Undo / Redo
    await page.getByTestId('undo-button').click();
    await expect(page.getByLabel('Developer diagnostics')).toContainText('Custom Studio (1)');
    await page.getByTestId('redo-button').click();
    await expect(page.getByLabel('Developer diagnostics')).toContainText('Custom Studio (2)');

    // Switch to Play mode and sweep across both custom strings (zero notes emitted during create!)
    await expect(page.getByTestId('diag-pluck-count')).toHaveText('0');
    await page.getByTestId('studio-mode-play').click();
    await page.mouse.move(box!.x + box!.width * 0.2, box!.y + box!.height * 0.5);
    await page.mouse.move(box!.x + box!.width * 0.88, box!.y + box!.height * 0.5, { steps: 10 });
    await expect(page.getByTestId('diag-pluck-count')).toHaveText('2');

    // Edit mode: select first string and delete via properties inspector
    await page.getByTestId('studio-mode-edit').click();
    await page.mouse.click(box!.x + box!.width * 0.4, box!.y + box!.height * 0.5);
    await expect(page.getByTestId('string-properties-panel')).toBeVisible();
    await page.getByTestId('prop-delete-button').click();
    await expect(page.getByLabel('Developer diagnostics')).toContainText('Custom Studio (1)');

    // Save locally, wait for IndexedDB commit (Save* -> Save), and verify after reload
    await page.getByTestId('studio-save-button').click();
    await expect(page.getByTestId('studio-save-button')).toHaveText('Save');
    await page.reload();
    await page.getByTestId('instrument-custom').click();
    await page.getByTestId('studio-library-button').click();
    await expect(page.getByTestId('studio-library-modal')).toContainText('Untitled Instrument');
  });

  test('settings interactions do not trigger strings and preferences persist after reload', async ({
    page,
  }) => {
    await page.goto('/play/harp');
    await page.getByRole('button', { name: 'Try with Mouse' }).click();
    await page.keyboard.press('d');

    await page.getByTestId('string-count-select').selectOption('12');
    await page.getByTestId('scale-select').selectOption('natural-minor');
    await page.getByTestId('root-select').selectOption('D');

    await page.getByRole('button', { name: 'Toggle settings' }).click();
    const panel = page.getByTestId('settings-panel');
    await expect(panel).toBeVisible();
    await panel.getByText('Note Labels').click();
    await expect(page.getByTestId('diag-pluck-count')).toHaveText('0');

    // Reload and verify persisted settings restored without auto-starting camera
    await page.reload();
    await expect(page.getByTestId('string-count-select')).toHaveValue('12');
    await expect(page.getByTestId('scale-select')).toHaveValue('natural-minor');
    await expect(page.getByTestId('root-select')).toHaveValue('D');
  });

  test('mute, silence, and camera denial recovery work cleanly', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          getUserMedia: async () => {
            throw new DOMException('Permission denied', 'NotAllowedError');
          },
        },
      });
    });

    await page.goto('/play/harp');
    await page.getByRole('button', { name: 'Start Camera' }).first().click();
    await expect(page.getByTestId('camera-error-banner')).toBeVisible();

    const muteBtn = page.getByTestId('mute-button');
    await muteBtn.click();
    await expect(muteBtn).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('silence-button').click();

    await page.keyboard.press('d');
    const stage = page.getByTestId('instrument-stage');
    const box = await stage.boundingBox();
    const midY = box!.y + box!.height * 0.5;
    await page.mouse.move(box!.x + box!.width * 0.05, midY);
    await page.mouse.move(box!.x + box!.width * 0.95, midY, { steps: 8 });
    await expect(page.getByTestId('diag-pluck-count')).toHaveText('8');
  });

  test('narrow viewport displays spacing recommendation for 16 strings', async ({ page }) => {
    await page.setViewportSize({ width: 480, height: 720 });
    await page.goto('/play/harp');
    await page.getByTestId('string-count-select').selectOption('16');
    await expect(page.getByTestId('narrow-spacing-warning')).toBeVisible();
  });

  test('Harmonium plays via physical keyboard, updates Sargam tonic, toggles stops/drones, and handles absent lid sensor', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/play/harp');
    await page.getByTestId('instrument-harmonium').click();
    await expect(page.getByTestId('harmonium-view')).toBeVisible();

    // Physical keyboard KeyA (C4) and KeyG (G4) press corresponding visual keys
    await page.keyboard.down('KeyA');
    await page.keyboard.down('KeyG');
    await expect(page.getByTestId('harmonium-key-60')).toHaveAttribute('data-pressed', 'true');
    await expect(page.getByTestId('harmonium-key-67')).toHaveAttribute('data-pressed', 'true');
    await page.keyboard.up('KeyA');
    await page.keyboard.up('KeyG');
    await expect(page.getByTestId('harmonium-key-60')).toHaveAttribute('data-pressed', 'false');

    // Tonic change updates Sargam label (D4 becomes Sa)
    await page.getByTestId('harmonium-tonic-select').selectOption('62');
    await expect(page.getByTestId('key-sargam-62')).toContainText('Sa');

    // Disable all registers -> warning shown
    await page.getByTestId('stop-bass').click();
    await page.getByTestId('stop-male').click();
    await expect(page.getByTestId('all-registers-disabled-warning')).toBeVisible();
    await page.getByTestId('stop-male').click();

    // Physical lid mode reports honest unavailability in browser
    await page.getByTestId('bellows-mode-physical-lid').click();
    await expect(page.getByTestId('physical-lid-notice')).toBeVisible();
    await expect(page.getByTestId('physical-lid-notice')).toContainText('unavailable');

    expect(errors).toEqual([]);
  });
});
