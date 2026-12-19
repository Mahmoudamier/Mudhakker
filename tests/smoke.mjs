// Exploratory visual smoke test: launches the built app and captures every screen.
// Usage: node tests/smoke.mjs
import { _electron as electron } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.join(root, 'tests', 'screenshots');
fs.mkdirSync(shots, { recursive: true });
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mudhakker-smoke-'));

const logs = [];
const app = await electron.launch({
  args: ['.'],
  cwd: root,
  env: { ...process.env, MUDHAKKER_TEST: '1', MUDHAKKER_DATA_DIR: dataDir },
});

app.process().stdout?.on('data', (d) => logs.push(`[main:out] ${d}`));
app.process().stderr?.on('data', (d) => logs.push(`[main:err] ${d}`));

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function getPage(match) {
  for (let i = 0; i < 60; i += 1) {
    for (const win of app.windows()) {
      if (win.url().includes(match)) return win;
    }
    await wait(250);
  }
  throw new Error(`Window not found: ${match}`);
}

const page = await getPage('index.html');
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') logs.push(`[renderer:${m.type()}] ${m.text()}`);
});
page.on('pageerror', (e) => logs.push(`[renderer:pageerror] ${e.message}`));

await page.waitForSelector('.app-frame', { timeout: 15000 });
await wait(900);
await page.screenshot({ path: path.join(shots, '01-home.png') });

const clickNav = async (label) => {
  await page.locator('.nav-item', { hasText: label }).click();
  await wait(650);
};

await clickNav('الأذكار');
await page.screenshot({ path: path.join(shots, '02-library.png') });
await page.screenshot({ path: path.join(shots, '02-library-full.png'), fullPage: false });

// scroll a bit to see more cards
await page.locator('.page-scroll').evaluate((el) => el.scrollTo({ top: 520 }));
await wait(400);
await page.screenshot({ path: path.join(shots, '03-library-scrolled.png') });

await clickNav('الويدجت');
await wait(500);
await page.screenshot({ path: path.join(shots, '04-widget.png') });
await page.locator('.page-scroll').evaluate((el) => el.scrollTo({ top: 640 }));
await wait(400);
await page.screenshot({ path: path.join(shots, '05-widget-scrolled.png') });
await page.locator('.page-scroll').evaluate((el) => el.scrollTo({ top: 1500 }));
await wait(400);
await page.screenshot({ path: path.join(shots, '06-widget-scrolled2.png') });

await clickNav('الإعدادات');
await page.screenshot({ path: path.join(shots, '07-settings-general.png') });
await page.locator('.tab', { hasText: 'الإشعارات' }).click();
await wait(600);
await page.screenshot({ path: path.join(shots, '08-settings-notifications.png') });
await page.locator('.page-scroll').evaluate((el) => el.scrollTo({ top: 760 }));
await wait(400);
await page.screenshot({ path: path.join(shots, '09-settings-notifications-2.png') });
await page.locator('.page-scroll').evaluate((el) => el.scrollTo({ top: 1560 }));
await wait(400);
await page.screenshot({ path: path.join(shots, '10-settings-notifications-3.png') });
await page.locator('.page-scroll').evaluate((el) => el.scrollTo({ top: 2500 }));
await wait(400);
await page.screenshot({ path: path.join(shots, '11-settings-notifications-4.png') });

await page.locator('.page-scroll').evaluate((el) => el.scrollTo({ top: 0 }));
await page.locator('.tab', { hasText: 'المظهر' }).click();
await wait(700);
await page.screenshot({ path: path.join(shots, '12-settings-appearance.png') });
await page.locator('.page-scroll').evaluate((el) => el.scrollTo({ top: 620 }));
await wait(400);
await page.screenshot({ path: path.join(shots, '13-settings-appearance-2.png') });

await page.locator('.tab', { hasText: 'البيانات' }).click();
await wait(600);
await page.screenshot({ path: path.join(shots, '14-settings-data.png') });
await page.locator('.page-scroll').evaluate((el) => el.scrollTo({ top: 600 }));
await wait(400);
await page.screenshot({ path: path.join(shots, '15-settings-data-2.png') });

// Widget overlay screenshot
const widget = await getPage('widget.html');
await wait(500);
await widget.screenshot({ path: path.join(shots, '16-widget-overlay.png'), omitBackground: true });

// Trigger a real desktop notification and capture the overlay window
await page.evaluate(() => window.mudhakker.testNotification());
const overlay = await getPage('notification.html');
await wait(900);
await overlay.screenshot({ path: path.join(shots, '17-notification-overlay.png'), omitBackground: true });

const info = await app.evaluate(({ BrowserWindow, screen }) => ({
  windows: BrowserWindow.getAllWindows().map((w) => ({
    title: w.getTitle(),
    bounds: w.getBounds(),
    visible: w.isVisible(),
    focusable: w.isFocusable(),
    alwaysOnTop: w.isAlwaysOnTop(),
  })),
  displays: screen.getAllDisplays().map((d) => ({ size: d.size, workArea: d.workArea, scale: d.scaleFactor })),
}));
console.log(JSON.stringify(info, null, 2));
console.log('--- logs ---');
console.log(logs.join('\n') || '(no warnings/errors)');

await app.close();
fs.rmSync(dataDir, { recursive: true, force: true });
