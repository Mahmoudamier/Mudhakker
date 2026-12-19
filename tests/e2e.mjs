// End-to-end verification of مُذَكِّر against the real Electron build.
// Run: npm run build && npm run test:e2e
import { _electron as electron } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const electronPath = require('electron');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mudhakker-e2e-'));
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mudhakker-e2e-files-'));
const shotsDir = path.join(root, 'tests', 'screenshots');
fs.mkdirSync(shotsDir, { recursive: true });

const MAIN_TITLE = 'مُذَكِّر';
const WIDGET_TITLE = 'الويدجت الشخصية — مُذَكِّر';
const OVERLAY_TITLE = 'إشعار مُذَكِّر';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
let failures = 0;
const notes = [];

async function step(name, fn) {
  const started = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - started });
    console.log(`  PASS  ${name} (${Date.now() - started}ms)`);
  } catch (error) {
    failures += 1;
    results.push({ name, ok: false, ms: Date.now() - started, error: error?.message || String(error) });
    console.log(`  FAIL  ${name} (${Date.now() - started}ms)\n        ${String(error?.stack || error).split('\n').slice(0, 4).join('\n        ')}`);
    try {
      if (main && !main.isClosed()) {
        await main.screenshot({ path: path.join(shotsDir, `fail-${results.length}.png`) });
      }
    } catch {
      // ignore
    }
  }
}

/* ───────────────────────────── App helpers ───────────────────────────── */

let app = null;
let main = null;
let widgetPage = null;
let notifPage = null;
const logs = [];
const pageErrors = [];

function attachLogs(target, tag) {
  target.on('pageerror', (e) => pageErrors.push(`[${tag}:pageerror] ${e.message}`));
  target.on('console', (m) => {
    if (m.type() === 'error') logs.push(`[${tag}:console.error] ${m.text()}`);
  });
}

async function findPage(match, timeout = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    for (const w of app.windows()) {
      if (w.url().includes(match)) return w;
    }
    await wait(200);
  }
  throw new Error(`Window not found: ${match}`);
}

async function launch(extraArgs = []) {
  app = await electron.launch({
    args: ['.', ...extraArgs],
    cwd: root,
    env: { ...process.env, MUDHAKKER_TEST: '1', MUDHAKKER_DATA_DIR: dataDir },
  });
  app.process().stderr?.on('data', (d) => {
    const text = String(d);
    if (/error|exception|unhandled/i.test(text)) logs.push(`[main:stderr] ${text.trim().slice(0, 400)}`);
  });
  main = await findPage('index.html');
  attachLogs(main, 'main');
  await main.waitForSelector('.app-frame', { timeout: 20000 });
  await wait(700);
  widgetPage = await findPage('widget.html');
  attachLogs(widgetPage, 'widget');
}

const ev = (fn, arg) => app.evaluate(fn, arg);
const state = () => ev(() => globalThis.__mudhakkerTest.state());
const runtime = () => ev(() => globalThis.__mudhakkerTest.runtime());
const winCount = () => ev(() => globalThis.__mudhakkerTest.windowCount());

async function winInfo(title) {
  return ev(({ BrowserWindow }, t) => {
    const w = BrowserWindow.getAllWindows().find((x) => x.getTitle() === t);
    if (!w) return null;
    return {
      bounds: w.getBounds(),
      visible: w.isVisible(),
      focusable: w.isFocusable(),
      alwaysOnTop: w.isAlwaysOnTop(),
      focused: w.isFocused(),
      minimized: w.isMinimized(),
    };
  }, title);
}

async function notifInfo() {
  return ev(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x.getTitle() === 'إشعار مُذَكِّر');
    if (!w) return null;
    return { bounds: w.getBounds(), visible: w.isVisible(), focusable: w.isFocusable(), alwaysOnTop: w.isAlwaysOnTop(), focused: w.isFocused() };
  });
}

async function waitFor(check, label, timeout = 6000, interval = 120) {
  const started = Date.now();
  let last;
  while (Date.now() - started < timeout) {
    last = await check();
    if (last) return last;
    await wait(interval);
  }
  throw new Error(`Timed out waiting for: ${label}`);
}

async function waitForState(predicate, label, timeout = 5000) {
  const started = Date.now();
  let last;
  while (Date.now() - started < timeout) {
    last = await state();
    if (predicate(last)) return last;
    await wait(100);
  }
  throw new Error(`Timed out waiting for state: ${label}`);
}

async function ensureNotifPage() {
  if (notifPage && !notifPage.isClosed()) return notifPage;
  notifPage = await findPage('notification.html');
  attachLogs(notifPage, 'notification');
  return notifPage;
}

async function fireAndWaitVisible() {
  await ev(() => globalThis.__mudhakkerTest.fireScheduled());
  await waitFor(async () => (await runtime()).notificationVisible, 'overlay visible', 4000);
  await ensureNotifPage();
  await wait(350);
}

async function waitOverlayHidden(timeout = 4000) {
  await waitFor(async () => !(await runtime()).notificationVisible, 'overlay hidden', timeout);
}

async function dismissOverlay() {
  const page = await ensureNotifPage();
  await page.evaluate(() => window.mudhakker.notifyDismiss()).catch(() => undefined);
  await waitOverlayHidden(3000);
  await wait(120);
}

async function toastShown(text, timeout = 5000) {
  await main.locator('.toast-message', { hasText: text }).first().waitFor({ timeout });
}

async function setRange(page, selector, value) {
  await page.locator(selector).first().evaluate((node, v) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(node, String(v));
    node.dispatchEvent(new Event('input', { bubbles: true }));
    node.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

async function setInputValue(page, selector, value) {
  await page.locator(selector).first().evaluate((node, v) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(node, String(v));
    node.dispatchEvent(new Event('input', { bubbles: true }));
    node.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

async function cssVar(page, selector, prop) {
  return page.locator(selector).first().evaluate((node, p) => getComputedStyle(node).getPropertyValue(p).trim(), prop);
}

async function nav(label) {
  await main.locator('.nav-item', { hasText: label }).first().click();
  await wait(450);
}

async function settingsTab(label) {
  await main.locator('.tab', { hasText: label }).first().click();
  await wait(400);
}

const fmtTime = (mins) => {
  const m = ((Math.round(mins) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/* ═══════════════════════════════════════════════════════════════
   PHASE A — first launch, defaults, navigation, home
   ═══════════════════════════════════════════════════════════════ */

console.log('\n== Phase A: startup, navigation, home ==');

await launch();

await step('startup: first-run defaults, tray, widget window and runtime', async () => {
  const s = await state();
  assert.equal(s.dhikr.length, 48, '48 built-in adhkar');
  assert.equal(s.dhikr.filter((d) => d.origin === 'builtin').length, 48);
  assert.equal(s.widgetItems.length, 3, '3 default widget items');
  assert.equal(s.settings.notifications.enabled, true);
  assert.equal(s.settings.notifications.intervalMinutes, 15);
  assert.equal(s.settings.notifications.durationSeconds, 12);
  assert.equal(s.settings.notifications.mode, 'normal');
  assert.equal(s.settings.notifications.position, 'top-right');
  assert.equal(s.settings.notificationAppearance.presetId, 'olive');
  assert.equal(s.settings.widgetAppearance.presetId, 'olive');
  assert.equal(s.settings.widget.enabled, true);
  assert.equal(s.settings.widget.autoRotate, true);

  const rt = await runtime();
  const now = Date.now();
  assert.ok(rt.nextAt && rt.nextAt - now > 14 * 60000 && rt.nextAt - now <= 15 * 60000 + 1000, 'next trigger ≈ now + 15min');
  assert.ok(
    rt.cycleMs >= rt.nextAt - now && rt.cycleMs - (rt.nextAt - now) < 2000,
    `cycleMs matches the scheduled cycle (cycleMs=${rt.cycleMs}, nextAt-now=${rt.nextAt - now})`,
  );
  assert.ok(rt.eligibleCount >= 1, 'at least the anytime categories are eligible');
  assert.equal(rt.notificationVisible, false);

  const info = await ev(() => {
    const t = globalThis.__mudhakkerTest.app.tray;
    return { exists: Boolean(t), destroyed: t ? t.isDestroyed() : true };
  });
  assert.equal(info.exists, true, 'tray created');
  assert.equal(info.destroyed, false);

  const m = await winInfo(MAIN_TITLE);
  assert.ok(m && m.visible, 'main window visible');
  assert.ok(m.bounds.width >= 1100 && m.bounds.height >= 700, 'main window respects min size');
  const w = await winInfo(WIDGET_TITLE);
  assert.ok(w && w.visible, 'widget window visible');
  assert.equal(w.focusable, false, 'widget never takes focus');
  assert.equal(w.alwaysOnTop, true);
  assert.equal(await winCount(), 2, 'only main + widget windows exist before any notification');

  // Default widget position: bottom-left of the primary display's work area, 28px margins.
  const wa = await ev(({ screen }) => screen.getPrimaryDisplay().workArea);
  assert.equal(w.bounds.width, 320 + 32);
  assert.equal(w.bounds.height, 200 + 32);
  assert.equal(w.bounds.x, wa.x + 28);
  assert.equal(w.bounds.y, wa.y + wa.height - w.bounds.height - 28);
});

await step('navigation: exactly four sections, each renders its page', async () => {
  const labels = await main.locator('.nav-item').allInnerTexts();
  assert.deepEqual(
    labels.map((l) => l.replace(/\s+/g, ' ').trim()),
    ['الرئيسية', 'الأذكار', 'الويدجت', 'الإعدادات'],
  );
  const expected = [
    ['الرئيسية', 'الرئيسية'],
    ['الأذكار', 'الأذكار'],
    ['الويدجت', 'الويدجت'],
    ['الإعدادات', 'الإعدادات'],
  ];
  for (const [navLabel, title] of expected) {
    await nav(navLabel);
    const heading = (await main.locator('.page-title').innerText()).trim();
    assert.equal(heading, title, `page title for ${navLabel}`);
    const active = (await main.locator('.nav-item.is-active').innerText()).replace(/\s+/g, ' ').trim();
    assert.equal(active, navLabel, 'active nav item highlighted');
  }
  await nav('الرئيسية');
});

await step('home: status, countdown, active collection, widget preview, quick pause/resume', async () => {
  await wait(300);
  const hero = await main.locator('.hero-status').innerText();
  assert.ok(hero.includes('الإشعارات نشطة'), 'active status shown');
  const countdown = (await main.locator('.next-value').innerText()).trim();
  assert.match(countdown, /^\d{2}:\d{2}$/, 'countdown formatted mm:ss');
  assert.equal(await main.locator('.collection-chip').count(), 7, '7 notifiable categories listed');
  const quote = (await main.locator('.home-widget-quote .quote-text').innerText()).trim();
  assert.ok(quote.length > 5, 'widget preview text present');
  const widgetOverlayText = (await widgetPage.locator('.widget-text').innerText()).trim();
  assert.equal(widgetOverlayText, quote, 'home preview matches the real desktop widget');

  // Pause / resume from the home card
  await main.getByRole('button', { name: 'إيقاف مؤقت' }).click();
  await waitForState((s) => s.settings.notifications.mode === 'paused', 'paused');
  await wait(300);
  assert.ok((await main.locator('.hero-status').innerText()).includes('إيقاف مؤقت'));
  assert.equal((await runtime()).nextAt, null, 'no timer while paused');
  assert.equal((await main.locator('.next-value').innerText()).trim(), '--:--');
  await main.getByRole('button', { name: 'استئناف' }).click();
  const resumed = await waitForState((s) => s.settings.notifications.mode === 'normal', 'resumed');
  assert.equal(resumed.settings.notifications.mode, 'normal');
  await wait(300);
  const rt = await runtime();
  assert.ok(rt.nextAt && rt.nextAt > Date.now() + 14 * 60000, 'fresh cycle after resume');

  // Quick toggle widget from home
  await main.getByRole('button', { name: 'إخفاء الويدجت' }).click();
  await waitForState((s) => s.settings.widget.enabled === false, 'widget hidden from home');
  assert.equal((await winInfo(WIDGET_TITLE)).visible, false, 'widget window hidden');
  await main.getByRole('button', { name: 'إظهار الويدجت' }).click();
  await waitForState((s) => s.settings.widget.enabled === true, 'widget shown from home');
  await wait(400);
  assert.equal((await winInfo(WIDGET_TITLE)).visible, true, 'widget window visible again');
});

/* ═══════════════════════════════════════════════════════════════
   PHASE B — Library
   ═══════════════════════════════════════════════════════════════ */

console.log('\n== Phase B: library & custom dhikr ==');

await nav('الأذكار');

await step('library: built-in categories, kinds and sources are rendered', async () => {
  const groups = await main.locator('.group-title').allInnerTexts();
  assert.equal(groups.length, 7, '7 built-in groups (personal is empty initially)');
  assert.deepEqual(
    groups.map((g) => g.replace(/\s+/g, ' ').trim()),
    [
      'أذكار مطلقة',
      'أذكار الصباح',
      'أذكار المساء',
      'أذكار بعد الصلاة',
      'الاستغفار',
      'الصلاة على النبي ﷺ',
      'التسبيح والتحميد والتكبير',
    ],
  );
  assert.equal(await main.locator('.dhikr-card').count(), 48);
  assert.equal(await main.locator('.dhikr-source').count(), 48, 'every built-in item cites a source');
  const badges = await main.locator('.dhikr-card .kind-badge').allInnerTexts();
  assert.ok(badges.some((b) => b.includes('قرآن كريم')));
  assert.ok(badges.some((b) => b.includes('ذكر نبوي')));
  // After-prayer items are visibly marked as not part of periodic notifications.
  const prayerGroup = main.locator('.library-group', { hasText: 'أذكار بعد الصلاة' });
  assert.ok((await prayerGroup.locator('.dhikr-card').first().innerText()).includes('لا يُدرج في الإشعارات الدورية'));
  assert.equal(await prayerGroup.locator('.dhikr-actions button[aria-label*="الإشعارات"]').first().isDisabled(), true);
});

let customId = '';

await step('library: add custom dhikr — validation, personal labeling, persistence in state', async () => {
  await main.locator('.page-actions .btn-primary').click();
  await main.locator('.modal').waitFor();
  assert.ok((await main.locator('.modal-title').innerText()).includes('إضافة ذكر'));
  // Empty submit shows a validation error and keeps the modal open.
  await main.locator('button[form="dhikr-form"]').click();
  await main.locator('.field-error').waitFor();
  assert.ok((await main.locator('.field-error').innerText()).includes('اكتب نص الذكر'));
  assert.equal(await main.locator('.modal').count(), 1);

  await main.locator('#dhikr-text').fill('أَسْتَغْفِرُ اللَّهَ الْعَظِيمَ — تذكير اختبار فريد');
  await main.locator('#dhikr-category').selectOption('istighfar');
  await main.locator('#dhikr-source').fill('من إنشائي — اختبار آلي');
  await main.locator('#dhikr-notes').fill('ملاحظة اختبارية للتحقق من الحفظ.');
  await main.locator('button[form="dhikr-form"]').click();
  await main.locator('.modal').waitFor({ state: 'detached' });
  await toastShown('تمت إضافة الذكر');

  const s = await waitForState((x) => x.dhikr.some((d) => d.text.includes('تذكير اختبار فريد')), 'custom dhikr saved');
  const item = s.dhikr.find((d) => d.text.includes('تذكير اختبار فريد'));
  customId = item.id;
  assert.equal(item.kind, 'personal', 'user content is always labeled personal');
  assert.equal(item.origin, 'custom');
  assert.equal(item.category, 'istighfar');
  assert.equal(item.allowNotification, true);
  assert.equal(item.enabled, true);
  assert.equal(item.source, 'من إنشائي — اختبار آلي');
  assert.equal(item.notes, 'ملاحظة اختبارية للتحقق من الحفظ.');
  assert.ok(!item.id.startsWith('builtin:'));

  const card = main.locator(`[data-dhikr-id="${customId}"]`);
  await card.scrollIntoViewIfNeeded();
  const cardText = await card.innerText();
  assert.ok(cardText.includes('تذكير شخصي'), 'shown as personal reminder, never as Sunnah');
  assert.ok(cardText.includes('مخصص'));
  assert.ok(cardText.includes('من إنشائي — اختبار آلي'));
  assert.ok(cardText.includes('ملاحظة اختبارية'));
});

await step('library: edit custom dhikr', async () => {
  const card = main.locator(`[data-dhikr-id="${customId}"]`);
  await card.getByRole('button', { name: 'تعديل الذكر' }).click();
  await main.locator('.modal').waitFor();
  assert.equal(await main.locator('#dhikr-text').inputValue(), 'أَسْتَغْفِرُ اللَّهَ الْعَظِيمَ — تذكير اختبار فريد');
  await main.locator('#dhikr-text').fill('أَسْتَغْفِرُ اللَّهَ الْعَظِيمَ — تذكير اختبار فريد (معدّل)');
  await main.locator('#dhikr-notes').fill('');
  await main.locator('button[form="dhikr-form"]').click();
  await main.locator('.modal').waitFor({ state: 'detached' });
  await toastShown('تم حفظ تعديلات الذكر');
  const s = await waitForState((x) => x.dhikr.find((d) => d.id === customId)?.text.includes('(معدّل)'), 'edit saved');
  const item = s.dhikr.find((d) => d.id === customId);
  assert.equal(item.notes, undefined, 'cleared optional notes are removed');
  assert.ok(item.source.includes('اختبار آلي'), 'untouched fields kept');
});

await step('library: favorite, notification eligibility, enable/disable, reorder', async () => {
  const card = main.locator(`[data-dhikr-id="${customId}"]`);
  await card.getByRole('button', { name: 'إضافة إلى المفضلة' }).click();
  await waitForState((s) => s.dhikr.find((d) => d.id === customId)?.favorite === true, 'favorited');
  await toastShown('تمت الإضافة إلى المفضلة');

  await card.getByRole('button', { name: 'إيقاف الإشعارات لهذا الذكر' }).click();
  await waitForState((s) => s.dhikr.find((d) => d.id === customId)?.allowNotification === false, 'notify off');
  assert.ok((await card.innerText()).includes('غير مؤهل للإشعارات'));
  await card.getByRole('button', { name: 'تفعيل الإشعارات لهذا الذكر' }).click();
  await waitForState((s) => s.dhikr.find((d) => d.id === customId)?.allowNotification === true, 'notify on');

  // Reorder: move the item up twice within its category and verify order changed.
  const before = (await state()).dhikr.find((d) => d.id === customId).order;
  await card.getByRole('button', { name: 'تحريك لأعلى' }).click();
  await waitForState((s) => s.dhikr.find((d) => d.id === customId)?.order === before - 1, 'moved up');
  await card.getByRole('button', { name: 'تحريك لأسفل' }).click();
  await waitForState((s) => s.dhikr.find((d) => d.id === customId)?.order === before, 'moved down');

  await card.getByRole('switch').click();
  await waitForState((s) => s.dhikr.find((d) => d.id === customId)?.enabled === false, 'disabled');
  assert.ok((await card.innerText()).includes('معطّل'));
  await card.getByRole('switch').click();
  await waitForState((s) => s.dhikr.find((d) => d.id === customId)?.enabled === true, 'enabled again');
});

await step('library: search (diacritic-insensitive), category filter, favorites filter, empty state', async () => {
  const search = main.locator('.search-box input');
  await search.fill('فريد');
  await wait(250);
  assert.equal(await main.locator('.dhikr-card').count(), 1, 'search narrows to the custom item');
  await search.fill('تذكير اختبار');
  await wait(250);
  assert.equal(await main.locator('.dhikr-card').count(), 1, 'multi-word search matches the custom item only');
  await search.fill('استغفر العظيم');
  await wait(250);
  const diacriticResults = await main.locator('.dhikr-card').allInnerTexts();
  assert.ok(
    diacriticResults.some((t) => t.includes('تذكير اختبار فريد')),
    'search ignores diacritics and finds the vocalized custom item',
  );
  await search.fill('تذكير اختبار');
  await search.fill('كلمة غير موجودة إطلاقا');
  await wait(250);
  assert.equal(await main.locator('.dhikr-card').count(), 0);
  assert.ok((await main.locator('.empty-title').innerText()).includes('لا توجد نتائج'));
  await main.locator('.search-clear').click();
  await wait(250);
  assert.equal(await main.locator('.dhikr-card').count(), 49, 'all items restored after clearing search');

  await main.locator('.filter-chip', { hasText: 'أذكار بعد الصلاة' }).click();
  await wait(250);
  assert.equal(await main.locator('.group-title').count(), 1);
  assert.equal(await main.locator('.dhikr-card').count(), 5);
  await main.locator('.filter-chip', { hasText: 'الكل' }).click();
  await wait(200);

  await main.locator('.filter-chip', { hasText: 'المفضلة فقط' }).click();
  await wait(250);
  assert.equal(await main.locator('.dhikr-card').count(), 1, 'only the favorited custom item');
  assert.ok((await main.locator('.dhikr-card').innerText()).includes('(معدّل)'));
  await main.locator('.filter-chip', { hasText: 'المفضلة فقط' }).click();
  await wait(200);
  assert.equal(await main.locator('.dhikr-card').count(), 49);
});

await step('library: built-in texts are protected; after-prayer can never be scheduled', async () => {
  const err1 = await main.evaluate(() => window.mudhakker.dhikrDelete('builtin:general-subhan-wabihamdih').then(() => null).catch((e) => String(e.message)));
  assert.ok(err1 && err1.includes('لا يمكن حذف الأذكار الأساسية'), `delete rejected: ${err1}`);
  const err2 = await main.evaluate(() => window.mudhakker.dhikrUpdate('builtin:general-subhan-wabihamdih', { text: 'x' }).then(() => null).catch((e) => String(e.message)));
  assert.ok(err2 && err2.includes('محفوظة من التعديل'), `update rejected: ${err2}`);
  const err3 = await main.evaluate(() => window.mudhakker.dhikrToggle('builtin:prayer-istighfar-salam', 'allowNotification').then(() => null).catch((e) => String(e.message)));
  assert.ok(err3 && err3.includes('بعد الصلاة'), `after-prayer scheduling rejected: ${err3}`);
  const s = await state();
  const prayer = s.dhikr.find((d) => d.id === 'builtin:prayer-istighfar-salam');
  assert.equal(prayer.allowNotification, false);
  assert.equal(s.dhikr.length, 49, 'no built-in item was removed');
});

await step('library: delete custom dhikr requires confirmation', async () => {
  const card = main.locator(`[data-dhikr-id="${customId}"]`);
  await card.scrollIntoViewIfNeeded();
  await card.getByRole('button', { name: 'حذف الذكر' }).click();
  await main.locator('.modal').waitFor();
  assert.ok((await main.locator('.modal-title').innerText()).includes('حذف الذكر المخصص'));
  await main.locator('.modal-footer .btn-ghost').click();
  await main.locator('.modal').waitFor({ state: 'detached' });
  assert.ok((await state()).dhikr.some((d) => d.id === customId), 'cancel keeps the item');
  await card.getByRole('button', { name: 'حذف الذكر' }).click();
  await main.locator('.modal').waitFor();
  await main.locator('.modal-footer .btn-danger-solid').click();
  await main.locator('.modal').waitFor({ state: 'detached' });
  await toastShown('تم حذف الذكر المخصص');
  const s = await waitForState((x) => !x.dhikr.some((d) => d.id === customId), 'deleted');
  assert.equal(s.dhikr.length, 48);
  assert.equal(await main.locator(`[data-dhikr-id="${customId}"]`).count(), 0);
});

/* ═══════════════════════════════════════════════════════════════
   PHASE C — Widget
   ═══════════════════════════════════════════════════════════════ */

console.log('\n== Phase C: personal widget ==');

await nav('الويدجت');
let widgetItemId = '';

await step('widget: content CRUD — add with validation, set current, pin, toggle, reorder, delete', async () => {
  const addBtn = main.locator('.panel-actions .btn-primary', { hasText: 'إضافة محتوى' }).first();
  await addBtn.click();
  await main.locator('.modal').waitFor();
  await main.locator('button[form="widget-item-form"]').click();
  await main.locator('.field-error').waitFor();
  assert.ok((await main.locator('.field-error').innerText()).includes('اكتب نص المحتوى'));

  await main.locator('#widget-item-type').selectOption('note');
  await main.locator('#widget-item-text').fill('ملاحظة اختبار الويدجت — عنصر فريد');
  await main.locator('#widget-item-source').fill('اختبار آلي');
  await main.locator('button[form="widget-item-form"]').click();
  await main.locator('.modal').waitFor({ state: 'detached' });
  await toastShown('تمت إضافة المحتوى');

  let s = await waitForState((x) => x.widgetItems.length === 4, 'widget item added');
  const item = s.widgetItems.find((i) => i.text.includes('عنصر فريد'));
  widgetItemId = item.id;
  assert.equal(item.type, 'note');
  assert.equal(item.source, 'اختبار آلي');
  assert.equal(item.enabled, true);

  const row = main.locator(`[data-widget-item-id="${widgetItemId}"]`);
  await row.scrollIntoViewIfNeeded();
  assert.ok((await row.innerText()).includes('ملاحظة'));

  // Show it now on the real desktop widget
  await row.getByRole('button', { name: 'عرض هذا العنصر الآن' }).click();
  s = await waitForState((x) => x.settings.widget.currentId === widgetItemId, 'set current');
  await wait(350);
  assert.equal((await widgetPage.locator('.widget-text').innerText()).trim(), 'ملاحظة اختبار الويدجت — عنصر فريد');
  assert.ok((await row.innerText()).includes('يُعرض الآن'));

  // Pin / unpin
  await row.getByRole('button', { name: 'تثبيت العنصر' }).click();
  s = await waitForState((x) => x.settings.widget.pinnedId === widgetItemId, 'pinned');
  assert.ok((await row.innerText()).includes('مثبّت'));
  await row.getByRole('button', { name: 'إلغاء تثبيت العنصر' }).click();
  await waitForState((x) => x.settings.widget.pinnedId === null, 'unpinned');

  // Favorite
  await row.getByRole('button', { name: 'إضافة إلى المفضلة' }).click();
  await waitForState((x) => x.widgetItems.find((i) => i.id === widgetItemId)?.favorite === true, 'widget favorite');

  // Disable → the widget falls back to another enabled item
  await row.getByRole('switch').click();
  s = await waitForState((x) => x.widgetItems.find((i) => i.id === widgetItemId)?.enabled === false, 'widget item disabled');
  assert.notEqual(s.settings.widget.currentId, widgetItemId, 'current pointer repaired to an enabled item');
  await wait(350);
  assert.notEqual((await widgetPage.locator('.widget-text').innerText()).trim(), 'ملاحظة اختبار الويدجت — عنصر فريد');
  await row.getByRole('switch').click();
  await waitForState((x) => x.widgetItems.find((i) => i.id === widgetItemId)?.enabled === true, 'widget item enabled');

  // Reorder
  const orderBefore = (await state()).widgetItems.find((i) => i.id === widgetItemId).order;
  await row.getByRole('button', { name: 'تحريك لأعلى' }).click();
  await waitForState((x) => x.widgetItems.find((i) => i.id === widgetItemId)?.order === orderBefore - 1, 'widget moved up');
  await row.getByRole('button', { name: 'تحريك لأسفل' }).click();
  await waitForState((x) => x.widgetItems.find((i) => i.id === widgetItemId)?.order === orderBefore, 'widget moved down');

  // Edit
  await row.getByRole('button', { name: 'تعديل المحتوى' }).click();
  await main.locator('.modal').waitFor();
  await main.locator('#widget-item-text').fill('ملاحظة اختبار الويدجت — عنصر فريد (معدّل)');
  await main.locator('button[form="widget-item-form"]').click();
  await main.locator('.modal').waitFor({ state: 'detached' });
  await waitForState((x) => x.widgetItems.find((i) => i.id === widgetItemId)?.text.includes('(معدّل)'), 'widget item edited');

  // Delete with confirmation
  await main.locator(`[data-widget-item-id="${widgetItemId}"]`).getByRole('button', { name: 'حذف المحتوى' }).click();
  await main.locator('.modal').waitFor();
  await main.locator('.modal-footer .btn-danger-solid').click();
  await main.locator('.modal').waitFor({ state: 'detached' });
  await toastShown('تم حذف المحتوى');
  s = await waitForState((x) => x.widgetItems.length === 3, 'widget item deleted');
  assert.ok(!s.widgetItems.some((i) => i.id === widgetItemId));
});

await step('widget: live preview, presets, draft discard, save applies to desktop without restart', async () => {
  // Preset click updates the preview immediately, before saving.
  await main.locator('.preset-card', { hasText: 'دافئ' }).click();
  await wait(250);
  const previewBg = await cssVar(main, '.preview-stage .widget-card', '--w-bg');
  assert.ok(previewBg.includes('43, 33, 25'), `preview shows warm background (${previewBg})`);
  assert.ok((await main.locator('.draft-status.is-dirty').innerText()).includes('لم تُحفظ'));
  assert.equal((await state()).settings.widgetAppearance.presetId, 'olive', 'saved appearance unchanged before save');
  const overlayBgBefore = await cssVar(widgetPage, '.widget-card', '--w-bg');
  assert.ok(overlayBgBefore.includes('32, 35, 27'), 'desktop widget still uses saved olive preset');

  // Width slider: preview updates live, widget window still old until save.
  await setRange(main, 'input[aria-label="العرض"]', 400);
  await wait(250);
  const previewWidth = await main.locator('.preview-stage .widget-card').evaluate((el) => el.offsetWidth);
  assert.equal(previewWidth, 400, 'preview card is exactly 400px wide');
  assert.equal((await winInfo(WIDGET_TITLE)).bounds.width, 352, 'desktop widget unchanged before save');

  await main.getByRole('button', { name: 'حفظ المظهر' }).click();
  await toastShown('تم حفظ مظهر الويدجت');
  const saved = await waitForState(
    (s) =>
      s.settings.widgetAppearance.width === 400 &&
      s.settings.widgetAppearance.backgroundColor === '#2B2119' &&
      s.settings.widgetAppearance.presetId === 'custom',
    'widget appearance saved (warm preset tweaked → custom)',
  );
  assert.equal(saved.settings.widgetAppearance.backgroundColor, '#2B2119');
  await wait(450);
  const overlayBg = await cssVar(widgetPage, '.widget-card', '--w-bg');
  assert.ok(overlayBg.includes('43, 33, 25'), 'desktop widget now warm');
  assert.equal(await widgetPage.locator('.widget-card').evaluate((el) => el.offsetWidth), 400);
  assert.equal((await winInfo(WIDGET_TITLE)).bounds.width, 432, 'overlay window resized to 400 + 2×16 margin');
  await main.locator('.draft-status.is-clean').waitFor();

  // Discard draft restores the saved appearance.
  await main.locator('.preset-card', { hasText: 'منتصف الليل' }).click();
  await wait(200);
  assert.ok((await cssVar(main, '.preview-stage .widget-card', '--w-bg')).includes('16, 24, 40'));
  await main.getByRole('button', { name: 'التراجع عن التغييرات' }).click();
  await wait(300);
  assert.ok((await cssVar(main, '.preview-stage .widget-card', '--w-bg')).includes('43, 33, 25'), 'preview restored to saved');
  assert.equal(await main.locator('.draft-status.is-dirty').count(), 0);

  // Restore the default width so later geometry assertions are simple.
  await setRange(main, 'input[aria-label="العرض"]', 320);
  await wait(200);
  await main.getByRole('button', { name: 'حفظ المظهر' }).click();
  await waitForState((s) => s.settings.widgetAppearance.width === 320, 'width restored');
  await wait(400);
  assert.equal((await winInfo(WIDGET_TITLE)).bounds.width, 352);
});

await step('widget: auto rotation advances items on its interval (single timer)', async () => {
  // Make sure the first item is current, then rotate sequentially every 5 seconds.
  await ev(() => {
    const t = globalThis.__mudhakkerTest;
    t.app.updateSettings({ widget: { autoRotate: true, rotationMode: 'sequential', rotationSeconds: 5, pinnedId: null, currentId: 'widget-default-1' } });
  });
  await wait(300);
  const before = (await state()).settings.widget.currentId;
  await wait(6400);
  const after = await state();
  assert.notEqual(after.settings.widget.currentId, before, 'rotation moved to the next item');
  const enabledOrder = after.widgetItems.filter((i) => i.enabled).sort((a, b) => a.order - b.order).map((i) => i.id);
  const expected = enabledOrder[(enabledOrder.indexOf(before) + 1) % enabledOrder.length];
  assert.equal(after.settings.widget.currentId, expected, 'sequential order respected');
  await wait(300);
  const overlayText = (await widgetPage.locator('.widget-text').innerText()).trim();
  const current = after.widgetItems.find((i) => i.id === after.settings.widget.currentId);
  assert.equal(overlayText, current.text, 'desktop widget shows the rotated item');
  await ev(() => globalThis.__mudhakkerTest.app.updateSettings({ widget: { rotationSeconds: 300 } }));
});

await step('widget: hide/show, drag path, remembered position, off-screen clamping', async () => {
  // Hide from the widget overlay toolbar API and show again from settings.
  await widgetPage.evaluate(() => window.mudhakker.widgetHide());
  await waitForState((s) => s.settings.widget.enabled === false, 'widget hidden');
  await wait(300);
  assert.equal((await winInfo(WIDGET_TITLE)).visible, false);
  await ev(() => globalThis.__mudhakkerTest.setWidgetEnabled(true));
  await wait(500);
  assert.equal((await winInfo(WIDGET_TITLE)).visible, true);

  // Drag start/end through the real renderer pointer handlers → main-process drag controller.
  await widgetPage.dispatchEvent('.widget-content', 'pointerdown', { button: 0, pointerId: 7, isPrimary: true, bubbles: true });
  await wait(250);
  assert.equal(await ev(() => Boolean(globalThis.__mudhakkerTest.widget.dragStart)), true, 'drag controller active');
  await widgetPage.dispatchEvent('.widget-content', 'pointerup', { button: 0, pointerId: 7, isPrimary: true, bubbles: true });
  await wait(450);
  assert.equal(await ev(() => Boolean(globalThis.__mudhakkerTest.widget.dragStart)), false, 'drag controller stopped');
  const afterDrag = await state();
  assert.ok(afterDrag.settings.widget.position && Number.isFinite(afterDrag.settings.widget.position.x), 'position saved after drag');

  // Off-screen position is pulled back onto the primary display.
  const wa = await ev(({ screen }) => screen.getPrimaryDisplay().workArea);
  await ev(({ screen }) => {
    const t = globalThis.__mudhakkerTest;
    const wa2 = screen.getPrimaryDisplay().workArea;
    t.app.updateSettings({ widget: { position: { x: wa2.x + wa2.width + 4000, y: wa2.y + wa2.height + 4000 } } });
  });
  await wait(400);
  let w = await winInfo(WIDGET_TITLE);
  assert.equal(w.bounds.x, wa.x + 28, 'off-screen widget returns to default X on primary');
  assert.equal(w.bounds.y, wa.y + wa.height - w.bounds.height - 28, 'off-screen widget returns to default Y on primary');

  // A valid position is honoured exactly and persisted.
  await ev(({ screen }) => {
    const t = globalThis.__mudhakkerTest;
    const wa2 = screen.getPrimaryDisplay().workArea;
    t.app.updateSettings({ widget: { position: { x: wa2.x + 120, y: wa2.y + 90 } } });
  });
  await wait(400);
  w = await winInfo(WIDGET_TITLE);
  assert.equal(w.bounds.x, wa.x + 120);
  assert.equal(w.bounds.y, wa.y + 90);
  const s = await state();
  assert.deepEqual(s.settings.widget.position, { x: wa.x + 120, y: wa.y + 90 });
});

/* ═══════════════════════════════════════════════════════════════
   PHASE D — Settings
   ═══════════════════════════════════════════════════════════════ */

console.log('\n== Phase D: settings, appearance, data ==');

await nav('الإعدادات');
await settingsTab('عام');

await step('settings/general: startup & session toggles update settings', async () => {
  const launch = main.getByRole('switch', { name: 'تشغيل مُذَكِّر عند بدء تشغيل Windows' });
  const minimized = main.getByRole('switch', { name: 'بدء التشغيل مصغّرًا في شريط النظام' });
  const restore = main.getByRole('switch', { name: 'استعادة الجلسة السابقة' });
  assert.equal(await minimized.isDisabled(), true, 'start-minimized requires auto-start');
  await launch.click();
  await waitForState((s) => s.settings.general.launchAtStartup === true, 'launchAtStartup on');
  assert.equal(await minimized.isDisabled(), false, 'start-minimized enabled once auto-start is on');
  await minimized.click();
  await waitForState((s) => s.settings.general.startMinimized === false, 'startMinimized off');
  await minimized.click();
  await waitForState((s) => s.settings.general.startMinimized === true, 'startMinimized back on');
  await restore.click();
  await waitForState((s) => s.settings.general.restoreSession === false, 'restoreSession off');
  await restore.click();
  await waitForState((s) => s.settings.general.restoreSession === true, 'restoreSession on');
  await launch.click();
  await waitForState((s) => s.settings.general.launchAtStartup === false, 'launchAtStartup off');
  await wait(150);
  assert.equal(await minimized.isDisabled(), true, 'start-minimized disabled again once auto-start is off');
  assert.equal(await minimized.getAttribute('aria-checked'), 'true', 'startMinimized preference kept while disabled');

  const infoText = await main.locator('.settings-page').innerText();
  assert.ok(infoText.includes('1.0.0'), 'version shown');
  assert.ok(infoText.includes('Windows'), 'platform shown');
  assert.ok(infoText.includes(dataDir), 'data folder path shown');
});

await settingsTab('الإشعارات');

await step('settings/notifications: interval presets, custom interval, effective values', async () => {
  await main.locator('.interval-chip', { hasText: '10 دقائق' }).click();
  let s = await waitForState((x) => x.settings.notifications.intervalMinutes === 10, 'interval 10');
  let rt = await runtime();
  assert.ok(rt.nextAt - Date.now() > 9.5 * 60000 && rt.nextAt - Date.now() <= 10 * 60000 + 1000, 'timer re-armed for 10 minutes');
  assert.equal(rt.effectiveIntervalMs, 10 * 60000);

  await main.locator('.interval-chip.is-custom').click();
  s = await waitForState((x) => x.settings.notifications.intervalMinutes === 20, 'custom opens at 20');
  const customInput = main.locator('.custom-interval input');
  await customInput.waitFor();
  await customInput.fill('7');
  await customInput.press('Tab');
  s = await waitForState((x) => x.settings.notifications.intervalMinutes === 7, 'custom interval 7');
  rt = await runtime();
  assert.ok(rt.nextAt - Date.now() > 6.5 * 60000 && rt.nextAt - Date.now() <= 7 * 60000 + 1000);
  assert.equal(await customInput.inputValue(), '7');

  // Out-of-range values are clamped.
  await customInput.fill('5000');
  await customInput.press('Tab');
  s = await waitForState((x) => x.settings.notifications.intervalMinutes === 720, 'custom interval clamped to 720');
  assert.equal(await customInput.inputValue(), '720');

  await main.locator('.interval-chip', { hasText: '15 دقيقة' }).click();
  s = await waitForState((x) => x.settings.notifications.intervalMinutes === 15, 'back to 15');
  assert.equal(await main.locator('.custom-interval').count(), 0, 'custom input hidden for presets');
});

await step('settings/notifications: normal, quiet and paused modes', async () => {
  await main.locator('.mode-card', { hasText: 'هادئ' }).click();
  let s = await waitForState((x) => x.settings.notifications.mode === 'quiet', 'quiet mode');
  assert.equal(s.settings.notifications.lastActiveMode, 'quiet');
  let rt = await runtime();
  assert.equal(rt.effectiveIntervalMs, 30 * 60000, 'quiet doubles the interval');
  assert.equal(rt.effectiveDurationMs, 7200, 'quiet shortens the duration (12s × 0.6)');
  assert.ok(rt.nextAt - Date.now() > 29.5 * 60000, 'next trigger uses doubled interval');
  assert.ok((await main.locator('.notice-accent').innerText()).includes('الوضع الهادئ'));

  await main.locator('.mode-card', { hasText: 'إيقاف مؤقت' }).click();
  s = await waitForState((x) => x.settings.notifications.mode === 'paused', 'paused');
  rt = await runtime();
  assert.equal(rt.nextAt, null, 'no timer while paused');

  await main.locator('.mode-card', { hasText: 'عادي' }).click();
  s = await waitForState((x) => x.settings.notifications.mode === 'normal', 'normal mode');
  rt = await runtime();
  assert.equal(rt.effectiveIntervalMs, 15 * 60000);
  assert.equal(rt.effectiveDurationMs, 12000);
  assert.ok(rt.nextAt && rt.nextAt - Date.now() > 14.5 * 60000);

  // Duration slider
  await setRange(main, 'input[aria-label="مدة بقاء الإشعار على الشاشة"]', 8);
  await waitForState((x) => x.settings.notifications.durationSeconds === 8, 'duration 8');
  assert.equal((await runtime()).effectiveDurationMs, 8000);
  await setRange(main, 'input[aria-label="مدة بقاء الإشعار على الشاشة"]', 12);
  await waitForState((x) => x.settings.notifications.durationSeconds === 12, 'duration restored');
});

await step('settings/notifications: selection mode, avoid repeat, favorites only', async () => {
  await main.locator('.segmented button', { hasText: 'متسلسل' }).click();
  await waitForState((x) => x.settings.notifications.selectionMode === 'sequential', 'sequential');
  assert.equal(await main.getByRole('switch', { name: 'تجنّب تكرار نفس الذكر مرتين متتاليتين' }).isDisabled(), true);
  await main.locator('.segmented button', { hasText: 'عشوائي' }).click();
  await waitForState((x) => x.settings.notifications.selectionMode === 'random', 'random');
  const avoid = main.getByRole('switch', { name: 'تجنّب تكرار نفس الذكر مرتين متتاليتين' });
  assert.equal(await avoid.isDisabled(), false);
  await avoid.click();
  await waitForState((x) => x.settings.notifications.avoidRepeat === false, 'avoidRepeat off');
  await avoid.click();
  await waitForState((x) => x.settings.notifications.avoidRepeat === true, 'avoidRepeat on');

  const fav = main.getByRole('switch', { name: 'الإشعارات من المفضلة فقط' });
  await fav.click();
  await waitForState((x) => x.settings.notifications.favoritesOnly === true, 'favoritesOnly on');
  const rt = await runtime();
  assert.equal(rt.eligibleCount, 0, 'no favorites exist yet → pool empty');
  await fav.click();
  await waitForState((x) => x.settings.notifications.favoritesOnly === false, 'favoritesOnly off');
  assert.ok((await runtime()).eligibleCount > 0);
});

await step('settings/notifications: categories, time windows and empty-selection warnings', async () => {
  const morningSwitch = main.getByRole('switch', { name: 'تضمين أذكار الصباح في الإشعارات' });
  await morningSwitch.click();
  let s = await waitForState((x) => !x.settings.notifications.categories.includes('morning'), 'morning removed');
  await morningSwitch.click();
  s = await waitForState((x) => x.settings.notifications.categories.includes('morning'), 'morning added back');
  assert.equal(await main.getByRole('switch', { name: 'تضمين أذكار بعد الصلاة في الإشعارات' }).count(), 0, 'after-prayer has no toggle');

  // Custom morning window
  const endInput = main.locator('input[aria-label="نهاية نطاق أذكار الصباح"]');
  await endInput.fill('09:30');
  s = await waitForState((x) => x.settings.notifications.timeWindows.morning.end === '09:30', 'morning end changed');
  await endInput.fill('10:00');
  await waitForState((x) => x.settings.notifications.timeWindows.morning.end === '10:00', 'morning end restored');
  const startInput = main.locator('input[aria-label="بداية نطاق أذكار المساء"]');
  await startInput.fill('16:30');
  await waitForState((x) => x.settings.notifications.timeWindows.evening.start === '16:30', 'evening start changed');
  await startInput.fill('16:00');
  await waitForState((x) => x.settings.notifications.timeWindows.evening.start === '16:00', 'evening start restored');

  // Deselect all categories → warning, then restore all.
  const switches = main.locator('.category-row [role="switch"]');
  const total = await switches.count();
  assert.equal(total, 7, '7 notifiable categories listed');
  for (let i = 0; i < total; i += 1) {
    if ((await switches.nth(i).getAttribute('aria-checked')) === 'true') {
      await switches.nth(i).click();
      await wait(90);
    }
  }
  await waitForState((x) => x.settings.notifications.categories.length === 0, 'all categories off');
  await wait(250);
  assert.ok((await main.locator('.settings-page').innerText()).includes('لم تختر أي فئة'));
  for (let i = 0; i < total; i += 1) {
    if ((await switches.nth(i).getAttribute('aria-checked')) === 'false') {
      await switches.nth(i).click();
      await wait(90);
    }
  }
  const restored = await waitForState((x) => x.settings.notifications.categories.length === 7, 'all categories on');
  assert.ok(restored.settings.notifications.categories.includes('morning'));
});

await step('settings/notifications: quiet hours suppress triggers and jump to their end', async () => {
  const quietSwitch = main.getByRole('switch', { name: 'تفعيل ساعات الهدوء' });
  await quietSwitch.click();
  await waitForState((x) => x.settings.notifications.quietHours.enabled === true, 'quiet hours on');
  const nowD = new Date();
  const nowMin = nowD.getHours() * 60 + nowD.getMinutes();
  const inputs = main.locator('.time-range input[type="time"]');
  await inputs.nth(0).fill(fmtTime(nowMin - 30));
  await waitForState((x) => x.settings.notifications.quietHours.start === fmtTime(nowMin - 30), 'quiet start set');
  await inputs.nth(1).fill(fmtTime(nowMin + 120));
  const s = await waitForState((x) => x.settings.notifications.quietHours.end === fmtTime(nowMin + 120), 'quiet end set');
  await wait(250);
  const rt = await runtime();
  assert.equal(rt.inQuietHours, true, 'currently inside quiet hours');
  assert.ok(rt.nextAt !== null, 'a next trigger exists after quiet hours');
  const delta = rt.nextAt - Date.now();
  assert.ok(delta > 118 * 60000 && delta <= 120.5 * 60000, `next trigger jumps to quiet-hours end (delta ${Math.round(delta / 60000)} min)`);
  assert.ok((await main.locator('.settings-page').innerText()).includes('وهي نشطة الآن'));
  // A test notification still appears on demand.
  await main.getByRole('button', { name: 'تجربة الإشعار بالإعدادات الحالية' }).click();
  await waitFor(async () => (await runtime()).notificationVisible, 'test notification visible');
  await ensureNotifPage();
  await wait(300);
  await dismissOverlay();

  // Invalid equal bounds are flagged.
  await inputs.nth(1).fill(s.settings.notifications.quietHours.start);
  await waitForState((x) => x.settings.notifications.quietHours.end === x.settings.notifications.quietHours.start, 'equal bounds');
  await wait(250);
  assert.ok((await main.locator('.settings-page').innerText()).includes('وقت البداية والنهاية متساويان'));

  // Restore defaults and switch off.
  await inputs.nth(0).fill('22:00');
  await inputs.nth(1).fill('06:00');
  await waitForState((x) => x.settings.notifications.quietHours.start === '22:00' && x.settings.notifications.quietHours.end === '06:00', 'quiet hours restored');
  await quietSwitch.click();
  await waitForState((x) => x.settings.notifications.quietHours.enabled === false, 'quiet hours off');
});

await step('settings/notifications: positions, custom position, monitor selection', async () => {
  const wa = await ev(({ screen }) => screen.getPrimaryDisplay().workArea);

  await main.locator('.position-btn[data-pos="top-left"]').click();
  await waitForState((x) => x.settings.notifications.position === 'top-left', 'top-left');
  await ev(() => globalThis.__mudhakkerTest.scheduler.preview());
  await waitFor(async () => (await runtime()).notificationVisible, 'overlay top-left');
  await ensureNotifPage();
  await wait(350);
  let b = (await notifInfo()).bounds;
  assert.equal(b.x, wa.x + 16, 'top-left x = workArea + 16');
  assert.equal(b.y, wa.y + 16, 'top-left y = workArea + 16');
  await dismissOverlay();

  await main.locator('.position-btn[data-pos="bottom-left"]').click();
  await waitForState((x) => x.settings.notifications.position === 'bottom-left', 'bottom-left');
  await ev(() => globalThis.__mudhakkerTest.scheduler.preview());
  await waitFor(async () => (await runtime()).notificationVisible, 'overlay bottom-left');
  await wait(350);
  b = (await notifInfo()).bounds;
  assert.equal(b.x, wa.x + 16);
  assert.equal(b.y, wa.y + wa.height - b.height - 16);
  await dismissOverlay();

  // Custom position via the sliders (60%, 50%)
  await main.locator('.position-btn[data-pos="custom"]').click();
  await waitForState((x) => x.settings.notifications.position === 'custom', 'custom position');
  await main.locator('.position-custom').waitFor();
  await setRange(main, 'input[aria-label="الموضع الأفقي"]', 60);
  await waitForState((x) => x.settings.notifications.customPosition.xPercent === 60, 'xPercent 60');
  await setRange(main, 'input[aria-label="الموضع الرأسي"]', 50);
  await waitForState((x) => x.settings.notifications.customPosition.yPercent === 50, 'yPercent 50');
  await ev(() => globalThis.__mudhakkerTest.scheduler.preview());
  await waitFor(async () => (await runtime()).notificationVisible, 'overlay custom');
  await wait(350);
  b = (await notifInfo()).bounds;
  const centerX = b.x + b.width / 2;
  const centerY = b.y + b.height / 2;
  assert.ok(Math.abs(centerX - (wa.x + wa.width * 0.6)) <= 3, `custom center X (${centerX} vs ${wa.x + wa.width * 0.6})`);
  assert.ok(Math.abs(centerY - (wa.y + wa.height * 0.5)) <= 3, `custom center Y (${centerY} vs ${wa.y + wa.height * 0.5})`);
  await dismissOverlay();

  await main.locator('.position-btn[data-pos="top-right"]').click();
  await waitForState((x) => x.settings.notifications.position === 'top-right', 'back to top-right');

  // Monitor selection
  await main.locator('#notif-monitor').selectOption('cursor');
  await waitForState((x) => x.settings.notifications.monitorId === 'cursor', 'monitor cursor');
  await main.locator('#notif-monitor').selectOption('primary');
  await waitForState((x) => x.settings.notifications.monitorId === 'primary', 'monitor primary');

  // A disconnected monitor id falls back to primary automatically.
  await ev(() => globalThis.__mudhakkerTest.app.updateSettings({ notifications: { monitorId: '999999' } }));
  await ev(() => globalThis.__mudhakkerTest.displayChange());
  const s = await state();
  assert.equal(s.settings.notifications.monitorId, 'primary', 'missing monitor resets to primary');
});

await step('settings/notifications: global pause shortcut toggle', async () => {
  const sw = main.getByRole('switch', { name: 'تفعيل اختصار الإيقاف المؤقت العام' });
  await sw.click();
  await waitForState((x) => x.settings.notifications.shortcutEnabled === true, 'shortcut enabled');
  await wait(400);
  const rt = await runtime();
  notes.push(`Global shortcut Ctrl+Alt+P registered: ${rt.shortcutRegistered}`);
  if (rt.shortcutRegistered) {
    assert.ok((await main.locator('.settings-page').innerText()).includes('الاختصار مُسجَّل ويعمل الآن'));
    // Trigger the same action the accelerator performs.
    await ev(() => globalThis.__mudhakkerTest.togglePause());
    await waitForState((x) => x.settings.notifications.mode === 'paused', 'shortcut paused notifications');
    await ev(() => globalThis.__mudhakkerTest.togglePause());
    await waitForState((x) => x.settings.notifications.mode === 'normal', 'shortcut resumed notifications');
  } else {
    assert.ok((await main.locator('.settings-page').innerText()).includes('تعذّر تسجيل الاختصار'));
  }
  await sw.click();
  await waitForState((x) => x.settings.notifications.shortcutEnabled === false, 'shortcut disabled');
  await wait(250);
  assert.equal((await runtime()).shortcutRegistered, false, 'shortcut released');
});

await settingsTab('المظهر');

await step('settings/appearance: live preview, presets, desktop preview, save, custom color, discard', async () => {
  const preview = '.preview-stage .notif-card';
  let bg = await cssVar(main, preview, '--n-bg');
  assert.ok(bg.includes('32, 35, 27'), `default olive preview (${bg})`);

  await main.locator('.preset-card', { hasText: 'منتصف الليل' }).click();
  await wait(250);
  bg = await cssVar(main, preview, '--n-bg');
  assert.ok(bg.includes('16, 24, 40'), `preview updates to midnight immediately (${bg})`);
  assert.ok((await main.locator('.draft-status.is-dirty').innerText()).includes('غير محفوظة'));
  assert.equal((await state()).settings.notificationAppearance.presetId, 'olive', 'saved appearance unchanged before save');

  // Desktop preview with the unsaved draft must not change saved settings.
  await main.getByRole('button', { name: 'معاينة على سطح المكتب' }).click();
  await waitFor(async () => (await runtime()).notificationVisible, 'desktop preview visible');
  const np = await ensureNotifPage();
  await wait(400);
  const draftBg = await cssVar(np, '.notif-card', '--n-bg');
  assert.ok(draftBg.includes('16, 24, 40'), `overlay uses the draft appearance (${draftBg})`);
  await dismissOverlay();
  assert.equal((await state()).settings.notificationAppearance.presetId, 'olive', 'preview did not persist the draft');

  // Discard
  await main.getByRole('button', { name: 'التراجع عن التغييرات' }).click();
  await wait(300);
  bg = await cssVar(main, preview, '--n-bg');
  assert.ok(bg.includes('32, 35, 27'), 'preview back to saved olive after discard');
  assert.equal(await main.locator('.draft-status.is-dirty').count(), 0);

  // Preset + save
  await main.locator('.preset-card', { hasText: 'دافئ' }).click();
  await wait(200);
  await main.getByRole('button', { name: 'حفظ المظهر' }).click();
  await toastShown('تم حفظ مظهر الإشعارات');
  let s = await waitForState((x) => x.settings.notificationAppearance.presetId === 'warm', 'warm preset saved');
  assert.equal(s.settings.notificationAppearance.backgroundColor, '#2B2119');
  await wait(300);
  assert.ok((await cssVar(np, '.notif-card', '--n-bg')).includes('43, 33, 25') || !(await runtime()).notificationVisible);
  await main.locator('.draft-status.is-clean').waitFor();

  // Custom color tweak → preset becomes custom
  await setInputValue(main, 'input[aria-label="لون الخلفية"]', '#112233');
  await wait(250);
  assert.ok((await cssVar(main, preview, '--n-bg')).includes('17, 34, 51'), 'preview reflects custom color');
  assert.ok((await main.locator('.draft-status.is-dirty').count()) === 1);
  await main.getByRole('button', { name: 'حفظ المظهر' }).click();
  s = await waitForState((x) => x.settings.notificationAppearance.backgroundColor === '#112233', 'custom color saved');
  assert.equal(s.settings.notificationAppearance.presetId, 'custom');

  // Font, weight, animation, toggles, sliders
  await main.locator('#notif-font').selectOption('Alexandria');
  await waitForState((x) => x.settings.notificationAppearance.fontFamily === 'Alexandria', 'font (draft)').catch(() => undefined);
  assert.ok((await cssVar(main, preview, '--n-font')).includes('Alexandria'), 'preview font switched');
  await main.locator('.segmented button', { hasText: 'عريض' }).click();
  await wait(150);
  assert.equal(await main.locator(preview).evaluate((el) => getComputedStyle(el).getPropertyValue('--n-weight').trim()), '700');
  await main.locator('.segmented button', { hasText: 'بدون حركة' }).click();
  await wait(150);
  await setRange(main, 'input[aria-label="عرض البطاقة"]', 480);
  await wait(200);
  assert.equal(await main.locator(preview).evaluate((el) => el.offsetWidth), 480, 'preview width 480px');
  await main.getByRole('switch', { name: 'زر الإغلاق' }).click();
  await wait(200);
  assert.equal(await main.locator(`${preview} .notif-close`).count(), 0, 'close button hidden in preview');
  await main.getByRole('switch', { name: 'زر الإغلاق' }).click();
  await wait(200);
  assert.equal(await main.locator(`${preview} .notif-close`).count(), 1);
  await main.getByRole('button', { name: 'حفظ المظهر' }).click();
  s = await waitForState(
    (x) =>
      x.settings.notificationAppearance.fontFamily === 'Alexandria' &&
      x.settings.notificationAppearance.fontWeight === 700 &&
      x.settings.notificationAppearance.animation === 'none' &&
      x.settings.notificationAppearance.width === 480,
    'appearance batch saved',
  );
  assert.equal(s.settings.notificationAppearance.showClose, true);

  // Restore olive preset for the remaining tests.
  await main.locator('.preset-card', { hasText: 'زيتوني' }).click();
  await wait(200);
  await main.getByRole('button', { name: 'حفظ المظهر' }).click();
  await waitForState((x) => x.settings.notificationAppearance.presetId === 'olive' && x.settings.notificationAppearance.width === 400, 'olive restored');
});

await step('settings/appearance: unsaved changes guard tab switching', async () => {
  await main.locator('.preset-card', { hasText: 'بسيط' }).click();
  await wait(200);
  await main.locator('.tab', { hasText: 'الإشعارات' }).click();
  await main.locator('.modal').waitFor();
  assert.ok((await main.locator('.modal-title').innerText()).includes('تغييرات غير محفوظة'));
  await main.locator('.modal-footer .btn-ghost').click();
  await main.locator('.modal').waitFor({ state: 'detached' });
  assert.ok((await main.locator('.tab.is-active').innerText()).includes('المظهر'), 'stayed on appearance tab');

  await main.locator('.tab', { hasText: 'الإشعارات' }).click();
  await main.locator('.modal').waitFor();
  await main.locator('.modal-footer .btn-danger-solid').click();
  await main.locator('.modal').waitFor({ state: 'detached' });
  await wait(350);
  assert.ok((await main.locator('.tab.is-active').innerText()).includes('الإشعارات'), 'left without saving');
  assert.equal((await state()).settings.notificationAppearance.presetId, 'olive', 'draft was not saved');
});

await settingsTab('البيانات');

const backupFile = path.join(workDir, 'backup-test.json');
const dhikrExportFile = path.join(workDir, 'dhikr-export.json');
const widgetExportFile = path.join(workDir, 'widget-export.json');

await step('settings/data: backup export, modification, and import restore round trip', async () => {
  await ev(({ dialog }, target) => {
    globalThis.__origShowSave = dialog.showSaveDialog;
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: target });
  }, backupFile);

  await main.getByRole('button', { name: 'إنشاء نسخة احتياطية' }).click();
  await toastShown('تم حفظ النسخة الاحتياطية');
  assert.equal(fs.existsSync(backupFile), true, 'backup file written');
  const parsed = JSON.parse(fs.readFileSync(backupFile, 'utf8'));
  assert.equal(parsed.format, 'mudhakker-backup');
  assert.equal(parsed.data.dhikr.length, 48);
  assert.equal(parsed.data.widgetItems.length, 3);
  const sAfterExport = await waitForState((x) => Boolean(x.settings.ui.lastBackupAt), 'lastBackupAt updated');
  assert.ok(sAfterExport.settings.ui.lastBackupAt);

  // Diverge from the backup.
  await main.evaluate(() => window.mudhakker.dhikrAdd({ text: 'ذكر أُضيف بعد النسخة الاحتياطية', category: 'general' }));
  await main.evaluate(() => window.mudhakker.updateSettings({ notifications: { intervalMinutes: 30 } }));
  let s = await waitForState((x) => x.dhikr.length === 49 && x.settings.notifications.intervalMinutes === 30, 'state diverged');

  await ev(({ dialog }, target) => {
    globalThis.__origShowOpen = dialog.showOpenDialog;
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [target] });
  }, backupFile);

  await main.getByRole('button', { name: 'استيراد نسخة احتياطية' }).click();
  await main.locator('.modal').waitFor();
  assert.ok((await main.locator('.modal-title').innerText()).includes('استيراد نسخة احتياطية'));
  await main.locator('.modal-footer .btn-danger-solid').click();
  await toastShown('تمت استعادة النسخة الاحتياطية بنجاح');
  s = await waitForState((x) => x.dhikr.length === 48 && x.settings.notifications.intervalMinutes === 15, 'backup restored');
  assert.ok(!s.dhikr.some((d) => d.text.includes('بعد النسخة الاحتياطية')));

  // Invalid backup file is rejected without touching data.
  const badFile = path.join(workDir, 'bad.json');
  fs.writeFileSync(badFile, JSON.stringify({ hello: 'world' }), 'utf8');
  await ev(({ dialog }, target) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [target] });
  }, badFile);
  await main.getByRole('button', { name: 'استيراد نسخة احتياطية' }).click();
  await main.locator('.modal').waitFor();
  await main.locator('.modal-footer .btn-danger-solid').click();
  await toastShown('ليس نسخة احتياطية صالحة');
  assert.equal((await state()).dhikr.length, 48, 'data untouched after invalid import');

  await ev(({ dialog }) => {
    dialog.showSaveDialog = globalThis.__origShowSave;
    dialog.showOpenDialog = globalThis.__origShowOpen;
  });
});

await step('settings/data: export custom dhikr and widget content', async () => {
  await main.evaluate(() => window.mudhakker.dhikrAdd({ text: 'ذكر مخصص للتصدير', category: 'personal', source: 'مصدر تجريبي' }));
  await waitForState((x) => x.dhikr.length === 49, 'custom item for export');

  await ev(({ dialog }, target) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: target });
  }, dhikrExportFile);
  await main.getByRole('button', { name: 'تصدير الأذكار المخصصة' }).click();
  await toastShown('تم تصدير الأذكار المخصصة');
  const dhikrJson = JSON.parse(fs.readFileSync(dhikrExportFile, 'utf8'));
  assert.equal(dhikrJson.format, 'mudhakker-dhikr');
  assert.equal(dhikrJson.items.length, 1);
  assert.equal(dhikrJson.items[0].text, 'ذكر مخصص للتصدير');
  assert.equal(dhikrJson.items[0].kind, 'personal');

  await ev(({ dialog }, target) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: target });
  }, widgetExportFile);
  await main.getByRole('button', { name: 'تصدير محتوى الويدجت' }).click();
  await toastShown('تم تصدير محتوى الويدجت');
  const widgetJson = JSON.parse(fs.readFileSync(widgetExportFile, 'utf8'));
  assert.equal(widgetJson.format, 'mudhakker-widget');
  assert.equal(widgetJson.items.length, 3);
  assert.ok(widgetJson.items.every((i) => typeof i.text === 'string' && i.type));

  await ev(({ dialog }) => {
    dialog.showSaveDialog = globalThis.__origShowSave;
  });
});

await step('settings/data: reset settings keeps user content; full reset wipes everything', async () => {
  // Customize settings then reset only settings.
  await ev(() => globalThis.__mudhakkerTest.app.updateSettings({ notifications: { intervalMinutes: 30, mode: 'quiet' }, general: { launchAtStartup: true } }));
  await waitForState((x) => x.settings.notifications.intervalMinutes === 30, 'settings changed');
  await main.getByRole('button', { name: 'استعادة الإعدادات' }).click();
  await main.locator('.modal').waitFor();
  await main.locator('.modal').getByRole('button', { name: 'استعادة الإعدادات' }).click();
  await main.locator('.modal').waitFor({ state: 'detached' });
  await toastShown('تمت استعادة الإعدادات الافتراضية');
  let s = await waitForState((x) => x.settings.notifications.intervalMinutes === 15 && x.settings.notifications.mode === 'normal', 'settings reset');
  assert.equal(s.settings.general.launchAtStartup, false);
  assert.equal(s.settings.notificationAppearance.presetId, 'olive');
  assert.ok(s.dhikr.some((d) => d.text === 'ذكر مخصص للتصدير'), 'custom dhikr preserved by settings reset');
  assert.equal(s.widgetItems.length, 3, 'widget content preserved by settings reset');

  // Full reset
  await main.getByRole('button', { name: 'إعادة تعيين الكل' }).click();
  await main.locator('.modal').waitFor();
  const dialogText = await main.locator('.modal').innerText();
  assert.ok(dialogText.includes('لا يمكن التراجع'), 'destructive confirmation explains consequences');
  await main.locator('.modal-footer .btn-danger-solid').click();
  await main.locator('.modal').waitFor({ state: 'detached' });
  await toastShown('تمت إعادة تعيين التطبيق بالكامل');
  s = await waitForState((x) => x.dhikr.length === 48 && !x.dhikr.some((d) => d.origin === 'custom'), 'full reset');
  assert.equal(s.widgetItems.length, 3);
  assert.equal(s.settings.notifications.intervalMinutes, 15);
  assert.equal(s.settings.notificationAppearance.presetId, 'olive');
  assert.equal(s.settings.widgetAppearance.presetId, 'olive');
  assert.equal(s.settings.widget.position, null);
});

/* ═══════════════════════════════════════════════════════════════
   PHASE E — persistence, background behaviour, overlay semantics
   ═══════════════════════════════════════════════════════════════ */

console.log('\n== Phase E: persistence, overlay behaviour, single instance ==');

await step('persistence: prepare state, close cleanly, relaunch and verify everything is restored', async () => {
  await main.evaluate(async () => {
    await window.mudhakker.dhikrAdd({ text: 'ذكر محفوظ بعد إعادة التشغيل', category: 'istighfar', source: 'اختبار الحفظ', notes: 'ملاحظة محفوظة' });
    await window.mudhakker.widgetAdd({ type: 'quote', text: 'اقتباس محفوظ للويدجت', source: 'مصدر محفوظ' });
    await window.mudhakker.updateSettings({
      notifications: { intervalMinutes: 10, durationSeconds: 9, mode: 'quiet', lastActiveMode: 'quiet', avoidRepeat: false, selectionMode: 'sequential' },
      widget: { position: { x: 150, y: 100 }, rotationSeconds: 300, compactMode: false },
      general: { restoreSession: true },
    });
  });
  await waitForState((x) => x.dhikr.length === 49 && x.widgetItems.length === 4, 'prepared content');
  await main.evaluate(() => window.mudhakker.dhikrToggle('builtin:general-subhan-wabihamdih', 'favorite'));
  await main.evaluate(() => window.mudhakker.dhikrToggle('builtin:tasbih-allahu-akbar', 'enabled'));
  const boot = await main.evaluate(() => window.mudhakker.getBootstrap());
  const midnight = {
    ...boot.state.settings.notificationAppearance,
    presetId: 'midnight',
    backgroundColor: '#101828',
    textColor: '#F3EFE4',
    accentColor: '#D6B673',
    borderColor: '#2C3A55',
  };
  const warmWidget = {
    ...boot.state.settings.widgetAppearance,
    presetId: 'warm',
    backgroundColor: '#2B2119',
    textColor: '#F6ECDF',
    accentColor: '#D9A05B',
    borderColor: '#4C3B2B',
  };
  await main.evaluate((a) => window.mudhakker.saveNotificationAppearance(a), midnight);
  await main.evaluate((a) => window.mudhakker.saveWidgetAppearance(a), warmWidget);
  await wait(300);
  // The full reset above returned the app to "home"; navigate away and back so the
  // last-section preference is written again and can be verified after relaunch.
  await nav('الرئيسية');
  await wait(200);
  await nav('الإعدادات');
  await settingsTab('عام');
  await waitForState((x) => x.settings.ui.lastSection === 'settings', 'last section saved');
  await wait(300);

  const before = await state();
  const dataFile = path.join(dataDir, 'mudhakker-data.json');
  assert.equal(fs.existsSync(dataFile), true, 'data file exists');
  assert.equal(fs.existsSync(path.join(dataDir, 'mudhakker-data.tmp.json')), false, 'no leftover temp file');
  assert.equal(JSON.parse(fs.readFileSync(dataFile, 'utf8')).dhikr.length, 49);

  await app.close();
  await wait(900);
  await launch();

  const after = await state();
  assert.equal(after.dhikr.length, 49, 'custom dhikr persisted');
  const kept = after.dhikr.find((d) => d.text === 'ذكر محفوظ بعد إعادة التشغيل');
  assert.ok(kept && kept.source === 'اختبار الحفظ' && kept.notes === 'ملاحظة محفوظة' && kept.kind === 'personal');
  assert.equal(after.widgetItems.length, 4);
  assert.ok(after.widgetItems.some((i) => i.text === 'اقتباس محفوظ للويدجت' && i.type === 'quote'));
  assert.equal(after.dhikr.find((d) => d.id === 'builtin:general-subhan-wabihamdih').favorite, true, 'built-in preference persisted');
  assert.equal(after.dhikr.find((d) => d.id === 'builtin:tasbih-allahu-akbar').enabled, false, 'built-in disabled state persisted');
  assert.equal(after.settings.notifications.intervalMinutes, 10);
  assert.equal(after.settings.notifications.durationSeconds, 9);
  assert.equal(after.settings.notifications.mode, 'quiet');
  assert.equal(after.settings.notifications.selectionMode, 'sequential');
  assert.equal(after.settings.notifications.avoidRepeat, false);
  assert.equal(after.settings.notificationAppearance.presetId, 'midnight');
  assert.equal(after.settings.widgetAppearance.presetId, 'warm');
  assert.deepEqual(after.settings.widget.position, { x: 150, y: 100 });
  assert.deepEqual(before.settings.widget.position, { x: 150, y: 100 });

  await wait(500);
  const w = await winInfo(WIDGET_TITLE);
  assert.equal(w.bounds.x, 150, 'widget restored at remembered X');
  assert.equal(w.bounds.y, 100, 'widget restored at remembered Y');
  assert.ok((await cssVar(widgetPage, '.widget-card', '--w-bg')).includes('43, 33, 25'), 'widget appearance restored');
  assert.equal(await winCount(), 2);
  // Restore session opened the last section (settings).
  assert.ok((await main.locator('.nav-item.is-active').innerText()).includes('الإعدادات'), 'session restored to last section');
});

await step('single instance: launching again focuses the running app', async () => {
  await ev(() => globalThis.__mudhakkerTest.hideMain());
  await wait(300);
  assert.equal((await winInfo(MAIN_TITLE)).visible, false);
  // Playwright sets ELECTRON_RUN_AS_NODE=1 for the test process; a real user launch does not.
  const childEnv = { ...process.env, MUDHAKKER_TEST: '1', MUDHAKKER_DATA_DIR: dataDir };
  delete childEnv.ELECTRON_RUN_AS_NODE;
  const child = spawn(electronPath, ['.'], {
    cwd: root,
    env: childEnv,
    stdio: 'ignore',
  });
  const exitCode = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('second instance did not exit')), 20000);
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve(code);
    });
    child.on('error', reject);
  });
  assert.ok(exitCode === 0 || exitCode === null, `second instance exited (code ${exitCode})`);
  await wait(900);
  const m = await winInfo(MAIN_TITLE);
  assert.equal(m.visible, true, 'second launch surfaced the existing main window');
  assert.equal(await winCount(), 2, 'second instance did not create extra windows');
});

await step('close to tray: closing the main window hides it while engine + widget keep running', async () => {
  const windowsBeforeClose = await winCount();
  await ev(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x.getTitle() === 'مُذَكِّر');
    w.close();
  });
  await wait(500);
  const m = await winInfo(MAIN_TITLE);
  assert.ok(m, 'main window still exists');
  assert.equal(m.visible, false, 'main window hidden, not destroyed');
  assert.equal(await winCount(), windowsBeforeClose, 'no window created or destroyed by closing to tray');
  const rt = await runtime();
  assert.ok(rt.nextAt && rt.nextAt > Date.now(), 'scheduler still armed while window is hidden');
  assert.equal((await winInfo(WIDGET_TITLE)).visible, true, 'widget still visible');

  // A scheduled notification still fires while the main window is hidden.
  await ev(() => globalThis.__mudhakkerTest.fireScheduled());
  await waitFor(async () => (await runtime()).notificationVisible, 'notification while hidden');
  const np = await ensureNotifPage();
  await wait(400);
  const text = (await np.locator('.notif-text').innerText()).trim();
  assert.ok(text.length > 3, 'notification shows dhikr text');
  assert.equal((await winInfo(MAIN_TITLE)).visible, false, 'main window stays hidden');
  const overlay = await notifInfo();
  assert.equal(overlay.focused, false, 'overlay never takes focus');
  await dismissOverlay();

  await ev(() => globalThis.__mudhakkerTest.showMain());
  await wait(500);
  assert.equal((await winInfo(MAIN_TITLE)).visible, true, 'main window can be shown again');
});

await step('sleep/resume: suspend clears timers and resume starts a fresh cycle with no backlog', async () => {
  await ev(() => globalThis.__mudhakkerTest.suspend());
  let rt = await runtime();
  assert.equal(rt.nextAt, null, 'no timer while suspended');
  await wait(600);
  assert.equal((await runtime()).notificationVisible, false, 'nothing fires while suspended');
  const t0 = Date.now();
  await ev(() => globalThis.__mudhakkerTest.resume());
  rt = await runtime();
  assert.ok(rt.nextAt, 'timer re-armed after resume');
  // Mode is quiet (interval 10 → 20 effective minutes): a full fresh cycle from now.
  const delta = rt.nextAt - t0;
  assert.ok(delta > 19.5 * 60000 && delta <= 20 * 60000 + 2500, `fresh cycle after resume (delta ${Math.round(delta / 60000)} min)`);
  assert.equal(rt.notificationVisible, false, 'no missed notification replayed after resume');
});

await step('notification overlay: single window, non-focusable, top-right, no accumulation, auto & manual dismiss', async () => {
  // Normalize settings for predictable timing: normal mode, 15 min, 3s duration.
  await ev(() => globalThis.__mudhakkerTest.app.updateSettings({
    notifications: { enabled: true, mode: 'normal', lastActiveMode: 'normal', intervalMinutes: 15, durationSeconds: 3, selectionMode: 'random', avoidRepeat: true, favoritesOnly: false, position: 'top-right', monitorId: 'primary', categories: ['general', 'morning', 'evening', 'istighfar', 'salawat', 'tasbih', 'personal'], quietHours: { enabled: false, start: '22:00', end: '06:00' } },
    widget: { rotationSeconds: 300, pinnedId: null },
  }));
  await wait(300);

  // Focus the main window and remember what is focused before the notification appears.
  await ev(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x.getTitle() === 'مُذَكِّر');
    w.show();
    w.focus();
  });
  await wait(500);
  const focusedBefore = await ev(({ BrowserWindow }) => BrowserWindow.getFocusedWindow()?.getTitle() ?? null);

  const wa = await ev(({ screen }) => screen.getPrimaryDisplay().workArea);
  await fireAndWaitVisible();
  const info = await notifInfo();
  assert.ok(info, 'overlay window exists');
  assert.equal(info.visible, true);
  assert.equal(info.focusable, false, 'overlay is not focusable');
  assert.equal(info.alwaysOnTop, true);
  assert.equal(info.focused, false, 'overlay is not focused');
  const focusedAfter = await ev(({ BrowserWindow }) => BrowserWindow.getFocusedWindow()?.getTitle() ?? null);
  assert.notEqual(focusedAfter, OVERLAY_TITLE, 'focus did not move to the overlay');
  if (focusedBefore) assert.equal(focusedAfter, focusedBefore, 'previously focused window kept focus');
  assert.equal(await winCount(), 3, 'exactly one overlay window (main + widget + overlay)');
  assert.equal(info.bounds.x + info.bounds.width, wa.x + wa.width - 16, 'overlay docked to the right edge with 16px margin');
  assert.equal(info.bounds.y, wa.y + 16, 'overlay at the top with 16px margin');

  const np = await ensureNotifPage();
  const text1 = (await np.locator('.notif-text').innerText()).trim();
  assert.ok(text1.length > 3);
  assert.ok((await np.locator('.notif-card').getAttribute('dir')) === 'rtl', 'notification is RTL');

  // Firing again replaces the content in the same window (never accumulates).
  await wait(500);
  await fireAndWaitVisible();
  await wait(300);
  const text2 = (await np.locator('.notif-text').innerText()).trim();
  assert.equal(await winCount(), 3, 'still only one overlay window after a second notification');
  assert.notEqual(text2, text1, 'avoid-repeat picks a different dhikr');

  // Auto-dismiss after the configured duration.
  const hiddenAt = Date.now();
  await waitOverlayHidden(6000);
  assert.ok(Date.now() - hiddenAt >= 1500, 'stayed visible for its duration');
  const afterHide = await notifInfo();
  assert.equal(afterHide.visible, false, 'overlay window hidden after auto-dismiss');
  assert.equal(afterHide.bounds.width, info.bounds.width, 'overlay window reused, not recreated');

  // Manual dismiss via the close button in the overlay.
  await fireAndWaitVisible();
  await np.locator('.notif-close').click({ force: true });
  await waitOverlayHidden(2500);
  assert.equal((await notifInfo()).visible, false, 'closed manually');
});

await step('overlay click-through: only interactive elements capture the mouse', async () => {
  await fireAndWaitVisible();
  const np = await ensureNotifPage();
  assert.equal(await ev(() => globalThis.__mudhakkerTest.overlay.ignoringMouse), true, 'click-through by default');
  const box = await np.locator('.notif-close').boundingBox();
  assert.ok(box, 'close button has a box');
  await np.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await wait(300);
  assert.equal(await ev(() => globalThis.__mudhakkerTest.overlay.ignoringMouse), false, 'interactive area captures the mouse');
  const textBox = await np.locator('.notif-text').boundingBox();
  await np.mouse.move(textBox.x + 10, textBox.y + 10);
  await wait(300);
  assert.equal(await ev(() => globalThis.__mudhakkerTest.overlay.ignoringMouse), false, 'card content stays clickable (text can be selected)');
  // The transparent margin around the card belongs to the window but not to the content.
  await np.mouse.move(5, 5);
  await wait(300);
  assert.equal(await ev(() => globalThis.__mudhakkerTest.overlay.ignoringMouse), true, 'area outside the card passes clicks through');
  await dismissOverlay();
});

await step('idle resource usage stays low and no duplicate windows accumulate', async () => {
  await wait(5000);
  const metrics = await ev(({ app: electronApp }) =>
    electronApp.getAppMetrics().map((m) => ({ type: m.type, pid: m.pid, memKB: m.memory.workingSetSize, cpu: m.cpu.percentCPUUsage })),
  );
  const totalMemMB = metrics.reduce((sum, m) => sum + m.memKB, 0) / 1024;
  const totalCpu = metrics.reduce((sum, m) => sum + m.cpu, 0);
  notes.push(`Idle metrics: ${metrics.length} processes, ${totalMemMB.toFixed(1)} MB working set, ${totalCpu.toFixed(1)}% CPU (sampled)`);
  console.log(`        processes=${metrics.length} memory=${totalMemMB.toFixed(1)}MB cpu=${totalCpu.toFixed(1)}%`);
  assert.ok(totalMemMB < 900, `idle memory reasonable (${totalMemMB.toFixed(1)} MB)`);
  assert.equal(await winCount(), 3, 'no duplicate windows after many notifications');
  const s = await state();
  assert.equal(s.settings.notifications.enabled, true);
});

/* ───────────────────────────── Cleanup & summary ───────────────────────────── */

try {
  await app.close();
} catch {
  // ignore
}
await wait(600);
fs.rmSync(dataDir, { recursive: true, force: true });
fs.rmSync(workDir, { recursive: true, force: true });

console.log('\n──────────── Summary ────────────');
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}`);
console.log(`\n${results.length - failures}/${results.length} checks passed.`);
if (notes.length) {
  console.log('\nNotes:');
  for (const n of notes) console.log(`- ${n}`);
}
if (logs.length) {
  console.log('\nMain/renderer console errors captured:');
  for (const l of logs.slice(0, 20)) console.log(`- ${l}`);
}
if (pageErrors.length) {
  console.log('\nUncaught renderer errors:');
  for (const l of pageErrors.slice(0, 20)) console.log(`- ${l}`);
}
process.exit(failures > 0 || pageErrors.length > 0 ? 1 : 0);
