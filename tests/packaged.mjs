// Verifies the packaged (electron-builder) build actually runs:
// packaged asar paths, windows, overlay, login-item registry integration, data file.
// Usage: node tests/packaged.mjs <path-to-exe>
import { _electron as electron } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const exePath = path.resolve(process.argv[2] || 'release/build/win-unpacked/Mudhakker.exe');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mudhakker-packaged-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
let failed = 0;
async function step(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  PASS  ${name}`);
  } catch (error) {
    failed += 1;
    results.push({ name, ok: false, error: error?.message || String(error) });
    console.log(`  FAIL  ${name}\n        ${String(error?.stack || error).split('\n').slice(0, 3).join('\n        ')}`);
  }
}

console.log(`Packaged exe: ${exePath}`);
assert.equal(fs.existsSync(exePath), true, 'packaged exe exists');

const env = { ...process.env, MUDHAKKER_TEST: '1', MUDHAKKER_DATA_DIR: dataDir };
delete env.ELECTRON_RUN_AS_NODE;

const app = await electron.launch({ executablePath: exePath, args: [], env, timeout: 60000 });
const ev = (fn, arg) => app.evaluate(fn, arg);
const pageErrors = [];
for (const w of app.windows()) {
  w.on('pageerror', (e) => pageErrors.push(e.message));
}
await wait(2500);

await step('app metadata: packaged, name, version, asar path', async () => {
  const meta = await ev(({ app: a }) => ({
    isPackaged: a.isPackaged,
    name: a.getName(),
    version: a.getVersion(),
    appPath: a.getAppPath(),
    exe: a.getPath('exe'),
    userData: a.getPath('userData'),
  }));
  console.log('        ', JSON.stringify(meta));
  assert.equal(meta.isPackaged, true);
  assert.equal(meta.name, 'Mudhakker');
  assert.equal(meta.version, '1.0.0');
  assert.ok(meta.appPath.endsWith('app.asar'), 'runs from app.asar');
  assert.equal(path.resolve(meta.userData), path.resolve(dataDir), 'data dir override honoured');
});

await step('windows: main + widget created from packaged renderer bundle', async () => {
  const wins = await ev(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().map((w) => ({ title: w.getTitle(), visible: w.isVisible(), focusable: w.isFocusable() })),
  );
  console.log('        ', JSON.stringify(wins));
  assert.equal(wins.length, 2);
  const main = wins.find((w) => w.title === 'مُذَكِّر');
  const widget = wins.find((w) => w.title.includes('الويدجت'));
  assert.ok(main && main.visible, 'main window visible');
  assert.ok(widget && widget.visible && widget.focusable === false, 'widget visible and non-focusable');
  const mainPage = app.windows().find((w) => w.url().includes('index.html'));
  assert.ok(mainPage, 'main renderer loaded');
  await mainPage.waitForSelector('.app-frame', { timeout: 20000 });
  assert.equal(await mainPage.locator('.nav-item').count(), 4, 'four navigation sections rendered');
  assert.ok((await mainPage.locator('.sidebar').innerText()).includes('مُذَكِّر'), 'Arabic UI rendered');
});

await step('data file created in the data directory', async () => {
  await wait(700);
  const file = path.join(dataDir, 'mudhakker-data.json');
  assert.equal(fs.existsSync(file), true, 'mudhakker-data.json exists');
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(parsed.dhikr.length, 48);
  assert.equal(parsed.widgetItems.length, 3);
});

await step('custom dhikr persists to disk (atomic write) from the packaged app', async () => {
  await ev(() => globalThis.__mudhakkerTest.app.dhikrAdd({ text: 'ذكر تجريبي من النسخة المثبتة', category: 'istighfar', source: 'اختبار الحزمة' }));
  await wait(900);
  const parsed = JSON.parse(fs.readFileSync(path.join(dataDir, 'mudhakker-data.json'), 'utf8'));
  assert.equal(parsed.dhikr.length, 49);
  assert.ok(parsed.dhikr.some((d) => d.text === 'ذكر تجريبي من النسخة المثبتة' && d.origin === 'custom' && d.kind === 'personal'));
  assert.equal(fs.existsSync(path.join(dataDir, 'mudhakker-data.tmp.json')), false, 'no temp file left behind');
});

await step('notification overlay renders from packaged bundle and dismisses', async () => {
  await ev(() => globalThis.__mudhakkerTest.scheduler.testNotification());
  let info = null;
  for (let i = 0; i < 40 && !info?.visible; i += 1) {
    await wait(200);
    info = await ev(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x.getTitle() === 'إشعار مُذَكِّر');
      return w ? { visible: w.isVisible(), focusable: w.isFocusable(), bounds: w.getBounds() } : null;
    });
  }
  assert.ok(info && info.visible, 'overlay visible');
  assert.equal(info.focusable, false, 'overlay not focusable');
  const notif = app.windows().find((w) => w.url().includes('notification.html'));
  assert.ok(notif, 'notification renderer loaded');
  const text = (await notif.locator('.notif-text').innerText()).trim();
  assert.ok(text.length > 3, 'overlay shows dhikr text');
  await ev(() => globalThis.__mudhakkerTest.overlay.hideImmediately());
  await wait(400);
  const after = await ev(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x.getTitle() === 'إشعار مُذَكِّر');
    return w ? w.isVisible() : null;
  });
  assert.equal(after, false, 'overlay hidden again');
});

await step('launch at startup registers and removes the Windows login item', async () => {
  // Electron's getLoginItemSettings({ path, args }) matches the HKCU Run entry against
  // the exact path + arguments, so it can verify both the executable and the args.
  const loginState = () =>
    ev(({ app: a }) => {
      const exe = a.getPath('exe');
      return {
        hidden: a.getLoginItemSettings({ path: exe, args: ['--hidden'] }).openAtLogin,
        plain: a.getLoginItemSettings({ path: exe, args: [] }).openAtLogin,
      };
    });
  assert.deepEqual(await loginState(), { hidden: false, plain: false }, 'no login item before enabling');

  await ev(() => globalThis.__mudhakkerTest.app.updateSettings({ general: { launchAtStartup: true, startMinimized: true } }));
  await wait(600);
  const on = await loginState();
  console.log('        login item (start minimized):', JSON.stringify(on));
  assert.deepEqual(on, { hidden: true, plain: false }, 'Run entry points to the exe with --hidden');

  await ev(() => globalThis.__mudhakkerTest.app.updateSettings({ general: { startMinimized: false } }));
  await wait(600);
  const noHidden = await loginState();
  console.log('        login item (start visible):', JSON.stringify(noHidden));
  assert.deepEqual(noHidden, { hidden: false, plain: true }, 'Run entry updated to launch without --hidden');

  await ev(() => globalThis.__mudhakkerTest.app.updateSettings({ general: { launchAtStartup: false } }));
  await wait(600);
  const off = await loginState();
  console.log('        login item (disabled):', JSON.stringify(off));
  assert.deepEqual(off, { hidden: false, plain: false }, 'Run entry removed when disabled');
});

await step('no uncaught renderer errors in packaged build', async () => {
  assert.deepEqual(pageErrors, []);
});

try {
  await app.close();
} catch {
  // ignore
}
await wait(500);
fs.rmSync(dataDir, { recursive: true, force: true });

console.log(`\n${results.length - failed}/${results.length} packaged checks passed.`);
process.exit(failed ? 1 : 0);
