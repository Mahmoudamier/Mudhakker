import { contextBridge, ipcRenderer } from 'electron';
import type { MudhakkerApi } from '../shared/api';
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
} from '../shared/types';

function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api: MudhakkerApi = {
  getBootstrap: () => ipcRenderer.invoke('app:bootstrap') as Promise<BootstrapData>,
  onState: (cb) => subscribe<AppState>('state:changed', cb),
  onRuntime: (cb) => subscribe<RuntimeInfo>('runtime:changed', cb),
  onNavigate: (cb) => subscribe<SectionId>('app:navigate', cb),

  updateSettings: (patch) => ipcRenderer.invoke('state:update-settings', patch) as Promise<AppState>,
  saveNotificationAppearance: (appearance) =>
    ipcRenderer.invoke('appearance:notification:save', appearance) as Promise<AppState>,
  saveWidgetAppearance: (appearance) => ipcRenderer.invoke('appearance:widget:save', appearance) as Promise<AppState>,

  dhikrAdd: (input: DhikrInput) => ipcRenderer.invoke('dhikr:add', input) as Promise<AppState>,
  dhikrUpdate: (id, patch) => ipcRenderer.invoke('dhikr:update', id, patch) as Promise<AppState>,
  dhikrDelete: (id) => ipcRenderer.invoke('dhikr:delete', id) as Promise<AppState>,
  dhikrToggle: (id, field) => ipcRenderer.invoke('dhikr:toggle', id, field) as Promise<AppState>,
  dhikrMove: (id, direction) => ipcRenderer.invoke('dhikr:move', id, direction) as Promise<AppState>,

  widgetAdd: (input: WidgetItemInput) => ipcRenderer.invoke('widget:add', input) as Promise<AppState>,
  widgetUpdate: (id, patch) => ipcRenderer.invoke('widget:update', id, patch) as Promise<AppState>,
  widgetDelete: (id) => ipcRenderer.invoke('widget:delete', id) as Promise<AppState>,
  widgetToggle: (id, field) => ipcRenderer.invoke('widget:toggle', id, field) as Promise<AppState>,
  widgetMove: (id, direction) => ipcRenderer.invoke('widget:move', id, direction) as Promise<AppState>,
  widgetSetCurrent: (id) => ipcRenderer.invoke('widget:set-current', id) as Promise<AppState>,
  widgetSetPinned: (id) => ipcRenderer.invoke('widget:set-pinned', id) as Promise<AppState>,
  widgetNext: () => ipcRenderer.invoke('widget:next') as Promise<AppState>,
  widgetPrev: () => ipcRenderer.invoke('widget:prev') as Promise<AppState>,
  widgetHide: () => ipcRenderer.invoke('widget:hide') as Promise<AppState>,
  widgetOpenSettings: () => ipcRenderer.invoke('widget:open-settings') as Promise<void>,
  widgetDragStart: () => ipcRenderer.send('widget:drag-start'),
  widgetDragEnd: () => ipcRenderer.send('widget:drag-end'),

  previewNotification: (appearance) => ipcRenderer.invoke('notification:preview', appearance) as Promise<void>,
  testNotification: () => ipcRenderer.invoke('notification:test') as Promise<void>,

  onNotificationShow: (cb) => subscribe<NotificationPayload>('notification:show', cb),
  onNotificationHide: (cb) => subscribe<void>('notification:hide', cb),
  notifyReady: (size) => ipcRenderer.send('notification:ready', size),
  notifyResize: (size) => ipcRenderer.send('notification:resize', size),
  notifyDismiss: () => ipcRenderer.send('notification:dismiss'),
  notifyHidden: () => ipcRenderer.send('notification:hidden'),
  setIgnoreMouse: (ignore) => ipcRenderer.send('overlay:set-ignore-mouse', ignore),

  exportData: (kind: ExportKind) => ipcRenderer.invoke('data:export', kind) as Promise<ExportResult>,
  importBackup: () => ipcRenderer.invoke('data:import-backup') as Promise<ImportResult>,
  resetSettings: () => ipcRenderer.invoke('data:reset-settings') as Promise<AppState>,
  resetAll: () => ipcRenderer.invoke('data:reset-all') as Promise<AppState>,
  openDataFolder: () => ipcRenderer.invoke('data:open-folder') as Promise<void>,
  listDisplays: () => ipcRenderer.invoke('displays:list') as Promise<DisplayInfo[]>,
};

contextBridge.exposeInMainWorld('mudhakker', api);
