import { expect, test } from '@playwright/test';
import { configuredScreen, saveSettings } from './helpers';
import { serviceClient } from './db';

test.describe('Islamic calendar', () => {
  test('is off on a new screen, and once switched on takes its turn on the TV', async ({ page }) => {
    test.slow();
    const id = await configuredScreen(page);

    await page.goto(`/s/${id}`);
    await page.getByRole('button', { name: 'Announcements' }).click();
    const toggle = page.getByLabel('Show the Islamic calendar');
    await expect(toggle).not.toBeChecked();
    await toggle.click();
    await page.getByLabel('Islamic dates').click();
    await page.getByRole('option', { name: 'One day later' }).click();
    await saveSettings(page);
    await page.screenshot({ path: 'test-results/calendar-settings.png', fullPage: true });

    // Saved, and read back as saved.
    await page.reload();
    await page.getByRole('button', { name: 'Announcements' }).click();
    await expect(page.getByLabel('Show the Islamic calendar')).toBeChecked();
    await expect(page.getByLabel('Islamic dates')).toHaveText('One day later');

    const db = serviceClient();
    if (!db) {
      test.skip(true, 'needs Supabase env');
      return;
    }
    const { data } = await db.from('screens').select('display_config').eq('id', id).single();
    const config = data?.display_config as { announcements: Record<string, unknown>; calendar: unknown };
    expect(config.calendar).toEqual({ enabled: true, offset: 1 });
    // Shorten the wait to the minimum so the TV reaches the slideshow quickly,
    // and split the screen: the calendar should take all of it regardless.
    await db
      .from('screens')
      .update({
        display_config: { ...config, announcements: { ...config.announcements, layout: 'split', intervalMin: 1, showSeconds: 8 } },
      })
      .eq('id', id);

    await page.goto(`/tv/${id}`);
    const calendar = page.locator('[data-slide="islamic-calendar"]');
    await expect(calendar).toBeVisible({ timeout: 90_000 });
    await expect(calendar.locator('[data-day]')).toHaveCount(35);
    const box = await calendar.boundingBox();
    const viewport = page.viewportSize();
    expect(box?.width).toBe(viewport?.width);
    expect(box?.height).toBe(viewport?.height);
    await page.screenshot({ path: 'test-results/calendar-tv.png' });
    // Then the prayer times come back.
    await expect(calendar).toHaveCount(0, { timeout: 20_000 });
  });
});
