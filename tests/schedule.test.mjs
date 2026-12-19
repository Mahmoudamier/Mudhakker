// Unit tests for the pure scheduling logic (src/shared/schedule.ts).
// Run: npm run build:main && npm run test:unit
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const s = require(path.join(root, 'dist', 'test', 'schedule.cjs'));

const at = (y, mo, d, h, mi) => new Date(y, mo - 1, d, h, mi, 0, 0);

const baseNotifications = (overrides = {}) => ({
  enabled: true,
  intervalMinutes: 15,
  durationSeconds: 12,
  selectionMode: 'random',
  categories: ['general', 'morning', 'evening', 'istighfar', 'salawat', 'tasbih', 'personal'],
  favoritesOnly: false,
  avoidRepeat: true,
  quietHours: { enabled: false, start: '22:00', end: '06:00' },
  mode: 'normal',
  lastActiveMode: 'normal',
  position: 'top-right',
  customPosition: { xPercent: 50, yPercent: 28 },
  monitorId: 'primary',
  timeWindows: { morning: { start: '05:00', end: '10:00' }, evening: { start: '16:00', end: '21:00' } },
  shortcutEnabled: false,
  ...overrides,
});

const item = (id, over = {}) => ({
  id,
  text: `نص ${id}`,
  category: 'general',
  kind: 'prophetic',
  origin: 'builtin',
  enabled: true,
  favorite: false,
  allowNotification: true,
  order: 1,
  ...over,
});

test('time helpers: parsing, formatting and ranges', () => {
  assert.equal(s.timeToMinutes('00:00'), 0);
  assert.equal(s.timeToMinutes('23:59'), 1439);
  assert.equal(s.timeToMinutes('24:00'), null);
  assert.equal(s.timeToMinutes('9:05'), null);
  assert.equal(s.timeToMinutes('ab:cd'), null);
  assert.equal(s.minutesToTime(0), '00:00');
  assert.equal(s.minutesToTime(1439), '23:59');
  assert.equal(s.minutesToTime(1440), '00:00');
  assert.equal(s.minutesToTime(-1), '23:59');

  assert.equal(s.isTimeInRange(600, 300, 600), false, 'end is exclusive');
  assert.equal(s.isTimeInRange(300, 300, 600), true, 'start is inclusive');
  assert.equal(s.isTimeInRange(23 * 60 + 30, 22 * 60, 6 * 60), true, 'overnight range');
  assert.equal(s.isTimeInRange(2 * 60, 22 * 60, 6 * 60), true, 'overnight range after midnight');
  assert.equal(s.isTimeInRange(12 * 60, 22 * 60, 6 * 60), false);
  assert.equal(s.isTimeInRange(100, 100, 100), false, 'equal bounds are invalid');
});

test('quiet hours: detection and end time', () => {
  const quiet = { enabled: true, start: '22:00', end: '06:00' };
  assert.equal(s.isInQuietHours(at(2026, 3, 10, 23, 30), quiet), true);
  assert.equal(s.isInQuietHours(at(2026, 3, 10, 5, 59), quiet), true);
  assert.equal(s.isInQuietHours(at(2026, 3, 10, 6, 0), quiet), false);
  assert.equal(s.isInQuietHours(at(2026, 3, 10, 12, 0), quiet), false);
  assert.equal(s.isInQuietHours(at(2026, 3, 10, 23, 30), { ...quiet, enabled: false }), false);

  const end1 = s.getQuietHoursEnd(at(2026, 3, 10, 23, 30), quiet);
  assert.equal(end1.getTime(), at(2026, 3, 11, 6, 0).getTime());
  const end2 = s.getQuietHoursEnd(at(2026, 3, 10, 2, 0), quiet);
  assert.equal(end2.getTime(), at(2026, 3, 10, 6, 0).getTime());
});

test('computeNextTrigger: disabled, paused and basic interval', () => {
  const now = at(2026, 3, 10, 12, 0).getTime();
  assert.deepEqual(s.computeNextTrigger(now, baseNotifications({ enabled: false })), { nextAt: null, cycleMs: 0 });
  assert.deepEqual(s.computeNextTrigger(now, baseNotifications({ mode: 'paused' })), { nextAt: null, cycleMs: 0 });

  const normal = s.computeNextTrigger(now, baseNotifications({ intervalMinutes: 15 }));
  assert.equal(normal.nextAt, now + 15 * 60_000);
  assert.equal(normal.cycleMs, 15 * 60_000);

  const quiet = s.computeNextTrigger(now, baseNotifications({ mode: 'quiet', intervalMinutes: 15 }));
  assert.equal(quiet.nextAt, now + 30 * 60_000, 'quiet mode doubles the interval');
  assert.equal(quiet.cycleMs, 30 * 60_000);
});

test('computeNextTrigger: skips quiet hours and lands on their end', () => {
  const quietHours = { enabled: true, start: '22:00', end: '06:00' };
  const beforeQuiet = at(2026, 3, 10, 21, 50).getTime();
  const r1 = s.computeNextTrigger(beforeQuiet, baseNotifications({ intervalMinutes: 15, quietHours }));
  assert.equal(r1.nextAt, at(2026, 3, 11, 6, 0).getTime(), 'jumps over the quiet window');
  assert.equal(r1.cycleMs, r1.nextAt - beforeQuiet);

  const inQuiet = at(2026, 3, 10, 23, 50).getTime();
  const r2 = s.computeNextTrigger(inQuiet, baseNotifications({ intervalMinutes: 15, quietHours }));
  assert.equal(r2.nextAt, at(2026, 3, 11, 6, 0).getTime());

  const afterQuiet = at(2026, 3, 11, 6, 5).getTime();
  const r3 = s.computeNextTrigger(afterQuiet, baseNotifications({ intervalMinutes: 15, quietHours }));
  assert.equal(r3.nextAt, afterQuiet + 15 * 60_000, 'normal interval outside quiet hours');

  const quietDisabled = s.computeNextTrigger(beforeQuiet, baseNotifications({ intervalMinutes: 15, quietHours: { ...quietHours, enabled: false } }));
  assert.equal(quietDisabled.nextAt, beforeQuiet + 15 * 60_000);
});

test('effective interval and duration per mode', () => {
  assert.equal(s.getEffectiveIntervalMinutes({ notifications: baseNotifications({ intervalMinutes: 15 }) }), 15);
  assert.equal(s.getEffectiveIntervalMinutes({ notifications: baseNotifications({ intervalMinutes: 15, mode: 'quiet' }) }), 30);
  assert.equal(s.getEffectiveDurationMs({ notifications: baseNotifications({ durationSeconds: 12 }) }), 12000);
  assert.equal(s.getEffectiveDurationMs({ notifications: baseNotifications({ durationSeconds: 12, mode: 'quiet' }) }), 7200);
  assert.equal(s.getEffectiveDurationMs({ notifications: baseNotifications({ durationSeconds: 3, mode: 'quiet' }) }), 2500, 'never shorter than 2.5s');
});

test('category eligibility: anytime, time windows and never', () => {
  const n = baseNotifications();
  assert.equal(s.isCategoryEligibleAt('general', n, at(2026, 3, 10, 3, 0)), true);
  assert.equal(s.isCategoryEligibleAt('after-prayer', n, at(2026, 3, 10, 12, 0)), false);
  assert.equal(s.isCategoryEligibleAt('morning', n, at(2026, 3, 10, 4, 59)), false);
  assert.equal(s.isCategoryEligibleAt('morning', n, at(2026, 3, 10, 5, 0)), true);
  assert.equal(s.isCategoryEligibleAt('morning', n, at(2026, 3, 10, 9, 59)), true);
  assert.equal(s.isCategoryEligibleAt('morning', n, at(2026, 3, 10, 10, 0)), false);
  assert.equal(s.isCategoryEligibleAt('morning', n, at(2026, 3, 10, 17, 0)), false, 'morning adhkar are not all-day');
  assert.equal(s.isCategoryEligibleAt('evening', n, at(2026, 3, 10, 17, 0)), true);
  assert.equal(s.isCategoryEligibleAt('evening', n, at(2026, 3, 10, 8, 0)), false, 'evening adhkar are not all-day');
  assert.equal(s.isCategoryEligibleAt('evening', n, at(2026, 3, 10, 21, 0)), false);
  // Custom windows are respected.
  const custom = baseNotifications({ timeWindows: { morning: { start: '04:00', end: '07:00' }, evening: { start: '18:00', end: '23:30' } } });
  assert.equal(s.isCategoryEligibleAt('morning', custom, at(2026, 3, 10, 6, 30)), true);
  assert.equal(s.isCategoryEligibleAt('morning', custom, at(2026, 3, 10, 8, 0)), false);
  assert.equal(s.isCategoryEligibleAt('evening', custom, at(2026, 3, 10, 23, 0)), true);
});

test('item eligibility filters and pool ordering / dedupe', () => {
  const noon = at(2026, 3, 10, 12, 0);
  const n = baseNotifications();
  const items = [
    item('a', { category: 'tasbih', order: 2, text: 'ذكر مشترك' }),
    item('b', { category: 'general', order: 3 }),
    item('c', { category: 'general', order: 1 }),
    item('d', { category: 'general', order: 2, text: '  ذكر   مشترك ' }),
    item('e', { category: 'morning', order: 1 }),
    item('f', { category: 'after-prayer', order: 1 }),
    item('g', { category: 'general', order: 4, enabled: false }),
    item('h', { category: 'general', order: 5, allowNotification: false }),
    item('i', { category: 'salawat', order: 1, favorite: true }),
  ];
  const pool = s.getEligiblePool(items, n, noon);
  assert.deepEqual(pool.map((x) => x.id), ['c', 'd', 'b', 'i'], 'category order then item order; duplicates removed (first in order wins); disabled/never/window excluded');

  const favOnly = s.getEligiblePool(items, { ...n, favoritesOnly: true }, noon);
  assert.deepEqual(favOnly.map((x) => x.id), ['i']);

  const noGeneral = s.getEligiblePool(items, { ...n, categories: ['salawat', 'tasbih'] }, noon);
  assert.deepEqual(noGeneral.map((x) => x.id), ['i', 'a']);

  const morning = s.getEligiblePool(items, n, at(2026, 3, 10, 6, 30));
  assert.ok(morning.some((x) => x.id === 'e'), 'morning items appear inside their window');
  assert.ok(!morning.some((x) => x.id === 'f'), 'after-prayer never appears');
});

test('pickNextItem: sequential, random, avoid-repeat', () => {
  const pool = [item('a'), item('b'), item('c')];
  assert.equal(s.pickNextItem([], 'random', null, true), null);
  assert.equal(s.pickNextItem([item('only')], 'sequential', null, true).id, 'only');

  assert.equal(s.pickNextItem(pool, 'sequential', null, true).id, 'a');
  assert.equal(s.pickNextItem(pool, 'sequential', 'a', true).id, 'b');
  assert.equal(s.pickNextItem(pool, 'sequential', 'c', true).id, 'a', 'wraps around');

  // Random with avoidRepeat: never returns the last item while alternatives exist.
  for (const r of [0, 0.34, 0.67, 0.999]) {
    const picked = s.pickNextItem(pool, 'random', 'b', true, () => r);
    assert.notEqual(picked.id, 'b');
  }
  // Random without avoidRepeat can return any candidate.
  assert.equal(s.pickNextItem(pool, 'random', 'b', false, () => 0.5).id, 'b');
  // Deterministic bounds.
  assert.equal(s.pickNextItem(pool, 'random', null, true, () => 0).id, 'a');
  assert.equal(s.pickNextItem(pool, 'random', null, true, () => 0.9999).id, 'c');
});

test('widget item ordering and stepping', () => {
  const items = [
    { id: 'w2', text: 'b', type: 'note', enabled: true, favorite: false, order: 2 },
    { id: 'w1', text: 'a', type: 'dhikr', enabled: true, favorite: false, order: 1 },
    { id: 'w3', text: 'c', type: 'verse', enabled: false, favorite: false, order: 3 },
    { id: 'w4', text: 'd', type: 'quote', enabled: true, favorite: false, order: 4 },
  ];
  assert.deepEqual(s.getEnabledWidgetItems(items).map((i) => i.id), ['w1', 'w2', 'w4']);

  assert.equal(s.pickNextWidgetItem(items, 'w1', 'sequential', 1).id, 'w2');
  assert.equal(s.pickNextWidgetItem(items, 'w4', 'sequential', 1).id, 'w1', 'wraps forward');
  assert.equal(s.pickNextWidgetItem(items, 'w1', 'sequential', -1).id, 'w4', 'wraps backward');
  assert.equal(s.pickNextWidgetItem(items, null, 'sequential', 1).id, 'w1');
  assert.equal(s.pickNextWidgetItem(items, 'w1', 'random', 1, () => 0).id, 'w2', 'random never picks the current item');
  assert.equal(s.pickNextWidgetItem(items, 'w1', 'random', 1, () => 0.999).id, 'w4');
  assert.equal(s.pickNextWidgetItem(items.filter((i) => !i.enabled), 'w1', 'sequential', 1), null);
});

test('Arabic duration and countdown formatting', () => {
  assert.equal(s.formatArabicDuration(12), '12 ثانية');
  assert.equal(s.formatArabicDuration(2), 'ثانيتان');
  assert.equal(s.formatArabicDuration(1), 'ثانية');
  assert.equal(s.formatArabicDuration(60), 'دقيقة');
  assert.equal(s.formatArabicDuration(120), 'دقيقتان');
  assert.equal(s.formatArabicDuration(15 * 60), '15 دقيقة');
  assert.equal(s.formatArabicDuration(11 * 60), '11 دقيقة');
  assert.equal(s.formatArabicDuration(3600), 'ساعة');
  assert.equal(s.formatArabicDuration(7200), 'ساعتان');
  assert.equal(s.formatArabicDuration(3660), 'ساعة ودقيقة');
  assert.equal(s.formatArabicDuration(45, 'short'), '45 ث');
  assert.equal(s.formatArabicDuration(60, 'short'), '1 د');
  assert.equal(s.formatArabicDuration(90, 'short'), '1 د 30 ث');
  assert.equal(s.formatArabicDuration(300, 'short'), '5 د');
  assert.equal(s.formatArabicDuration(3600, 'short'), '1 س');

  assert.equal(s.formatCountdown(0), '00:00');
  assert.equal(s.formatCountdown(-5000), '00:00');
  assert.equal(s.formatCountdown(1000), '00:01');
  assert.equal(s.formatCountdown(65_000), '01:05');
  assert.equal(s.formatCountdown(59 * 60_000 + 59_000), '59:59');
  assert.equal(s.formatCountdown(61 * 60_000), '61:00');
});
