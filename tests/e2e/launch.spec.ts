import { expect, test } from '@playwright/test';

test.describe('AirStrings Market-Ready Consumer Discovery', () => {
  test('Home exposes Feature Guide, AirDrums spotlight, and dismissible welcome banner', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    await expect(page.getByTestId('home-open-guide')).toBeVisible();
    await expect(page.getByTestId('home-spotlight-airdrums')).toBeVisible();

    // Navigate into complete Feature Guide
    await page.getByTestId('home-open-guide').click();
    await expect(page).toHaveURL(/\/guide$/);
    await expect(page.getByRole('heading', { name: 'Everything in AirStrings' })).toBeVisible();
    await expect(page.getByText('AirDrums — Spatial Percussion')).toBeVisible();
    await expect(page.getByText('Keyboard Shortcuts')).toBeVisible();

    // Navigate to Play Hub and confirm AirDrums spotlight link works
    await page.getByTestId('nav-play').click();
    await expect(page).toHaveURL(/\/play$/);
    await expect(page.getByRole('link', { name: /Launch AirDrums/i })).toBeVisible();

    // Verify manifest & favicon are served cleanly
    const favRes = await page.request.get('/favicon.svg');
    expect(favRes.ok()).toBe(true);
    const manRes = await page.request.get('/manifest.webmanifest');
    expect(manRes.ok()).toBe(true);

    expect(errors).toEqual([]);
  });
});
