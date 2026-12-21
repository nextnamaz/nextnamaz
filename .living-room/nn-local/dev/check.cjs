// Dev only. Usage: node check.cjs <app-id> <port> <out-dir>
// Serves nothing itself: start `python3 -m http.server <port>` in nn-local first.
// Opens the app as the Pi's 1024x600 touchscreen, screenshots it, then
// unmounts and mounts it twice to make sure cleanup works, and lists errors.
const path = require('path');
const { chromium } = require(path.join(__dirname, '../../../node_modules/playwright'));
const [id, port = '8600', out = '.'] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch({ executablePath: '/home/atom/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await (await browser.newContext({ viewport: { width: 1024, height: 600 }, hasTouch: true })).newPage();
  const problems = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(`http://127.0.0.1:${port}/dev/harness.html?app=${id}`);
  await page.waitForTimeout(1500);
  const h = await page.evaluate(() => ({ mounted: __harness.mounted, error: __harness.error }));
  console.log('mounted:', h.mounted, h.error ? 'error: ' + h.error : '');
  await page.screenshot({ path: path.join(out, `${id}-start.png`) });
  for (let i = 0; i < 2; i++) {
    await page.evaluate(() => __harness.unmount());
    await page.waitForTimeout(200);
    await page.evaluate(() => __harness.mount());
    await page.waitForTimeout(400);
  }
  await page.evaluate(() => __harness.unmount());
  const left = await page.evaluate(() => __harness.left);
  console.log('elements left after unmount:', left);
  console.log('errors:', problems.length ? problems : 'none');
  await browser.close();
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
