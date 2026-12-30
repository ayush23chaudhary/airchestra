import { expect, test } from '@playwright/test';

test.describe('AirStrings Checkpoint 6 — Multi-Instrument Expansion', () => {
  test('Instrument Explorer filters categories, searches, and persists favourites', async ({ page }) => {
    await page.goto('/play');
    await expect(page.getByTestId('play-hub-piano')).toBeVisible();
    await expect(page.getByTestId('play-hub-drums')).toBeVisible();
    await expect(page.getByTestId('play-hub-tabla')).toBeVisible();
    await expect(page.getByTestId('play-hub-kalimba')).toBeVisible();
    await expect(page.getByTestId('play-hub-xylophone')).toBeVisible();
    await expect(page.getByTestId('play-hub-ukulele')).toBeVisible();

    await page.getByTestId('explorer-cat-indian-classical').click();
    await expect(page.getByTestId('play-hub-harmonium')).toBeVisible();
    await expect(page.getByTestId('play-hub-tabla')).toBeVisible();
    await expect(page.getByTestId('play-hub-piano')).toHaveCount(0);

    await page.getByTestId('explorer-cat-all').click();
    await page.getByTestId('fav-toggle-piano').click();
    await page.reload();
    await page.getByTestId('explorer-cat-favourites').click();
    await expect(page.getByTestId('play-hub-piano')).toBeVisible();
  });

  test('Piano plays chords, detects C Major, and handles Space sustain pedal', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/play/piano');
    await expect(page.getByTestId('piano-keyboard')).toBeVisible();

    // Hold C4 (A), E4 (D), G4 (G) -> detects C chord
    await page.keyboard.down('KeyA');
    await page.keyboard.down('KeyD');
    await page.keyboard.down('KeyG');
    await expect(page.getByTestId('piano-detected-chord')).toContainText('C');
    await page.keyboard.up('KeyA');
    await page.keyboard.up('KeyD');
    await page.keyboard.up('KeyG');

    // Space activates sustain pedal
    await page.keyboard.down('Space');
    await expect(page.getByTestId('piano-sustain-indicator')).toContainText('ON');
    await page.keyboard.up('Space');
    await expect(page.getByTestId('piano-sustain-indicator')).toContainText('(Space)');

    expect(errors).toEqual([]);
  });

  test('Drum Kit, Tabla, Kalimba, Xylophone, and Ukulele load and respond cleanly', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));

    // Drums: Open HH -> Closed HH choke increments counter
    await page.goto('/play/drums');
    await expect(page.getByTestId('drum-kit-stage')).toBeVisible();
    await page.keyboard.press('KeyE');
    await page.keyboard.press('KeyD');
    await expect(page.getByTestId('workspace-drums')).toContainText('Chokes: 1');

    // Tabla: switch taal & trigger bol
    await page.goto('/play/tabla');
    await expect(page.getByTestId('tabla-bayan')).toBeVisible();
    await page.getByTestId('tabla-taal-select').selectOption('rupak');
    await page.keyboard.press('KeyJ');
    await expect(page.getByTestId('workspace-tabla')).toContainText('Dha');

    // Kalimba
    await page.goto('/play/kalimba');
    await expect(page.getByTestId('kalimba-tine-8')).toBeVisible();
    await page.getByTestId('kalimba-tine-8').click();

    // Xylophone: switch layout
    await page.goto('/play/xylophone');
    await page.getByTestId('ws-settings-btn').click();
    await page.getByTestId('xylo-layout-15').click();
    await expect(page.getByTestId('xylo-bar-14')).toBeVisible();

    // Ukulele: select G chord & switch to Low-G
    await page.goto('/play/ukulele');
    await page.getByTestId('uku-chord-G').click();
    await expect(page.getByTestId('workspace-ukulele')).toContainText('Chord: G');
    await page.getByTestId('uku-strum-down').click();

    expect(errors).toEqual([]);
  });
});
