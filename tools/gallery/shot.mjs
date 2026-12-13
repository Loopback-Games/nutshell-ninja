// Dev-only: screenshot the enemy gallery. Start `vite --port 5199` first (or set GALLERY_URL).
//   node tools/gallery/shot.mjs <out.png> "enemy=hornet&state=hover&angle=0" [width height]
import { chromium } from 'playwright';
const [, , out, query, w = '900', h = '700'] = process.argv;
const browser = await chromium.launch({
  args: ['--use-angle=vulkan', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({
  viewport: { width: +w, height: +h },
  deviceScaleFactor: 1,
});
page.on('console', (m) => {
  if (m.type() === 'error') console.error(m.text());
});
page.on('pageerror', (e) => console.error(e.message));
const base = process.env.GALLERY_URL ?? 'http://localhost:5199/tools/gallery/';
await page.goto(`${base}?${query}`);
await page.waitForSelector('body[data-ready="1"]', { timeout: 30000 });
await page.screenshot({ path: out });
await browser.close();
