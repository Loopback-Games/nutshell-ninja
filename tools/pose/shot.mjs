// Dev-only: screenshot the pose sheet. Start `vite --port 5199` first (or set POSE_URL).
//   node tools/pose/shot.mjs <out.png> "clip=slash&from=0&to=6.6&n=24"
import { chromium } from 'playwright';
const [, , out, query] = process.argv;
const browser = await chromium.launch({
  args: ['--use-angle=vulkan', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({
  viewport: { width: 1600, height: 1200 },
  deviceScaleFactor: 1,
});
page.on('console', (m) => {
  if (m.type() === 'error') console.error(m.text());
});
page.on('pageerror', (e) => console.error(e.message));
const base = process.env.POSE_URL ?? 'http://localhost:5199/tools/pose/';
await page.goto(`${base}?${query}`);
await page.waitForSelector('body[data-ready="1"]', { timeout: 30000 });
await page.locator('#c').screenshot({ path: out });
await browser.close();
