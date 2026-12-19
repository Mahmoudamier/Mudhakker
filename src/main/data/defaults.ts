import { CATEGORY_IDS, CATEGORY_MAP, NOTIFIABLE_CATEGORY_IDS } from '../../shared/categories';
import {
  DEFAULT_NOTIFICATION_APPEARANCE,
  DEFAULT_NOTIFICATION_PRESET_ID,
  DEFAULT_WIDGET_APPEARANCE,
  DEFAULT_WIDGET_PRESET_ID,
  FONT_FAMILIES,
  NOTIFICATION_PRESETS,
  NOTIFICATION_RANGES,
  WIDGET_PRESETS,
  WIDGET_RANGES,
  getNotificationPreset,
  getWidgetPreset,
} from '../../shared/presets';
import { TIME_RE, normalizeForDedupe } from '../../shared/schedule';
import type {
  ActiveMode,
  AnimationStyle,
  AppSettings,
  AppState,
  CategoryId,
  DhikrItem,
  DhikrKind,
  FontFamily,
  FontWeight,
  NotificationAppearance,
  NotificationMode,
  NotificationsSettings,
  PositionId,
  PresetId,
  SectionId,
  SelectionMode,
  SettingsTab,
  TextAlign,
  TimeWindow,
  WidgetAppearance,
  WidgetItem,
  WidgetItemType,
} from '../../shared/types';

type Obj = Record<string, unknown>;

function asObj(value: unknown): Obj {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Obj) : {};
}

function asBool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function asNumber(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

function asEnum<T extends string | number>(value: unknown, allowed: readonly T[], fallback: T): T {
  return (allowed as readonly unknown[]).includes(value) ? (value as T) : fallback;
}

function asColor(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toUpperCase() : fallback;
}

function asTime(value: unknown, fallback: string): string {
  return typeof value === 'string' && TIME_RE.test(value) ? value : fallback;
}

function asText(value: unknown, max: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.trim().slice(0, max);
}

export const DEFAULT_WIDGET_ITEMS: WidgetItem[] = [
  {
    id: 'widget-default-1',
    text: 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، سُبْحَانَ اللَّهِ الْعَظِيمِ',
    type: 'dhikr',
    source: 'صحيح البخاري 6406، صحيح مسلم 2694',
    enabled: true,
    favorite: true,
    order: 1,
  },
  {
    id: 'widget-default-2',
    text: '﴿أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ﴾',
    type: 'verse',
    source: 'سورة الرعد: 28',
    enabled: true,
    favorite: false,
    order: 2,
  },
  {
    id: 'widget-default-3',
    text: 'توقّف لحظة… تنفّس، واستحضر نعمة الله عليك.',
    type: 'reminder',
    source: '',
    enabled: true,
    favorite: false,
    order: 3,
  },
];

export const DEFAULT_NOTIFICATIONS: NotificationsSettings = {
  enabled: true,
  intervalMinutes: 15,
  durationSeconds: 12,
  selectionMode: 'random',
  categories: [...NOTIFIABLE_CATEGORY_IDS],
  favoritesOnly: false,
  avoidRepeat: true,
  quietHours: { enabled: false, start: '22:00', end: '06:00' },
  mode: 'normal',
  lastActiveMode: 'normal',
  position: 'top-right',
  customPosition: { xPercent: 50, yPercent: 28 },
  monitorId: 'primary',
  timeWindows: {
    morning: { start: '05:00', end: '10:00' },
    evening: { start: '16:00', end: '21:00' },
  },
  shortcutEnabled: false,
};

export function getDefaultSettings(): AppSettings {
  return {
    version: 1,
    general: {
      launchAtStartup: false,
      startMinimized: true,
      restoreSession: true,
    },
    notifications: {
      ...DEFAULT_NOTIFICATIONS,
      categories: [...DEFAULT_NOTIFICATIONS.categories],
      quietHours: { ...DEFAULT_NOTIFICATIONS.quietHours },
      customPosition: { ...DEFAULT_NOTIFICATIONS.customPosition },
      timeWindows: {
        morning: { ...DEFAULT_NOTIFICATIONS.timeWindows.morning },
        evening: { ...DEFAULT_NOTIFICATIONS.timeWindows.evening },
      },
    },
    notificationAppearance: { ...DEFAULT_NOTIFICATION_APPEARANCE },
    widget: {
      enabled: true,
      currentId: 'widget-default-1',
      pinnedId: null,
      autoRotate: true,
      rotationSeconds: 60,
      rotationMode: 'sequential',
      compactMode: false,
      alwaysOnTop: true,
      position: null,
    },
    widgetAppearance: { ...DEFAULT_WIDGET_APPEARANCE },
    ui: {
      lastSection: 'home',
      lastSettingsTab: 'general',
      windowBounds: null,
      windowMaximized: false,
      lastBackupAt: null,
    },
  };
}

export function getDefaultState(): AppState {
  const settings = getDefaultSettings();
  return {
    settings,
    dhikr: [],
    widgetItems: DEFAULT_WIDGET_ITEMS.map((i) => ({ ...i })),
  };
}

const FONT_WEIGHTS: FontWeight[] = [400, 500, 700];
const ANIMATIONS: AnimationStyle[] = ['fade', 'slide', 'scale', 'none'];
const TEXT_ALIGNS: TextAlign[] = ['right', 'center', 'left'];
const POSITIONS: PositionId[] = ['top-right', 'top-left', 'bottom-right', 'bottom-left', 'custom'];
const MODES: NotificationMode[] = ['normal', 'quiet', 'paused'];
const ACTIVE_MODES: ActiveMode[] = ['normal', 'quiet'];
const SELECTION_MODES: SelectionMode[] = ['random', 'sequential'];
const PRESET_IDS: (PresetId | 'custom')[] = [...NOTIFICATION_PRESETS.map((p) => p.id), 'custom'];
const WIDGET_PRESET_IDS: (PresetId | 'custom')[] = [...WIDGET_PRESETS.map((p) => p.id), 'custom'];
const WIDGET_TYPES: WidgetItemType[] = ['dhikr', 'verse', 'quote', 'reminder', 'note'];
const DHIKR_KINDS: DhikrKind[] = ['quran', 'prophetic', 'general', 'personal'];
const SECTION_IDS: SectionId[] = ['home', 'library', 'widget', 'settings'];
const SETTINGS_TABS: SettingsTab[] = ['general', 'notifications', 'appearance', 'data'];

function sanitizeTimeWindow(value: unknown, fallback: TimeWindow): TimeWindow {
  const o = asObj(value);
  return {
    start: asTime(o.start, fallback.start),
    end: asTime(o.end, fallback.end),
  };
}

export function sanitizeNotificationAppearance(raw: unknown): NotificationAppearance {
  const d = DEFAULT_NOTIFICATION_APPEARANCE;
  const o = asObj(raw);
  const r = NOTIFICATION_RANGES;
  return {
    presetId: asEnum(o.presetId, PRESET_IDS, 'custom'),
    backgroundColor: asColor(o.backgroundColor, d.backgroundColor),
    textColor: asColor(o.textColor, d.textColor),
    accentColor: asColor(o.accentColor, d.accentColor),
    borderColor: asColor(o.borderColor, d.borderColor),
    backgroundOpacity: Math.round(asNumber(o.backgroundOpacity, r.backgroundOpacity.min, r.backgroundOpacity.max, d.backgroundOpacity) * 100) / 100,
    cornerRadius: Math.round(asNumber(o.cornerRadius, r.cornerRadius.min, r.cornerRadius.max, d.cornerRadius)),
    fontFamily: asEnum<FontFamily>(o.fontFamily, FONT_FAMILIES, d.fontFamily),
    fontSize: Math.round(asNumber(o.fontSize, r.fontSize.min, r.fontSize.max, d.fontSize)),
    fontWeight: asEnum<FontWeight>(o.fontWeight, FONT_WEIGHTS, d.fontWeight),
    width: Math.round(asNumber(o.width, r.width.min, r.width.max, d.width) / 10) * 10,
    padding: Math.round(asNumber(o.padding, r.padding.min, r.padding.max, d.padding)),
    shadowIntensity: Math.round(asNumber(o.shadowIntensity, r.shadowIntensity.min, r.shadowIntensity.max, d.shadowIntensity)),
    animation: asEnum<AnimationStyle>(o.animation, ANIMATIONS, d.animation),
    showCategory: asBool(o.showCategory, d.showCategory),
    showSource: asBool(o.showSource, d.showSource),
    showBrand: asBool(o.showBrand, d.showBrand),
    showClose: asBool(o.showClose, d.showClose),
  };
}

export function sanitizeWidgetAppearance(raw: unknown): WidgetAppearance {
  const d = DEFAULT_WIDGET_APPEARANCE;
  const o = asObj(raw);
  const r = WIDGET_RANGES;
  return {
    presetId: asEnum(o.presetId, WIDGET_PRESET_IDS, 'custom'),
    backgroundColor: asColor(o.backgroundColor, d.backgroundColor),
    textColor: asColor(o.textColor, d.textColor),
    accentColor: asColor(o.accentColor, d.accentColor),
    borderColor: asColor(o.borderColor, d.borderColor),
    borderWidth: Math.round(asNumber(o.borderWidth, r.borderWidth.min, r.borderWidth.max, d.borderWidth)),
    backgroundOpacity: Math.round(asNumber(o.backgroundOpacity, r.backgroundOpacity.min, r.backgroundOpacity.max, d.backgroundOpacity) * 100) / 100,
    cornerRadius: Math.round(asNumber(o.cornerRadius, r.cornerRadius.min, r.cornerRadius.max, d.cornerRadius)),
    fontFamily: asEnum<FontFamily>(o.fontFamily, FONT_FAMILIES, d.fontFamily),
    fontSize: Math.round(asNumber(o.fontSize, r.fontSize.min, r.fontSize.max, d.fontSize)),
    fontWeight: asEnum<FontWeight>(o.fontWeight, FONT_WEIGHTS, d.fontWeight),
    textAlign: asEnum<TextAlign>(o.textAlign, TEXT_ALIGNS, d.textAlign),
    width: Math.round(asNumber(o.width, r.width.min, r.width.max, d.width) / 10) * 10,
    height: Math.round(asNumber(o.height, r.height.min, r.height.max, d.height) / 10) * 10,
    padding: Math.round(asNumber(o.padding, r.padding.min, r.padding.max, d.padding)),
    shadowIntensity: Math.round(asNumber(o.shadowIntensity, r.shadowIntensity.min, r.shadowIntensity.max, d.shadowIntensity)),
  };
}

export function sanitizeNotifications(raw: unknown): NotificationsSettings {
  const d = DEFAULT_NOTIFICATIONS;
  const o = asObj(raw);
  const quiet = asObj(o.quietHours);
  const custom = asObj(o.customPosition);
  const tw = asObj(o.timeWindows);
  const mode = asEnum<NotificationMode>(o.mode, MODES, d.mode);
  const lastActive = asEnum<ActiveMode>(o.lastActiveMode, ACTIVE_MODES, mode === 'quiet' ? 'quiet' : d.lastActiveMode);
  const rawCategories = Array.isArray(o.categories) ? o.categories : d.categories;
  const categories: CategoryId[] = [];
  for (const c of rawCategories) {
    if (typeof c === 'string' && (CATEGORY_IDS as string[]).includes(c) && !categories.includes(c as CategoryId)) {
      categories.push(c as CategoryId);
    }
  }
  const monitorId = typeof o.monitorId === 'string' && o.monitorId.length > 0 ? o.monitorId : d.monitorId;
  return {
    enabled: asBool(o.enabled, d.enabled),
    intervalMinutes: Math.round(asNumber(o.intervalMinutes, 1, 720, d.intervalMinutes)),
    durationSeconds: Math.round(asNumber(o.durationSeconds, 3, 60, d.durationSeconds)),
    selectionMode: asEnum<SelectionMode>(o.selectionMode, SELECTION_MODES, d.selectionMode),
    categories: categories.length > 0 || Array.isArray(o.categories) ? categories : [...d.categories],
    favoritesOnly: asBool(o.favoritesOnly, d.favoritesOnly),
    avoidRepeat: asBool(o.avoidRepeat, d.avoidRepeat),
    quietHours: {
      enabled: asBool(quiet.enabled, d.quietHours.enabled),
      start: asTime(quiet.start, d.quietHours.start),
      end: asTime(quiet.end, d.quietHours.end),
    },
    mode,
    lastActiveMode: lastActive,
    position: asEnum<PositionId>(o.position, POSITIONS, d.position),
    customPosition: {
      xPercent: Math.round(asNumber(custom.xPercent, 0, 100, d.customPosition.xPercent)),
      yPercent: Math.round(asNumber(custom.yPercent, 0, 100, d.customPosition.yPercent)),
    },
    monitorId,
    timeWindows: {
      morning: sanitizeTimeWindow(tw.morning, d.timeWindows.morning),
      evening: sanitizeTimeWindow(tw.evening, d.timeWindows.evening),
    },
    shortcutEnabled: asBool(o.shortcutEnabled, d.shortcutEnabled),
  };
}

function sanitizeWindowBounds(raw: unknown): AppSettings['ui']['windowBounds'] {
  const o = asObj(raw);
  if (
    typeof o.x !== 'number' ||
    typeof o.y !== 'number' ||
    typeof o.width !== 'number' ||
    typeof o.height !== 'number' ||
    !Number.isFinite(o.x) ||
    !Number.isFinite(o.y) ||
    !Number.isFinite(o.width) ||
    !Number.isFinite(o.height)
  ) {
    return null;
  }
  return {
    x: Math.round(o.x),
    y: Math.round(o.y),
    width: Math.max(1100, Math.round(o.width)),
    height: Math.max(700, Math.round(o.height)),
  };
}

export function sanitizeSettings(raw: unknown): AppSettings {
  const d = getDefaultSettings();
  const o = asObj(raw);
  const general = asObj(o.general);
  const widget = asObj(o.widget);
  const ui = asObj(o.ui);
  const pos = asObj(widget.position);
  const hasPosition =
    typeof pos.x === 'number' && typeof pos.y === 'number' && Number.isFinite(pos.x) && Number.isFinite(pos.y);
  const settings: AppSettings = {
    version: 1,
    general: {
      launchAtStartup: asBool(general.launchAtStartup, d.general.launchAtStartup),
      startMinimized: asBool(general.startMinimized, d.general.startMinimized),
      restoreSession: asBool(general.restoreSession, d.general.restoreSession),
    },
    notifications: sanitizeNotifications(o.notifications),
    notificationAppearance: sanitizeNotificationAppearance(o.notificationAppearance),
    widget: {
      enabled: asBool(widget.enabled, d.widget.enabled),
      currentId: typeof widget.currentId === 'string' ? widget.currentId : d.widget.currentId,
      pinnedId: typeof widget.pinnedId === 'string' && widget.pinnedId ? widget.pinnedId : null,
      autoRotate: asBool(widget.autoRotate, d.widget.autoRotate),
      rotationSeconds: Math.round(asNumber(widget.rotationSeconds, 5, 86400, d.widget.rotationSeconds)),
      rotationMode: asEnum<SelectionMode>(widget.rotationMode, SELECTION_MODES, d.widget.rotationMode),
      compactMode: asBool(widget.compactMode, d.widget.compactMode),
      alwaysOnTop: asBool(widget.alwaysOnTop, d.widget.alwaysOnTop),
      position: hasPosition ? { x: Math.round(pos.x as number), y: Math.round(pos.y as number) } : null,
    },
    widgetAppearance: sanitizeWidgetAppearance(o.widgetAppearance),
    ui: {
      lastSection: asEnum<SectionId>(ui.lastSection, SECTION_IDS, d.ui.lastSection),
      lastSettingsTab: asEnum<SettingsTab>(ui.lastSettingsTab, SETTINGS_TABS, d.ui.lastSettingsTab),
      windowBounds: sanitizeWindowBounds(ui.windowBounds),
      windowMaximized: asBool(ui.windowMaximized, d.ui.windowMaximized),
      lastBackupAt: typeof ui.lastBackupAt === 'string' ? ui.lastBackupAt : null,
    },
  };
  return settings;
}

export function sanitizeCustomDhikr(raw: unknown, fallbackOrder = 1000): DhikrItem | null {
  const o = asObj(raw);
  const text = asText(o.text, 1000);
  if (!text) return null;
  const category = asEnum<CategoryId>(o.category, CATEGORY_IDS, 'personal');
  const policy = CATEGORY_MAP[category].policy;
  const id = typeof o.id === 'string' && /^[A-Za-z0-9_:\-]{3,80}$/.test(o.id) ? o.id : `custom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    id: id.startsWith('builtin:') ? `custom-${id.slice(8)}` : id,
    text,
    category,
    kind: 'personal',
    origin: 'custom',
    enabled: asBool(o.enabled, true),
    favorite: asBool(o.favorite, false),
    allowNotification: policy === 'never' ? false : asBool(o.allowNotification, true),
    source: asText(o.source, 240) || undefined,
    notes: asText(o.notes, 400) || undefined,
    order: Math.round(asNumber(o.order, 1, 1_000_000, fallbackOrder)),
  };
}

export function sanitizeWidgetItem(raw: unknown, fallbackOrder = 1000): WidgetItem | null {
  const o = asObj(raw);
  const text = asText(o.text, 600);
  if (!text) return null;
  const id =
    typeof o.id === 'string' && /^[A-Za-z0-9_:\-]{3,80}$/.test(o.id)
      ? o.id
      : `widget-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    id,
    text,
    type: asEnum<WidgetItemType>(o.type, WIDGET_TYPES, 'reminder'),
    source: asText(o.source, 240) || undefined,
    enabled: asBool(o.enabled, true),
    favorite: asBool(o.favorite, false),
    order: Math.round(asNumber(o.order, 1, 1_000_000, fallbackOrder)),
  };
}

export { DEFAULT_NOTIFICATION_PRESET_ID, DEFAULT_WIDGET_PRESET_ID, getNotificationPreset, getWidgetPreset, normalizeForDedupe };
