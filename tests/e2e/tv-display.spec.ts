import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { configuredScreen, saveSettings } from './helpers';

/**
 * Wave the mouse until the Settings button appears, then click it. One short
 * move shows nothing by design, and the listener is only attached on
 * hydration, so keep waving until it lands.
 */
async function openOverlay(page: Page): Promise<void> {
  const button = page.getByRole('button', { name: 'Settings', exact: true });
  await expect(async () => {
    for (let i = 0; i < 10; i++) {
      await page.mouse.move(300 + (i % 2) * 200, 400);
      await page.waitForTimeout(80);
    }
    await expect(button).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 20_000 });
  await button.click();
}

test.describe('TV display', () => {
  test('a single nudge of the mouse shows nothing', async ({ page }) => {
    const id = await configuredScreen(page);
    await page.goto(`/tv/${id}`);
    await expect(page.getByText(/fajr/i).first()).toBeVisible();
    await page.waitForTimeout(1_000);
    await page.mouse.move(400, 400);
    await page.mouse.move(460, 400);
    await page.waitForTimeout(800);
    await expect(page.getByRole('button', { name: 'Settings', exact: true })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Screen settings' })).toHaveCount(0);
  });

  test('shows every prayer with a time', async ({ page }) => {
    const id = await configuredScreen(page);
    await page.goto(`/tv/${id}`);

    for (const prayer of ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']) {
      await expect(page.getByText(new RegExp(prayer, 'i')).first()).toBeVisible();
    }
    // Times render as HH:MM, never as an empty slot or "undefined".
    await expect(page.locator('body')).not.toContainText('undefined');
    await expect(page.locator('body')).toContainText(/\d{2}:\d{2}/);
  });

  test('the settings overlay opens on activity, links to settings, and auto-hides', async ({ page }) => {
    const id = await configuredScreen(page);
    await page.goto(`/tv/${id}`);

    const overlay = page.getByRole('heading', { name: 'Screen settings' });
    await openOverlay(page);
    await expect(overlay).toBeVisible();

    // The shortened address is a real link a TV remote can activate.
    const link = page.getByRole('link', { name: new RegExp(`/s/${id.slice(0, 8)}`) });
    await expect(link).toHaveAttribute('href', new RegExp(`/s/${id}$`));

    // It clears itself so the prayer times are not covered indefinitely.
    await expect(overlay).toBeHidden({ timeout: 20_000 });
  });

  test('the overlay link opens the settings for this screen', async ({ page }) => {
    const id = await configuredScreen(page);
    await page.goto(`/tv/${id}`);

    const link = page.getByRole('link', { name: new RegExp(`/s/${id.slice(0, 8)}`) });
    await openOverlay(page);

    await link.click();
    await page.waitForURL(`**/s/${id}`);
    await expect(page.getByRole('heading', { name: 'Screen settings' })).toBeVisible();
  });

  test('on a touchscreen, a held finger opens the settings and a tap does not', async ({ page }) => {
    const id = await configuredScreen(page);
    await page.goto(`/tv/${id}`);
    await expect(page.getByText(/fajr/i).first()).toBeVisible();
    // Listeners attach on hydration; wait for the display's own clock to tick.
    await page.waitForTimeout(1_000);
    const overlay = page.getByRole('heading', { name: 'Screen settings' });
    const touch = (type: string) =>
      page.evaluate((t) => {
        window.dispatchEvent(
          new PointerEvent(t, { pointerType: 'touch', pointerId: 7, isPrimary: true, clientX: 400, clientY: 300 })
        );
      }, type);

    // A tap: down and straight up.
    await touch('pointerdown');
    await page.waitForTimeout(150);
    await touch('pointerup');
    await page.waitForTimeout(1_500);
    await expect(overlay).toHaveCount(0);

    // A hold: down, and a second later the popup is up.
    await touch('pointerdown');
    await expect(overlay).toBeVisible({ timeout: 3_000 });
    await touch('pointerup');
  });

  test('rotation turns the display without collapsing it', async ({ page }) => {
    const id = await configuredScreen(page);
    await page.goto(`/s/${id}`);
    await page.getByRole('button', { name: 'Theme' }).click();
    await page.getByLabel('Rotation').click();
    await page.getByRole('option', { name: /rotated right/i }).click();
    await saveSettings(page);

    await page.goto(`/tv/${id}`);
    // The rotated stage swaps its axes: it is as tall as the viewport is wide.
    const stage = page.locator('div[style*="rotate(90deg)"]').first();
    await expect(stage).toBeVisible();
    const box = await stage.boundingBox();
    const viewport = page.viewportSize();
    expect(box).not.toBeNull();
    expect(viewport).not.toBeNull();
    if (box && viewport) {
      // Content still fills the screen rather than rendering blank or clipped.
      expect(box.width).toBeGreaterThan(viewport.width * 0.9);
      expect(box.height).toBeGreaterThan(viewport.height * 0.9);
    }
    await expect(page.getByText(/\d{2}:\d{2}/).first()).toBeVisible();
  });
});
