import { CATEGORY_MAP, KIND_LABELS } from '../shared/categories';
import {
  computeNextTrigger,
  getEffectiveDurationMs,
  getEffectiveIntervalMinutes,
  getEligiblePool,
  isInQuietHours,
  pickNextItem,
} from '../shared/schedule';
import type { AppState, DhikrItem, NotificationAppearance, NotificationPayload, RuntimeInfo } from '../shared/types';
import type { OverlayController } from './windows';
import type { Store } from './store';

export class NotificationScheduler {
  private timer: NodeJS.Timeout | null = null;
  private nextAt: number | null = null;
  private cycleMs = 0;
  private lastShownId: string | null = null;
  private suspended = false;

  constructor(
    private readonly store: Store,
    private readonly overlay: OverlayController,
    private readonly onRuntimeChange: () => void,
    private readonly getShortcutState: () => { registered: boolean; accelerator: string },
  ) {}

  getRuntime(): RuntimeInfo {
    const state = this.store.getState();
    const n = state.settings.notifications;
    const now = new Date();
    const shortcut = this.getShortcutState();
    return {
      nextAt: this.nextAt,
      cycleMs: this.cycleMs,
      effectiveIntervalMs: getEffectiveIntervalMinutes(state.settings) * 60_000,
      effectiveDurationMs: getEffectiveDurationMs(state.settings),
      eligibleCount: getEligiblePool(state.dhikr, n, now).length,
      inQuietHours: n.enabled && n.mode !== 'paused' && isInQuietHours(now, n.quietHours),
      shortcutRegistered: shortcut.registered,
      shortcutAccelerator: shortcut.accelerator,
      notificationVisible: this.overlay.isVisible(),
    };
  }

  emitRuntime(): void {
    this.onRuntimeChange();
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private arm(delayMs: number): void {
    this.clearTimer();
    const delay = Math.max(0, Math.min(delayMs, 2_147_000_000));
    this.timer = setTimeout(() => this.onTimer(), delay);
  }

  start(): void {
    this.suspended = false;
    this.reschedule();
  }

  stop(): void {
    this.clearTimer();
    this.nextAt = null;
    this.cycleMs = 0;
  }

  /** Recompute the next trigger from now and re-arm the single timer. */
  reschedule(): void {
    this.clearTimer();
    if (this.suspended) return;
    const state = this.store.getState();
    const { nextAt, cycleMs } = computeNextTrigger(Date.now(), state.settings.notifications);
    this.nextAt = nextAt;
    this.cycleMs = cycleMs;
    if (nextAt !== null) {
      this.arm(nextAt - Date.now());
    }
    this.emitRuntime();
  }

  /** Called after mutations that only affect the eligible pool or runtime info. */
  refreshRuntime(): void {
    this.emitRuntime();
  }

  suspend(): void {
    this.suspended = true;
    this.clearTimer();
    this.nextAt = null;
    this.cycleMs = 0;
    this.overlay.hideImmediately();
    this.emitRuntime();
  }

  /** After sleep/resume: no backlog, start a fresh cycle from now. */
  resume(): void {
    this.suspended = false;
    this.overlay.hideImmediately();
    this.reschedule();
  }

  /** Reschedule without dismissing a visible notification (e.g. display change). */
  reanchor(): void {
    if (this.suspended) return;
    this.reschedule();
  }

  private onTimer(): void {
    this.timer = null;
    try {
      // If the clock moved backwards, simply re-arm for the remaining time.
      if (this.nextAt !== null && Date.now() < this.nextAt - 1000) {
        this.arm(this.nextAt - Date.now());
        return;
      }
      if (this.suspended) return;
      const state = this.store.getState();
      const n = state.settings.notifications;
      if (!n.enabled || n.mode === 'paused') {
        this.reschedule();
        return;
      }
      const now = new Date();
      if (isInQuietHours(now, n.quietHours)) {
        this.reschedule();
        return;
      }
      const pool = getEligiblePool(state.dhikr, n, now);
      if (pool.length === 0) {
        // Nothing eligible right now: skip this slot without showing anything.
        this.reschedule();
        return;
      }
      const item = pickNextItem(pool, n.selectionMode, this.lastShownId, n.avoidRepeat);
      if (!item) {
        this.reschedule();
        return;
      }
      this.lastShownId = item.id;
      this.overlay.show(this.buildPayload(item, state, undefined, false));
      // Next cycle starts from this moment; only one timer exists at any time.
      this.reschedule();
    } catch (error) {
      console.error('[scheduler] Timer callback failed', error);
      this.reschedule();
    }
  }

  private buildPayload(
    item: DhikrItem,
    state: AppState,
    appearanceOverride: NotificationAppearance | undefined,
    isPreview: boolean,
  ): NotificationPayload {
    const isPersonal = item.origin === 'custom' || item.kind === 'personal';
    const categoryLabel = isPersonal ? 'تذكير شخصي' : CATEGORY_MAP[item.category].label;
    const kindLabel = isPersonal ? 'تذكير شخصي' : KIND_LABELS[item.kind];
    const appearance = appearanceOverride
      ? { ...appearanceOverride }
      : { ...state.settings.notificationAppearance };
    return {
      id: item.id,
      text: item.text,
      categoryLabel,
      kindLabel,
      isPersonal,
      source: item.source,
      notes: item.notes,
      appearance,
      durationMs: getEffectiveDurationMs(state.settings),
      position: state.settings.notifications.position,
      isPreview,
    };
  }

  private sampleItem(state: AppState): DhikrItem {
    const now = new Date();
    const pool = getEligiblePool(state.dhikr, state.settings.notifications, now);
    if (pool.length > 0) {
      const item = pickNextItem(pool, 'random', this.lastShownId, true);
      if (item) return item;
    }
    return (
      state.dhikr.find((i) => i.id === 'builtin:general-subhan-wabihamdih') ??
      state.dhikr[0] ?? {
        id: 'preview',
        text: 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ',
        category: 'general',
        kind: 'prophetic',
        origin: 'builtin',
        enabled: true,
        favorite: false,
        allowNotification: true,
        source: 'صحيح البخاري 6406، صحيح مسلم 2694',
        order: 1,
      }
    );
  }

  /** Show a real desktop notification immediately using saved appearance. */
  testNotification(): void {
    const state = this.store.getState();
    const item = this.sampleItem(state);
    this.overlay.show(this.buildPayload(item, state, undefined, true));
  }

  /** Show a desktop preview using a draft appearance without changing saved settings. */
  preview(appearanceOverride?: NotificationAppearance): void {
    const state = this.store.getState();
    const item = this.sampleItem(state);
    this.overlay.show(this.buildPayload(item, state, appearanceOverride, true));
  }

  /** Test hook: behave as if the scheduled timer fired now. */
  triggerScheduledNow(): void {
    this.clearTimer();
    // Treat this as a legitimate timer firing now: clear the expected time so the
    // backwards-clock guard in onTimer() does not re-arm instead of showing.
    this.nextAt = null;
    this.cycleMs = 0;
    this.onTimer();
  }
}
