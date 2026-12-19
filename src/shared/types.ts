export type CategoryId =
  | 'general'
  | 'morning'
  | 'evening'
  | 'after-prayer'
  | 'istighfar'
  | 'salawat'
  | 'tasbih'
  | 'personal';

export type DhikrKind = 'quran' | 'prophetic' | 'general' | 'personal';
export type DhikrOrigin = 'builtin' | 'custom';

export interface DhikrItem {
  id: string;
  text: string;
  category: CategoryId;
  kind: DhikrKind;
  origin: DhikrOrigin;
  enabled: boolean;
  favorite: boolean;
  allowNotification: boolean;
  source?: string;
  notes?: string;
  order: number;
  builtinKey?: string;
}

export interface DhikrInput {
  text: string;
  category: CategoryId;
  source?: string;
  notes?: string;
  enabled?: boolean;
  favorite?: boolean;
  allowNotification?: boolean;
}

export type WidgetItemType = 'dhikr' | 'verse' | 'quote' | 'reminder' | 'note';

export interface WidgetItem {
  id: string;
  text: string;
  type: WidgetItemType;
  source?: string;
  enabled: boolean;
  favorite: boolean;
  order: number;
}

export interface WidgetItemInput {
  text: string;
  type: WidgetItemType;
  source?: string;
  enabled?: boolean;
  favorite?: boolean;
}

export type FontFamily = 'IBM Plex Sans Arabic' | 'Alexandria' | 'Tajawal';
export type FontWeight = 400 | 500 | 700;
export type AnimationStyle = 'fade' | 'slide' | 'scale' | 'none';
export type TextAlign = 'right' | 'center' | 'left';
export type PositionId = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left' | 'custom';
export type NotificationMode = 'normal' | 'quiet' | 'paused';
export type ActiveMode = 'normal' | 'quiet';
export type SelectionMode = 'random' | 'sequential';
export type PresetId = 'midnight' | 'minimal' | 'olive' | 'warm';
export type SectionId = 'home' | 'library' | 'widget' | 'settings';
export type SettingsTab = 'general' | 'notifications' | 'appearance' | 'data';

export interface NotificationAppearance {
  presetId: PresetId | 'custom';
  backgroundColor: string;
  textColor: string;
  accentColor: string;
  borderColor: string;
  backgroundOpacity: number;
  cornerRadius: number;
  fontFamily: FontFamily;
  fontSize: number;
  fontWeight: FontWeight;
  width: number;
  padding: number;
  shadowIntensity: number;
  animation: AnimationStyle;
  showCategory: boolean;
  showSource: boolean;
  showBrand: boolean;
  showClose: boolean;
}

export interface WidgetAppearance {
  presetId: PresetId | 'custom';
  backgroundColor: string;
  textColor: string;
  accentColor: string;
  borderColor: string;
  borderWidth: number;
  backgroundOpacity: number;
  cornerRadius: number;
  fontFamily: FontFamily;
  fontSize: number;
  fontWeight: FontWeight;
  textAlign: TextAlign;
  width: number;
  height: number;
  padding: number;
  shadowIntensity: number;
}

export interface TimeWindow {
  start: string;
  end: string;
}

export interface NotificationsSettings {
  enabled: boolean;
  intervalMinutes: number;
  durationSeconds: number;
  selectionMode: SelectionMode;
  categories: CategoryId[];
  favoritesOnly: boolean;
  avoidRepeat: boolean;
  quietHours: {
    enabled: boolean;
    start: string;
    end: string;
  };
  mode: NotificationMode;
  lastActiveMode: ActiveMode;
  position: PositionId;
  customPosition: {
    xPercent: number;
    yPercent: number;
  };
  monitorId: string;
  timeWindows: {
    morning: TimeWindow;
    evening: TimeWindow;
  };
  shortcutEnabled: boolean;
}

export interface WidgetSettings {
  enabled: boolean;
  currentId: string | null;
  pinnedId: string | null;
  autoRotate: boolean;
  rotationSeconds: number;
  rotationMode: SelectionMode;
  compactMode: boolean;
  alwaysOnTop: boolean;
  position: { x: number; y: number } | null;
}

export interface GeneralSettings {
  launchAtStartup: boolean;
  startMinimized: boolean;
  restoreSession: boolean;
}

export interface UiSettings {
  lastSection: SectionId;
  lastSettingsTab: SettingsTab;
  windowBounds: { x: number; y: number; width: number; height: number } | null;
  windowMaximized: boolean;
  lastBackupAt: string | null;
}

export interface AppSettings {
  version: number;
  general: GeneralSettings;
  notifications: NotificationsSettings;
  notificationAppearance: NotificationAppearance;
  widget: WidgetSettings;
  widgetAppearance: WidgetAppearance;
  ui: UiSettings;
}

export interface AppState {
  settings: AppSettings;
  dhikr: DhikrItem[];
  widgetItems: WidgetItem[];
}

export interface RuntimeInfo {
  nextAt: number | null;
  cycleMs: number;
  effectiveIntervalMs: number;
  effectiveDurationMs: number;
  eligibleCount: number;
  inQuietHours: boolean;
  shortcutRegistered: boolean;
  shortcutAccelerator: string;
  notificationVisible: boolean;
}

export interface DisplayInfo {
  id: string;
  label: string;
  width: number;
  height: number;
  scaleFactor: number;
  isPrimary: boolean;
  workArea: { x: number; y: number; width: number; height: number };
}

export interface MetaInfo {
  version: string;
  isPackaged: boolean;
  dataPath: string;
  platform: string;
  electron: string;
}

export interface BootstrapData {
  state: AppState;
  runtime: RuntimeInfo;
  displays: DisplayInfo[];
  meta: MetaInfo;
}

export interface NotificationPayload {
  id: string;
  text: string;
  categoryLabel: string;
  kindLabel: string;
  isPersonal: boolean;
  source?: string;
  notes?: string;
  appearance: NotificationAppearance;
  durationMs: number;
  position: PositionId;
  isPreview: boolean;
}

export interface WidgetPayload {
  item: WidgetItem | null;
  appearance: WidgetAppearance;
  compactMode: boolean;
  currentIndex: number;
  totalEnabled: number;
  pinned: boolean;
}

export type ExportKind = 'backup' | 'dhikr' | 'widget';
export type ImportResult =
  | { status: 'imported'; message: string }
  | { status: 'canceled' }
  | { status: 'error'; message: string };

export type ExportResult =
  | { status: 'exported'; filePath: string }
  | { status: 'canceled' }
  | { status: 'error'; message: string };
