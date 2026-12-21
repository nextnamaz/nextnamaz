// Turns apps/covers/<id>.svg into apps/covers/<id>.jpg (480x360, quick for the
// Pi to draw) and writes apps/covers/index.json with the ids that have one.
// Run from anywhere: node pi-local/render-covers.cjs
const path = require('path');
const fs = require('fs');
const { chromium } = require(path.join(__dirname, '../node_modules/playwright'));
const dir = path.join(__dirname, 'nn-local/apps/covers');
(async () => {
  const ids = fs.readdirSync(dir).filter((f) => f.endsWith('.svg')).map((f) => f.slice(0, -4)).sort();
  const browser = await chromium.launch({ executablePath: '/home/atom/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome' });
  const page = await browser.newPage({ viewport: { width: 480, height: 360 } });
  const done = [];
  for (const id of ids) {
    const svgPath = path.join(dir, `${id}.svg`);
    const jpg = path.join(dir, `${id}.jpg`);
    if (fs.existsSync(jpg) && fs.statSync(jpg).mtimeMs > fs.statSync(svgPath).mtimeMs) { done.push(id); continue; }
    await page.setContent(`<html><body style="margin:0;background:#000"><img id="c" src="file://${svgPath}" width="480" height="360" style="display:block"></body></html>`);
    const ok = await page.evaluate(() => new Promise((res) => {
      const img = document.getElementById('c');
      if (img.complete) return res(img.naturalWidth > 0);
      img.onload = () => res(img.naturalWidth > 0);
      img.onerror = () => res(false);
    }));
    if (!ok) { console.log(`skip ${id}: the SVG doesn't load`); continue; }
    await page.screenshot({ path: jpg, type: 'jpeg', quality: 84 });
    done.push(id);
  }
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify(done));
  console.log(`covers: ${done.join(' ') || '(none)'}`);
  await browser.close();
})();
