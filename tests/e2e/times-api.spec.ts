import { expect, test } from '@playwright/test';
import { configuredScreen, saveSettings } from './helpers';

const PRAYERS = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'] as const;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

interface TimesBody {
  times: Record<(typeof PRAYERS)[number], string>;
}

/** "HH:MM" one minute later. */
function minuteAfter(time: string): string {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  const total = (hours * 60 + minutes + 1) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * /api/screens/<id>/times is what a desktop client (the GNOME extension) reads
 * instead of the TV page. It has to give the same times the TV shows, and it
 * must keep the screen's id as secret as /tv/<id> does.
 */
test.describe('the times API for desktop clients', () => {
  test("gives a screen's times as JSON, the same ones its TV shows", async ({ page, request }) => {
    const id = await configuredScreen(page);

    const res = await request.get(`/api/screens/${id}/times`);
    expect(res.status()).toBe(200);
    expect(res.headers()['cache-control']).toContain('no-store');
    expect(res.headers()['x-robots-tag']).toContain('noindex');

    const { times } = (await res.json()) as TimesBody;
    expect(Object.keys(times).sort()).toEqual([...PRAYERS].sort());
    for (const prayer of PRAYERS) {
      expect([prayer, times[prayer]]).toEqual([prayer, expect.stringMatching(HHMM)]);
    }

    await page.goto(`/tv/${id}`);
    for (const prayer of ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const) {
      await expect(page.getByText(times[prayer]).first(), `${prayer} on the TV`).toBeVisible();
    }
  });

  test("carries the mosque's fixed time, as the TV does", async ({ page, request }) => {
    const id = await configuredScreen(page);
    await page.goto(`/s/${id}`);

    const dhuhr = page.getByRole('button', { name: /^Dhuhr/ });
    await dhuhr.click();
    await page.getByRole('radio', { name: 'Fixed' }).click();
    const hour = page.getByRole('combobox', { name: 'Fixed time for Dhuhr, hour' });
    const minutes = page.getByRole('combobox', { name: 'Fixed time for Dhuhr, minutes' });
    const fixed = minuteAfter(`${await hour.inputValue()}:${await minutes.inputValue()}`);
    const [fixedHour = '', fixedMinutes = ''] = fixed.split(':');
    await hour.selectOption(fixedHour);
    await minutes.selectOption(fixedMinutes);
    await saveSettings(page);

    const res = await request.get(`/api/screens/${id}/times`);
    expect(((await res.json()) as TimesBody).times.dhuhr).toBe(fixed);
  });

  test('answers 404 for an id that is no screen, malformed or not', async ({ request }) => {
    for (const id of ['00000000-0000-4000-8000-000000000000', 'not-a-screen']) {
      const res = await request.get(`/api/screens/${id}/times`);
      expect(res.status(), id).toBe(404);
      expect(await res.json(), id).toEqual({ error: 'No such screen' });
    }
  });
});
