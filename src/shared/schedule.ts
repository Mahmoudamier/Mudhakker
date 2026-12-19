import { CATEGORIES, CATEGORY_MAP } from './categories';
import type {
  AppSettings,
  CategoryId,
  DhikrItem,
  NotificationsSettings,
  SelectionMode,
  TimeWindow,
  WidgetItem,
} from './types';

export const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function timeToMinutes(value: string): number | null {
  const m = TIME_RE.exec(value);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function minutesToTime(total: number): string {
  const normalized = ((Math.round(total) % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function dateToMinutes(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

export function isTimeInRange(nowMinutes: number, startMinutes: number, endMinutes: number): boolean {
  if (startMinutes === endMinutes) return false;
  if (startMinutes < endMinutes) {
    return nowMinutes >= startMinutes && nowMinutes < endMinutes;
  }
  return nowMinutes >= startMinutes || nowMinutes < endMinutes;
}

export function isInWindow(date: Date, window: TimeWindow): boolean {
  const start = timeToMinutes(window.start);
  const end = timeToMinutes(window.end);
  if (start === null || end === null) return false;
  return isTimeInRange(dateToMinutes(date), start, end);
}

export function isInQuietHours(date: Date, quiet: NotificationsSettings['quietHours']): boolean {
  if (!quiet.enabled) return false;
  const start = timeToMinutes(quiet.start);
  const end = timeToMinutes(quiet.end);
  if (start === null || end === null || start === end) return false;
  return isTimeInRange(dateToMinutes(date), start, end);
}

export function getNextOccurrenceOfTime(from: Date, minutes: number): Date {
  const next = new Date(from.getTime());
  next.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  if (next.getTime() <= from.getTime()) {
    next.setDate(next.getDate() + 1);
  }
  return next;
}

/** Returns the next moment quiet hours end, starting from a date that is inside quiet hours. */
export function getQuietHoursEnd(from: Date, quiet: NotificationsSettings['quietHours']): Date {
  const end = timeToMinutes(quiet.end);
  if (end === null) return new Date(from.getTime());
  return getNextOccurrenceOfTime(from, end);
}

export function getEffectiveIntervalMinutes(settings: Pick<AppSettings, 'notifications'>): number {
  const n = settings.notifications;
  return Math.max(1, n.intervalMinutes) * (n.mode === 'quiet' ? 2 : 1);
}

export function getEffectiveDurationMs(settings: Pick<AppSettings, 'notifications'>): number {
  const n = settings.notifications;
  const factor = n.mode === 'quiet' ? 0.6 : 1;
  return Math.max(2500, Math.round(n.durationSeconds * 1000 * factor));
}

export function computeNextTrigger(
  nowMs: number,
  notifications: NotificationsSettings,
): { nextAt: number | null; cycleMs: number } {
  if (!notifications.enabled || notifications.mode === 'paused') {
    return { nextAt: null, cycleMs: 0 };
  }
  const intervalMs = Math.max(1, notifications.intervalMinutes) * 60_000 * (notifications.mode === 'quiet' ? 2 : 1);
  let candidate = nowMs + intervalMs;

  const quiet = notifications.quietHours;
  const start = timeToMinutes(quiet.start);
  const end = timeToMinutes(quiet.end);
  if (quiet.enabled && start !== null && end !== null && start !== end) {
    // Move out of quiet hours; repeat defensively in case the jump lands in quiet hours again.
    for (let i = 0; i < 4; i += 1) {
      const candidateDate = new Date(candidate);
      if (!isInQuietHours(candidateDate, quiet)) break;
      const quietEnd = getQuietHoursEnd(candidateDate, quiet);
      const nextCandidate = quietEnd.getTime();
      if (nextCandidate <= candidate) break;
      candidate = nextCandidate;
    }
  }

  return { nextAt: candidate, cycleMs: candidate - nowMs };
}

export function isCategoryEligibleAt(
  category: CategoryId,
  notifications: NotificationsSettings,
  date: Date,
): boolean {
  const def = CATEGORY_MAP[category];
  if (!def) return false;
  if (def.policy === 'never') return false;
  if (def.policy === 'window') {
    const key = def.windowKey;
    if (!key) return false;
    return isInWindow(date, notifications.timeWindows[key]);
  }
  return true;
}

export function isItemEligibleAt(
  item: DhikrItem,
  notifications: NotificationsSettings,
  date: Date,
): boolean {
  if (!item.enabled || !item.allowNotification) return false;
  if (!notifications.categories.includes(item.category)) return false;
  if (notifications.favoritesOnly && !item.favorite) return false;
  return isCategoryEligibleAt(item.category, notifications, date);
}

const CATEGORY_ORDER: Record<CategoryId, number> = CATEGORIES.reduce(
  (acc, c, index) => {
    acc[c.id] = index;
    return acc;
  },
  {} as Record<CategoryId, number>,
);

export function normalizeForDedupe(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** Eligible items at a given moment, in stable sequential order, deduplicated by text. */
export function getEligiblePool(
  dhikr: DhikrItem[],
  notifications: NotificationsSettings,
  date: Date,
): DhikrItem[] {
  const eligible = dhikr
    .filter((item) => isItemEligibleAt(item, notifications, date))
    .sort((a, b) => {
      const cat = (CATEGORY_ORDER[a.category] ?? 99) - (CATEGORY_ORDER[b.category] ?? 99);
      if (cat !== 0) return cat;
      if (a.order !== b.order) return a.order - b.order;
      return a.id.localeCompare(b.id);
    });

  const seen = new Set<string>();
  const pool: DhikrItem[] = [];
  for (const item of eligible) {
    const key = normalizeForDedupe(item.text);
    if (seen.has(key)) continue;
    seen.add(key);
    pool.push(item);
  }
  return pool;
}

export function pickNextItem(
  pool: DhikrItem[],
  selectionMode: SelectionMode,
  lastShownId: string | null,
  avoidRepeat: boolean,
  random: () => number = Math.random,
): DhikrItem | null {
  if (pool.length === 0) return null;
  if (pool.length === 1) return pool[0];

  if (selectionMode === 'sequential') {
    const idx = lastShownId ? pool.findIndex((item) => item.id === lastShownId) : -1;
    return pool[(idx + 1) % pool.length];
  }

  let candidates = pool;
  if (avoidRepeat && lastShownId) {
    const filtered = pool.filter((item) => item.id !== lastShownId);
    if (filtered.length > 0) candidates = filtered;
  }
  const index = Math.min(candidates.length - 1, Math.floor(random() * candidates.length));
  return candidates[index];
}

export function getEnabledWidgetItems(items: WidgetItem[]): WidgetItem[] {
  return items.filter((i) => i.enabled).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}

/** Next widget item for automatic rotation or manual stepping. */
export function pickNextWidgetItem(
  items: WidgetItem[],
  currentId: string | null,
  mode: SelectionMode,
  direction: 1 | -1 = 1,
  random: () => number = Math.random,
): WidgetItem | null {
  const enabled = getEnabledWidgetItems(items);
  if (enabled.length === 0) return null;
  if (enabled.length === 1) return enabled[0];

  if (mode === 'random' && direction === 1) {
    const others = enabled.filter((item) => item.id !== currentId);
    const candidates = others.length > 0 ? others : enabled;
    return candidates[Math.min(candidates.length - 1, Math.floor(random() * candidates.length))];
  }

  const idx = currentId ? enabled.findIndex((item) => item.id === currentId) : -1;
  if (idx === -1) return direction === 1 ? enabled[0] : enabled[enabled.length - 1];
  return enabled[(idx + direction + enabled.length) % enabled.length];
}

export function formatArabicDuration(totalSeconds: number, style: 'long' | 'short' = 'long'): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;

  const unit = (n: number, one: string, two: string, few: string, many: string) => {
    if (n === 1) return one;
    if (n === 2) return two;
    if (n >= 3 && n <= 10) return `${n} ${few}`;
    return `${n} ${many}`;
  };

  if (style === 'short') {
    if (hours > 0) {
      const rest = minutes > 0 ? ` و${minutes} د` : '';
      return `${hours} س${rest}`;
    }
    if (minutes > 0) return seconds > 0 ? `${minutes} د ${seconds} ث` : `${minutes} د`;
    return `${seconds} ث`;
  }

  if (hours > 0) {
    const h = unit(hours, 'ساعة', 'ساعتان', 'ساعات', 'ساعة');
    if (minutes === 0) return h;
    return `${h} و${unit(minutes, 'دقيقة', 'دقيقتان', 'دقائق', 'دقيقة')}`;
  }
  if (minutes > 0) {
    const m = unit(minutes, 'دقيقة', 'دقيقتان', 'دقائق', 'دقيقة');
    if (seconds === 0) return m;
    return `${m} و${unit(seconds, 'ثانية', 'ثانيتان', 'ثوانٍ', 'ثانية')}`;
  }
  return unit(seconds, 'ثانية', 'ثانيتان', 'ثوانٍ', 'ثانية');
}

export function formatCountdown(remainingMs: number): string {
  const total = Math.max(0, Math.ceil(remainingMs / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatTimeLabel(hhmm: string): string {
  return hhmm;
}
