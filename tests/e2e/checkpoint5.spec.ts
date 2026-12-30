import { expect, test } from '@playwright/test';

test.describe('AirStrings Checkpoint 5 — Riyaz Studio & Full Product', () => {
  test('Home renders cleanly with honest empty progress and zero console errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    await expect(page.getByTestId('home-card-piano')).toBeVisible();
    await expect(page.getByTestId('home-card-harmonium')).toBeVisible();
    await expect(page.getByTestId('home-card-tabla')).toBeVisible();
    await expect(page.getByTestId('home-card-harp')).toBeVisible();
    await expect(page.getByTestId('home-empty-progress')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('activity navigation supports back/forward and graceful 404 handling', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('nav-play').click();
    await expect(page).toHaveURL(/\/play$/);
    await expect(page.getByTestId('play-hub-harmonium')).toBeVisible();

    await page.getByTestId('nav-riyaz').click();
    await expect(page).toHaveURL(/\/riyaz$/);
    await expect(page.getByTestId('riyaz-card-ex-alankar-straight')).toBeVisible();

    await page.getByTestId('nav-progress').click();
    await expect(page).toHaveURL(/\/progress$/);
    await expect(page.getByTestId('progress-empty-state')).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(/\/riyaz$/);
    await page.goForward();
    await expect(page).toHaveURL(/\/progress$/);

    await page.goto('/nonexistent-route-check');
    await expect(page.getByText('Page not found')).toBeVisible();
  });

  test('Add Music validates notation errors, shows honest search unavailable, and persists saved notation', async ({
    page,
  }) => {
    await page.goto('/library');
    await page.getByTestId('library-add-btn').click();
    await expect(page.getByTestId('add-music-modal')).toBeVisible();

    // Unavailable search shows exact required honest message
    await page.getByTestId('add-tab-search').click();
    await page.getByTestId('add-music-search-input').fill('definitely-not-in-local-library-123');
    await expect(page.getByTestId('search-unavailable-notice')).toContainText(
      'Playable arrangement unavailable. Import your notes, MIDI or an authorized recording to continue.',
    );

    // Malformed notation shows structured line/token error
    await page.getByTestId('add-tab-notation').click();
    const ta = page.getByTestId('notation-textarea');
    await ta.fill('title: Broken\nSa InvalidToken Pa');
    await expect(page.getByTestId('notation-errors')).toContainText('Line 2');

    // Valid Sargam paste saves to IndexedDB and opens in Riyaz Studio
    await ta.fill('title: E2E Sargam Study\ntempo: 88\ntonic: C4\nSa Re Ga Ma');
    await page.getByTestId('save-open-riyaz-btn').click();
    await expect(page).toHaveURL(/\/riyaz\/arr-/);
    await expect(page.getByTestId('musical-timeline')).toBeVisible();

    // Reload and verify saved arrangement appears in /library
    await page.goto('/library');
    await expect(page.getByText('E2E Sargam Study')).toBeVisible();
  });

  test('Riyaz Studio supports Wait for Me advancement via keyboard and instrument switching', async ({
    page,
  }) => {
    await page.goto('/riyaz/ex-alankar-straight');
    await expect(page.getByTestId('musical-timeline')).toBeVisible();
    await expect(page.getByTestId('transport-bar')).toBeVisible();

    // Switch to Wait for Me mode
    await page.getByTestId('riyaz-mode-wait-for-me').click();
    await expect(page.getByTestId('wait-for-me-banner')).toContainText('Step 1/');

    // Press KeyA (C4 / Sa) to advance Step 1 -> Step 2
    await page.keyboard.down('KeyA');
    await page.keyboard.up('KeyA');
    await expect(page.getByTestId('wait-for-me-banner')).toContainText('Step 2/');

    // Switch instrument mid-session to Harp
    await page.getByTestId('riyaz-inst-harp').click();
    await expect(page.getByTestId('wait-for-me-banner')).toContainText('Step 2/');

    // Speed preset change
    await page.getByTestId('transport-speed-select').selectOption('0.75');
    await expect(page.getByTestId('transport-speed-select')).toHaveValue('0.75');
  });
});
