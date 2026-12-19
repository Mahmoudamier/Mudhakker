import type {
  AppState,
  BootstrapData,
  DhikrInput,
  DisplayInfo,
  ExportKind,
  ExportResult,
  ImportResult,
  NotificationAppearance,
  NotificationPayload,
  RuntimeInfo,
  SectionId,
  WidgetAppearance,
  WidgetItemInput,
} from './types';

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends Array<infer U> ? U[] : T[K] extends object ? DeepPartial<T[K]> : T[K];
};

export interface MudhakkerApi {
  getBootstrap(): Promise<BootstrapData>;
  onState(callback: (state: AppState) => void): () => void;
  onRuntime(callback: (runtime: RuntimeInfo) => void): () => void;
  onNavigate(callback: (section: SectionId) => void): () => void;

  updateSettings(patch: DeepPartial<AppState['settings']>): Promise<AppState>;
  saveNotificationAppearance(appearance: NotificationAppearance): Promise<AppState>;
  saveWidgetAppearance(appearance: WidgetAppearance): Promise<AppState>;

  dhikrAdd(input: DhikrInput): Promise<AppState>;
  dhikrUpdate(id: string, patch: Partial<DhikrInput>): Promise<AppState>;
  dhikrDelete(id: string): Promise<AppState>;
  dhikrToggle(id: string, field: 'favorite' | 'enabled' | 'allowNotification'): Promise<AppState>;
  dhikrMove(id: string, direction: -1 | 1): Promise<AppState>;

  widgetAdd(input: WidgetItemInput): Promise<AppState>;
  widgetUpdate(id: string, patch: Partial<WidgetItemInput>): Promise<AppState>;
  widgetDelete(id: string): Promise<AppState>;
  widgetToggle(id: string, field: 'favorite' | 'enabled'): Promise<AppState>;
  widgetMove(id: string, direction: -1 | 1): Promise<AppState>;
  widgetSetCurrent(id: string): Promise<AppState>;
  widgetSetPinned(id: string | null): Promise<AppState>;
  widgetNext(): Promise<AppState>;
  widgetPrev(): Promise<AppState>;
  widgetHide(): Promise<AppState>;
  widgetOpenSettings(): Promise<void>;
  widgetDragStart(): void;
  widgetDragEnd(): void;

  previewNotification(appearance?: NotificationAppearance): Promise<void>;
  testNotification(): Promise<void>;

  onNotificationShow(callback: (payload: NotificationPayload) => void): () => void;
  onNotificationHide(callback: () => void): () => void;
  notifyReady(size: { width: number; height: number }): void;
  notifyResize(size: { width: number; height: number }): void;
  notifyDismiss(): void;
  notifyHidden(): void;
  setIgnoreMouse(ignore: boolean): void;

  exportData(kind: ExportKind): Promise<ExportResult>;
  importBackup(): Promise<ImportResult>;
  resetSettings(): Promise<AppState>;
  resetAll(): Promise<AppState>;
  openDataFolder(): Promise<void>;
  listDisplays(): Promise<DisplayInfo[]>;
}

declare global {
  interface Window {
    mudhakker: MudhakkerApi;
  }
}
