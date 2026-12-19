import {
  BrowserWindow,
  Menu,
  Tray,
  app,
  dialog,
  globalShortcut,
  ipcMain,
  nativeImage,
  powerMonitor,
  screen,
  shell,
} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  APP_ID,
  APP_NAME,
  DATA_FORMAT_BACKUP,
  DATA_FORMAT_DHIKR,
  DATA_FORMAT_WIDGET,
  DATA_VERSION,
  PAUSE_SHORTCUT,
  PAUSE_SHORTCUT_LABEL,
} from '../shared/constants';
import { CATEGORY_IDS, CATEGORY_MAP } from '../shared/categories';
import type {
  AppSettings,
  AppState,
  BootstrapData,
  CategoryId,
  DhikrInput,
  ExportKind,
  ExportResult,
  ImportResult,
  MetaInfo,
  NotificationAppearance,
  RuntimeInfo,
  SectionId,
  WidgetAppearance,
  WidgetItem,
  WidgetItemInput,
} from '../shared/types';
import { getBuiltinDhikr } from './data/builtinDhikr';
import {
  sanitizeNotificationAppearance,
  sanitizeSettings,
  sanitizeWidgetAppearance,
} from './data/defaults';
import { NotificationScheduler } from './scheduler';
import { normalizeState, Store } from './store';
import {
  OverlayController,
  WidgetController,
  getAllDisplaysInfo,
  loadRendererWindow,
  preloadPath,
  resourcePath,
} from './windows';

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function deepMerge<T>(base: T, patch: unknown): T {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) return patch as T;
  if (base === null || typeof base !== 'object' || Array.isArray(base)) return patch as T;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const key of Object.keys(patch as Record<string, unknown>)) {
    const pv = (patch as Record<string, unknown>)[key];
    if (pv === undefined) continue;
    out[key] = deepMerge(out[key], pv);
  }
  return out as T;
}

function fail(message: string): never {
  throw new Error(message);
}

function sendTo(win: BrowserWindow | null, channel: string, payload?: unknown): void {
  if (!win || win.isDestroyed()) return;
  const wc = win.webContents;
  if (wc.isDestroyed()) return;
  if (payload === undefined) wc.send(channel);
  else wc.send(channel, payload);
}

function rectsIntersect(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.height, b.y + b.height);
  return x2 - x1 >= 200 && y2 - y1 >= 120;
}

export class MudhakkerApp {
  readonly store: Store;
  readonly overlay: OverlayController;
  readonly widget: WidgetController;
  readonly scheduler: NotificationScheduler;
  mainWindow: BrowserWindow | null = null;
  tray: Tray | null = null;
  isQuitting = false;
  private shortcutRegistered = false;
  private boundsTimer: NodeJS.Timeout | null = null;
  private displayTimer: NodeJS.Timeout | null = null;
  private readonly startHidden: boolean;

  constructor(dataDir: string, startHidden: boolean) {
    this.startHidden = startHidden;
    this.store = new Store(dataDir);
    this.overlay = new OverlayController({
      getSettings: () => this.store.getSettings(),
      onVisibilityChange: () => this.emitRuntime(),
    });
    this.widget = new WidgetController({
      store: this.store,
      onRotate: () => {
        this.broadcastState();
        this.emitRuntime();
      },
    });
    this.scheduler = new NotificationScheduler(
      this.store,
      this.overlay,
      () => this.emitRuntime(),
      () => ({ registered: this.shortcutRegistered, accelerator: PAUSE_SHORTCUT_LABEL }),
    );
  }

  init(): void {
    this.registerIpc();
    this.applyLoginItem();
    this.createMainWindow();
    this.widget.applyState(this.store.getState());
    this.scheduler.start();
    this.applyShortcut();
    this.createTray();
    this.registerDisplayEvents();
    this.registerPowerEvents();
    this.attachTestHooks();
  }

  getMeta(): MetaInfo {
    return {
      version: app.getVersion(),
      isPackaged: app.isPackaged,
      dataPath: path.dirname(this.store.filePath),
      platform: process.platform,
      electron: process.versions.electron,
    };
  }

  getBootstrap(): BootstrapData {
    return {
      state: this.store.getState(),
      runtime: this.scheduler.getRuntime(),
      displays: getAllDisplaysInfo(),
      meta: this.getMeta(),
    };
  }

  emitRuntime(): void {
    const runtime: RuntimeInfo = this.scheduler.getRuntime();
    sendTo(this.mainWindow, 'runtime:changed', runtime);
  }

  broadcastState(): void {
    const state = this.store.getState();
    sendTo(this.mainWindow, 'state:changed', state);
    sendTo(this.widget.win, 'state:changed', state);
  }

  // ───────────────────────────── Main window ─────────────────────────────

  private createMainWindow(): void {
    const settings = this.store.getSettings();
    const primary = screen.getPrimaryDisplay();
    const wa = primary.workArea;
    const defaultWidth = Math.min(1240, Math.max(1100, wa.width - 80));
    const defaultHeight = Math.min(820, Math.max(700, wa.height - 80));
    let bounds = {
      x: Math.round(wa.x + (wa.width - defaultWidth) / 2),
      y: Math.round(wa.y + (wa.height - defaultHeight) / 2),
      width: defaultWidth,
      height: defaultHeight,
    };
    const saved = settings.ui.windowBounds;
    if (settings.general.restoreSession && saved) {
      const candidate = { ...saved };
      const visible = screen.getAllDisplays().some((d) => rectsIntersect(candidate, d.workArea));
      if (visible) bounds = candidate;
    }

    const win = new BrowserWindow({
      ...bounds,
      minWidth: 1100,
      minHeight: 700,
      show: false,
      backgroundColor: '#17191C',
      icon: resourcePath(process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
      title: APP_NAME,
      titleBarStyle: 'hidden',
      titleBarOverlay: {
        color: '#131518',
        symbolColor: '#F1F1EC',
        height: 44,
      },
      autoHideMenuBar: true,
      webPreferences: {
        preload: preloadPath(),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        devTools: !app.isPackaged,
      },
    });

    win.setMenuBarVisibility(false);
    this.mainWindow = win;

    win.once('ready-to-show', () => {
      if (this.startHidden) return;
      if (settings.general.restoreSession && settings.ui.windowMaximized) win.maximize();
      win.show();
    });

    win.on('close', (event) => {
      if (this.isQuitting) return;
      event.preventDefault();
      this.saveMainBounds();
      win.hide();
    });

    const scheduleSave = () => {
      if (this.boundsTimer) clearTimeout(this.boundsTimer);
      this.boundsTimer = setTimeout(() => {
        this.boundsTimer = null;
        this.saveMainBounds();
      }, 350);
    };
    win.on('resize', scheduleSave);
    win.on('move', scheduleSave);
    win.on('maximize', scheduleSave);
    win.on('unmaximize', scheduleSave);
    win.on('closed', () => {
      if (this.mainWindow === win) this.mainWindow = null;
    });

    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event) => event.preventDefault());

    loadRendererWindow(win, 'index.html');
  }

  private saveMainBounds(): void {
    const win = this.mainWindow;
    if (!win || win.isDestroyed()) return;
    const b = win.getNormalBounds();
    const maximized = win.isMaximized();
    this.store.update(
      (state) => {
        state.settings.ui.windowBounds = { x: b.x, y: b.y, width: b.width, height: b.height };
        state.settings.ui.windowMaximized = maximized;
      },
      { persist: 'soon' },
    );
  }

  showMainWindow(section?: SectionId): void {
    if (!this.mainWindow || this.mainWindow.isDestroyed()) {
      this.createMainWindow();
    }
    const win = this.mainWindow;
    if (!win) return;
    if (win.isMinimized()) win.restore();
    if (!win.isVisible()) win.show();
    win.focus();
    if (section) {
      if (win.webContents.isLoading()) {
        win.webContents.once('did-finish-load', () => sendTo(win, 'app:navigate', section));
      } else {
        sendTo(win, 'app:navigate', section);
      }
    }
  }

  // ───────────────────────────── Startup / shortcut ─────────────────────────────

  private applyLoginItem(): void {
    if (!app.isPackaged) return;
    const general = this.store.getSettings().general;
    try {
      const exePath = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
      app.setLoginItemSettings({
        openAtLogin: general.launchAtStartup,
        path: exePath,
        args: general.startMinimized ? ['--hidden'] : [],
      });
    } catch (error) {
      console.error('[app] Failed to update login item settings', error);
    }
  }

  private applyShortcut(): void {
    if (this.shortcutRegistered) {
      try {
        globalShortcut.unregister(PAUSE_SHORTCUT);
      } catch {
        // ignore
      }
      this.shortcutRegistered = false;
    }
    if (this.store.getSettings().notifications.shortcutEnabled) {
      try {
        this.shortcutRegistered = globalShortcut.register(PAUSE_SHORTCUT, () => this.togglePause());
      } catch (error) {
        console.error('[app] Shortcut registration failed', error);
        this.shortcutRegistered = false;
      }
    }
  }

  // ───────────────────────────── Tray ─────────────────────────────

  private createTray(): void {
    try {
      const icon = nativeImage.createFromPath(resourcePath('tray.png'));
      this.tray = new Tray(icon);
      this.tray.setToolTip(`${APP_NAME} — تذكير هادئ بذكر الله`);
      this.tray.on('click', () => this.showMainWindow());
      this.tray.on('double-click', () => this.showMainWindow());
      this.updateTrayMenu();
    } catch (error) {
      console.error('[app] Failed to create tray', error);
    }
  }

  updateTrayMenu(): void {
    if (!this.tray) return;
    const state = this.store.getState();
    const n = state.settings.notifications;
    const w = state.settings.widget;
    const template: Electron.MenuItemConstructorOptions[] = [
      { label: 'فتح مُذَكِّر', click: () => this.showMainWindow() },
      { type: 'separator' },
      {
        label: w.enabled ? 'إخفاء الويدجت' : 'إظهار الويدجت',
        click: () => this.setWidgetEnabled(!w.enabled),
      },
      {
        label: n.enabled ? 'إيقاف الإشعارات' : 'تفعيل الإشعارات',
        click: () => this.setNotificationsEnabled(!n.enabled),
      },
      {
        label: 'إيقاف مؤقت',
        enabled: n.enabled && n.mode !== 'paused',
        click: () => this.pauseNotifications(),
      },
      {
        label: 'استئناف',
        enabled: n.enabled && n.mode === 'paused',
        click: () => this.resumeNotifications(),
      },
      { type: 'separator' },
      { label: 'خروج', click: () => app.quit() },
    ];
    this.tray.setContextMenu(Menu.buildFromTemplate(template));
  }

  // ───────────────────────────── Power / display events ─────────────────────────────

  private registerPowerEvents(): void {
    powerMonitor.on('suspend', () => {
      this.scheduler.suspend();
    });
    powerMonitor.on('resume', () => {
      this.handleResume();
    });
    powerMonitor.on('unlock-screen', () => {
      // If a notification was dismissed while locked, do not replay it.
      this.emitRuntime();
    });
  }

  handleResume(): void {
    // Fresh cycle after sleep; never replay missed notifications.
    this.scheduler.resume();
    this.widget.applyState(this.store.getState());
  }

  private registerDisplayEvents(): void {
    const onChange = () => {
      if (this.displayTimer) clearTimeout(this.displayTimer);
      this.displayTimer = setTimeout(() => {
        this.displayTimer = null;
        this.handleDisplayChange();
      }, 250);
    };
    screen.on('display-added', onChange);
    screen.on('display-removed', onChange);
    screen.on('display-metrics-changed', onChange);
  }

  handleDisplayChange(): void {
    const state = this.store.getState();
    const n = state.settings.notifications;
    if (n.monitorId !== 'primary' && n.monitorId !== 'cursor') {
      const exists = screen.getAllDisplays().some((d) => String(d.id) === n.monitorId);
      if (!exists) {
        this.store.update((s) => {
          s.settings.notifications.monitorId = 'primary';
        });
        this.broadcastState();
      }
    }
    this.widget.reposition();
    this.overlay.reposition();
    this.emitRuntime();
  }

  // ───────────────────────────── Settings & appearance ─────────────────────────────

  private applySettingsChanges(before: AppSettings, after: AppSettings): void {
    const generalChanged = JSON.stringify(before.general) !== JSON.stringify(after.general);
    const notificationsChanged = JSON.stringify(before.notifications) !== JSON.stringify(after.notifications);
    const shortcutChanged = before.notifications.shortcutEnabled !== after.notifications.shortcutEnabled;
    const widgetChanged =
      JSON.stringify(before.widget) !== JSON.stringify(after.widget) ||
      JSON.stringify(before.widgetAppearance) !== JSON.stringify(after.widgetAppearance);

    if (generalChanged) this.applyLoginItem();
    if (shortcutChanged) this.applyShortcut();

    if (notificationsChanged) {
      const n = after.notifications;
      if (!n.enabled || n.mode === 'paused') {
        this.overlay.hideImmediately();
      }
      this.scheduler.reschedule();
    }

    if (widgetChanged) {
      this.widget.applyState(this.store.getState());
    }

    this.updateTrayMenu();
    this.broadcastState();
    this.emitRuntime();
  }

  updateSettings(patch: unknown): AppState {
    const before = clone(this.store.getSettings());
    this.store.update((state) => {
      state.settings = sanitizeSettings(deepMerge(state.settings, patch));
    });
    const after = this.store.getSettings();
    this.applySettingsChanges(before, after);
    return this.store.getState();
  }

  saveNotificationAppearance(raw: unknown): AppState {
    const appearance = sanitizeNotificationAppearance(raw);
    this.store.update((state) => {
      state.settings.notificationAppearance = appearance;
    });
    this.broadcastState();
    this.emitRuntime();
    return this.store.getState();
  }

  saveWidgetAppearance(raw: unknown): AppState {
    const appearance = sanitizeWidgetAppearance(raw);
    this.store.update((state) => {
      state.settings.widgetAppearance = appearance;
    });
    this.widget.applyState(this.store.getState());
    this.broadcastState();
    return this.store.getState();
  }

  setNotificationsEnabled(enabled: boolean): AppState {
    return this.updateSettings({ notifications: { enabled } });
  }

  pauseNotifications(): AppState {
    const n = this.store.getSettings().notifications;
    if (!n.enabled || n.mode === 'paused') return this.store.getState();
    const lastActiveMode = n.mode === 'quiet' ? 'quiet' : 'normal';
    return this.updateSettings({ notifications: { mode: 'paused', lastActiveMode } });
  }

  resumeNotifications(): AppState {
    const n = this.store.getSettings().notifications;
    if (n.mode !== 'paused') return this.store.getState();
    return this.updateSettings({ notifications: { mode: n.lastActiveMode } });
  }

  togglePause(): AppState {
    const n = this.store.getSettings().notifications;
    if (!n.enabled) return this.store.getState();
    return n.mode === 'paused' ? this.resumeNotifications() : this.pauseNotifications();
  }

  setWidgetEnabled(enabled: boolean): AppState {
    return this.updateSettings({ widget: { enabled } });
  }

  // ───────────────────────────── Dhikr CRUD ─────────────────────────────

  private requireDhikr(state: AppState, id: string) {
    return state.dhikr.find((i) => i.id === id) ?? fail('لم يتم العثور على الذكر المطلوب.');
  }

  private cleanOptional(value: unknown, max: number): string | undefined {
    if (typeof value !== 'string') return undefined;
    const trimmed = value.trim().slice(0, max);
    return trimmed.length > 0 ? trimmed : undefined;
  }

  dhikrAdd(input: DhikrInput): AppState {
    const text = typeof input?.text === 'string' ? input.text.trim() : '';
    if (!text) fail('اكتب نص الذكر أولًا.');
    if (text.length > 1000) fail('نص الذكر طويل جدًا (الحد الأقصى 1000 حرف).');
    const category = input.category as CategoryId;
    if (!CATEGORY_IDS.includes(category)) fail('الفئة المختارة غير صحيحة.');
    const policy = CATEGORY_MAP[category].policy;

    this.store.update((state) => {
      const order = state.dhikr.filter((i) => i.category === category).reduce((m, i) => Math.max(m, i.order), 0) + 1;
      state.dhikr.push({
        id: `custom-${randomUUID()}`,
        text,
        category,
        kind: 'personal',
        origin: 'custom',
        enabled: input.enabled ?? true,
        favorite: input.favorite ?? false,
        allowNotification: policy === 'never' ? false : input.allowNotification ?? true,
        source: this.cleanOptional(input.source, 240),
        notes: this.cleanOptional(input.notes, 400),
        order,
      });
    });
    this.broadcastState();
    this.scheduler.refreshRuntime();
    return this.store.getState();
  }

  dhikrUpdate(id: string, patch: Partial<DhikrInput>): AppState {
    this.store.update((state) => {
      const item = this.requireDhikr(state, id);
      if (item.origin !== 'custom') {
        fail('نصوص الأذكار الأساسية محفوظة من التعديل. يمكنك إنشاء نسخة مخصصة منها.');
      }
      if (patch.text !== undefined) {
        const text = String(patch.text).trim();
        if (!text) fail('نص الذكر لا يمكن أن يكون فارغًا.');
        if (text.length > 1000) fail('نص الذكر طويل جدًا (الحد الأقصى 1000 حرف).');
        item.text = text;
      }
      if (patch.category !== undefined) {
        if (!CATEGORY_IDS.includes(patch.category)) fail('الفئة المختارة غير صحيحة.');
        if (patch.category !== item.category) {
          item.category = patch.category;
          item.order = state.dhikr.filter((i) => i.category === patch.category && i.id !== item.id).reduce((m, i) => Math.max(m, i.order), 0) + 1;
        }
      }
      const policy = CATEGORY_MAP[item.category].policy;
      if (patch.source !== undefined) item.source = this.cleanOptional(patch.source, 240);
      if (patch.notes !== undefined) item.notes = this.cleanOptional(patch.notes, 400);
      if (patch.enabled !== undefined) item.enabled = Boolean(patch.enabled);
      if (patch.favorite !== undefined) item.favorite = Boolean(patch.favorite);
      if (patch.allowNotification !== undefined) {
        item.allowNotification = policy === 'never' ? false : Boolean(patch.allowNotification);
      }
      if (policy === 'never') item.allowNotification = false;
    });
    this.broadcastState();
    this.scheduler.refreshRuntime();
    return this.store.getState();
  }

  dhikrDelete(id: string): AppState {
    this.store.update((state) => {
      const index = state.dhikr.findIndex((i) => i.id === id);
      if (index === -1) fail('لم يتم العثور على الذكر المطلوب.');
      if (state.dhikr[index].origin !== 'custom') {
        fail('لا يمكن حذف الأذكار الأساسية؛ يمكنك تعطيلها بدلًا من ذلك.');
      }
      state.dhikr.splice(index, 1);
    });
    this.broadcastState();
    this.scheduler.refreshRuntime();
    return this.store.getState();
  }

  dhikrToggle(id: string, field: 'favorite' | 'enabled' | 'allowNotification'): AppState {
    if (!['favorite', 'enabled', 'allowNotification'].includes(field)) fail('إجراء غير معروف.');
    this.store.update((state) => {
      const item = this.requireDhikr(state, id);
      if (field === 'allowNotification') {
        if (CATEGORY_MAP[item.category].policy === 'never') {
          fail('أذكار بعد الصلاة مرتبطة بأداء الصلاة، ولا تُدرج في الإشعارات الدورية.');
        }
        item.allowNotification = !item.allowNotification;
      } else if (field === 'favorite') {
        item.favorite = !item.favorite;
      } else {
        item.enabled = !item.enabled;
      }
    });
    this.broadcastState();
    this.scheduler.refreshRuntime();
    return this.store.getState();
  }

  dhikrMove(id: string, direction: -1 | 1): AppState {
    this.store.update((state) => {
      const item = this.requireDhikr(state, id);
      const list = state.dhikr
        .filter((i) => i.category === item.category)
        .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
      const index = list.findIndex((i) => i.id === id);
      const target = index + direction;
      if (index === -1 || target < 0 || target >= list.length) return;
      [list[index], list[target]] = [list[target], list[index]];
      list.forEach((entry, idx) => {
        entry.order = idx + 1;
      });
    });
    this.broadcastState();
    this.scheduler.refreshRuntime();
    return this.store.getState();
  }

  // ───────────────────────────── Widget CRUD ─────────────────────────────

  private requireWidgetItem(state: AppState, id: string) {
    return state.widgetItems.find((i) => i.id === id) ?? fail('لم يتم العثور على العنصر المطلوب.');
  }

  private repairWidgetPointers(state: AppState): void {
    const enabled = state.widgetItems.filter((i) => i.enabled).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
    const w = state.settings.widget;
    if (w.pinnedId && !enabled.some((i) => i.id === w.pinnedId)) w.pinnedId = null;
    if (!w.currentId || !enabled.some((i) => i.id === w.currentId)) {
      w.currentId = enabled[0]?.id ?? null;
    }
  }

  private afterWidgetChange(): AppState {
    this.store.update((state) => this.repairWidgetPointers(state), { persist: 'none' });
    this.store.save();
    this.widget.applyState(this.store.getState());
    this.updateTrayMenu();
    this.broadcastState();
    return this.store.getState();
  }

  widgetAdd(input: WidgetItemInput): AppState {
    const text = typeof input?.text === 'string' ? input.text.trim() : '';
    if (!text) fail('اكتب نص المحتوى أولًا.');
    if (text.length > 600) fail('النص طويل جدًا (الحد الأقصى 600 حرف).');
    const type = input.type;
    if (!['dhikr', 'verse', 'quote', 'reminder', 'note'].includes(type)) fail('نوع المحتوى غير صحيح.');
    this.store.update((state) => {
      const order = state.widgetItems.reduce((m, i) => Math.max(m, i.order), 0) + 1;
      const item: WidgetItem = {
        id: `widget-${randomUUID()}`,
        text,
        type,
        source: this.cleanOptional(input.source, 240),
        enabled: input.enabled ?? true,
        favorite: input.favorite ?? false,
        order,
      };
      state.widgetItems.push(item);
      if (!state.settings.widget.currentId) state.settings.widget.currentId = item.id;
    });
    return this.afterWidgetChange();
  }

  widgetUpdate(id: string, patch: Partial<WidgetItemInput>): AppState {
    this.store.update((state) => {
      const item = this.requireWidgetItem(state, id);
      if (patch.text !== undefined) {
        const text = String(patch.text).trim();
        if (!text) fail('نص المحتوى لا يمكن أن يكون فارغًا.');
        if (text.length > 600) fail('النص طويل جدًا (الحد الأقصى 600 حرف).');
        item.text = text;
      }
      if (patch.type !== undefined) {
        if (!['dhikr', 'verse', 'quote', 'reminder', 'note'].includes(patch.type)) fail('نوع المحتوى غير صحيح.');
        item.type = patch.type;
      }
      if (patch.source !== undefined) item.source = this.cleanOptional(patch.source, 240);
      if (patch.enabled !== undefined) item.enabled = Boolean(patch.enabled);
      if (patch.favorite !== undefined) item.favorite = Boolean(patch.favorite);
    });
    return this.afterWidgetChange();
  }

  widgetDelete(id: string): AppState {
    this.store.update((state) => {
      const index = state.widgetItems.findIndex((i) => i.id === id);
      if (index === -1) fail('لم يتم العثور على العنصر المطلوب.');
      state.widgetItems.splice(index, 1);
      const w = state.settings.widget;
      if (w.currentId === id) w.currentId = null;
      if (w.pinnedId === id) w.pinnedId = null;
    });
    return this.afterWidgetChange();
  }

  widgetToggle(id: string, field: 'favorite' | 'enabled'): AppState {
    if (field !== 'favorite' && field !== 'enabled') fail('إجراء غير معروف.');
    this.store.update((state) => {
      const item = this.requireWidgetItem(state, id);
      if (field === 'favorite') item.favorite = !item.favorite;
      else item.enabled = !item.enabled;
    });
    return this.afterWidgetChange();
  }

  widgetMove(id: string, direction: -1 | 1): AppState {
    this.store.update((state) => {
      this.requireWidgetItem(state, id);
      const list = [...state.widgetItems].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
      const index = list.findIndex((i) => i.id === id);
      const target = index + direction;
      if (index === -1 || target < 0 || target >= list.length) return;
      [list[index], list[target]] = [list[target], list[index]];
      list.forEach((item, idx) => {
        item.order = idx + 1;
      });
    });
    return this.afterWidgetChange();
  }

  widgetSetCurrent(id: string): AppState {
    this.store.update((state) => {
      const item = this.requireWidgetItem(state, id);
      if (!item.enabled) fail('هذا العنصر معطّل؛ فعّله أولًا لعرضه.');
      const w = state.settings.widget;
      w.currentId = id;
      if (w.pinnedId) w.pinnedId = id;
    });
    return this.afterWidgetChange();
  }

  widgetSetPinned(id: string | null): AppState {
    this.store.update((state) => {
      const w = state.settings.widget;
      if (id === null) {
        w.pinnedId = null;
      } else {
        const item = this.requireWidgetItem(state, id);
        if (!item.enabled) fail('لا يمكن تثبيت عنصر معطّل.');
        w.pinnedId = id;
        w.currentId = id;
      }
    });
    return this.afterWidgetChange();
  }

  widgetStep(direction: 1 | -1): AppState {
    this.store.update((state) => {
      const enabled = state.widgetItems.filter((i) => i.enabled).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
      if (enabled.length === 0) return;
      const w = state.settings.widget;
      const anchor = w.pinnedId ?? w.currentId;
      const idx = anchor ? enabled.findIndex((i) => i.id === anchor) : -1;
      const next = idx === -1 ? (direction === 1 ? enabled[0] : enabled[enabled.length - 1]) : enabled[(idx + direction + enabled.length) % enabled.length];
      w.currentId = next.id;
      if (w.pinnedId) w.pinnedId = next.id;
    });
    return this.afterWidgetChange();
  }

  widgetHide(): AppState {
    return this.setWidgetEnabled(false);
  }

  widgetOpenSettings(): void {
    this.showMainWindow('widget');
  }

  // ───────────────────────────── Data management ─────────────────────────────

  async exportData(kind: ExportKind): Promise<ExportResult> {
    try {
      const date = new Date();
      const stamp = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      let defaultName = `mudhakker-backup-${stamp}.json`;
      let payload: unknown;
      if (kind === 'backup') {
        payload = {
          format: DATA_FORMAT_BACKUP,
          version: DATA_VERSION,
          app: APP_NAME,
          appVersion: app.getVersion(),
          exportedAt: date.toISOString(),
          data: this.store.getState(),
        };
      } else if (kind === 'dhikr') {
        defaultName = `mudhakker-custom-dhikr-${stamp}.json`;
        payload = {
          format: DATA_FORMAT_DHIKR,
          version: DATA_VERSION,
          exportedAt: date.toISOString(),
          items: this.store.getCustomDhikr(),
        };
      } else if (kind === 'widget') {
        defaultName = `mudhakker-widget-content-${stamp}.json`;
        payload = {
          format: DATA_FORMAT_WIDGET,
          version: DATA_VERSION,
          exportedAt: date.toISOString(),
          items: this.store.getState().widgetItems,
        };
      } else {
        return { status: 'error', message: 'نوع التصدير غير معروف.' };
      }

      const saveOptions: Electron.SaveDialogOptions = {
        title: 'حفظ الملف',
        defaultPath: path.join(app.getPath('documents'), defaultName),
        filters: [{ name: 'ملفات JSON', extensions: ['json'] }],
      };
      const owner = this.mainWindow && !this.mainWindow.isDestroyed() ? this.mainWindow : null;
      const result = owner ? await dialog.showSaveDialog(owner, saveOptions) : await dialog.showSaveDialog(saveOptions);
      if (result.canceled || !result.filePath) return { status: 'canceled' };
      fs.writeFileSync(result.filePath, JSON.stringify(payload, null, 2), 'utf8');
      if (kind === 'backup') {
        this.store.update((state) => {
          state.settings.ui.lastBackupAt = date.toISOString();
        });
        this.broadcastState();
      }
      return { status: 'exported', filePath: result.filePath };
    } catch (error) {
      console.error('[data] export failed', error);
      return { status: 'error', message: 'تعذّر إنشاء الملف. تحقّق من موقع الحفظ وصلاحيات الكتابة.' };
    }
  }

  async importBackup(): Promise<ImportResult> {
    try {
      const openOptions: Electron.OpenDialogOptions = {
        title: 'اختيار نسخة احتياطية',
        properties: ['openFile'],
        filters: [{ name: 'نسخة احتياطية لمُذَكِّر', extensions: ['json'] }],
      };
      const owner = this.mainWindow && !this.mainWindow.isDestroyed() ? this.mainWindow : null;
      const result = owner ? await dialog.showOpenDialog(owner, openOptions) : await dialog.showOpenDialog(openOptions);
      if (result.canceled || result.filePaths.length === 0) return { status: 'canceled' };
      const filePath = result.filePaths[0];
      const stat = fs.statSync(filePath);
      if (stat.size > 10 * 1024 * 1024) {
        return { status: 'error', message: 'حجم الملف كبير جدًا ولا يبدو نسخة احتياطية صالحة.' };
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      } catch {
        return { status: 'error', message: 'تعذّر قراءة الملف؛ تأكّد من أنه ملف JSON صالح.' };
      }
      const obj = parsed as Record<string, unknown>;
      if (!obj || obj.format !== DATA_FORMAT_BACKUP || typeof obj.data !== 'object' || obj.data === null) {
        return { status: 'error', message: 'الملف المختار ليس نسخة احتياطية صالحة لمُذَكِّر.' };
      }
      const next = normalizeState(obj.data);
      const before = clone(this.store.getSettings());
      this.store.replaceState(next);
      const after = this.store.getSettings();
      this.applySettingsChanges(before, after);
      this.scheduler.reschedule();
      this.widget.applyState(this.store.getState());
      this.broadcastState();
      return { status: 'imported', message: 'تمت استعادة النسخة الاحتياطية بنجاح.' };
    } catch (error) {
      console.error('[data] import failed', error);
      return { status: 'error', message: 'تعذّر استيراد النسخة الاحتياطية. لم يتم تغيير بياناتك.' };
    }
  }

  resetSettings(): AppState {
    const before = clone(this.store.getSettings());
    this.store.resetSettingsOnly();
    const after = this.store.getSettings();
    this.applySettingsChanges(before, after);
    this.scheduler.reschedule();
    this.broadcastState();
    return this.store.getState();
  }

  resetAll(): AppState {
    const before = clone(this.store.getSettings());
    this.store.resetAll();
    const after = this.store.getSettings();
    this.applySettingsChanges(before, after);
    this.scheduler.reschedule();
    this.widget.applyState(this.store.getState());
    this.broadcastState();
    return this.store.getState();
  }

  // ───────────────────────────── IPC ─────────────────────────────

  private registerIpc(): void {
    ipcMain.handle('app:bootstrap', () => this.getBootstrap());
    ipcMain.handle('state:update-settings', (_e, patch) => this.updateSettings(patch));
    ipcMain.handle('appearance:notification:save', (_e, appearance: NotificationAppearance) => this.saveNotificationAppearance(appearance));
    ipcMain.handle('appearance:widget:save', (_e, appearance: WidgetAppearance) => this.saveWidgetAppearance(appearance));

    ipcMain.handle('dhikr:add', (_e, input: DhikrInput) => this.dhikrAdd(input));
    ipcMain.handle('dhikr:update', (_e, id: string, patch: Partial<DhikrInput>) => this.dhikrUpdate(id, patch));
    ipcMain.handle('dhikr:delete', (_e, id: string) => this.dhikrDelete(id));
    ipcMain.handle('dhikr:toggle', (_e, id: string, field) => this.dhikrToggle(id, field));
    ipcMain.handle('dhikr:move', (_e, id: string, direction: -1 | 1) => this.dhikrMove(id, direction));

    ipcMain.handle('widget:add', (_e, input: WidgetItemInput) => this.widgetAdd(input));
    ipcMain.handle('widget:update', (_e, id: string, patch: Partial<WidgetItemInput>) => this.widgetUpdate(id, patch));
    ipcMain.handle('widget:delete', (_e, id: string) => this.widgetDelete(id));
    ipcMain.handle('widget:toggle', (_e, id: string, field) => this.widgetToggle(id, field));
    ipcMain.handle('widget:move', (_e, id: string, direction: -1 | 1) => this.widgetMove(id, direction));
    ipcMain.handle('widget:set-current', (_e, id: string) => this.widgetSetCurrent(id));
    ipcMain.handle('widget:set-pinned', (_e, id: string | null) => this.widgetSetPinned(id));
    ipcMain.handle('widget:next', () => this.widgetStep(1));
    ipcMain.handle('widget:prev', () => this.widgetStep(-1));
    ipcMain.handle('widget:hide', () => this.widgetHide());
    ipcMain.handle('widget:open-settings', () => this.widgetOpenSettings());
    ipcMain.on('widget:drag-start', () => this.widget.startDrag());
    ipcMain.on('widget:drag-end', () => this.widget.endDrag());

    ipcMain.handle('notification:preview', (_e, appearance?: NotificationAppearance) => {
      this.scheduler.preview(appearance ? sanitizeNotificationAppearance(appearance) : undefined);
    });
    ipcMain.handle('notification:test', () => {
      this.scheduler.testNotification();
    });
    ipcMain.on('notification:ready', (_e, size: { width: number; height: number }) => {
      if (size && Number.isFinite(size.width) && Number.isFinite(size.height)) this.overlay.notifyReady(size);
    });
    ipcMain.on('notification:resize', (_e, size: { width: number; height: number }) => {
      if (size && Number.isFinite(size.width) && Number.isFinite(size.height)) this.overlay.notifyResize(size);
    });
    ipcMain.on('notification:dismiss', () => this.overlay.requestHide());
    ipcMain.on('notification:hidden', () => this.overlay.finishHide());
    ipcMain.on('overlay:set-ignore-mouse', (_e, ignore: boolean) => this.overlay.setIgnoreMouse(Boolean(ignore)));

    ipcMain.handle('data:export', (_e, kind: ExportKind) => this.exportData(kind));
    ipcMain.handle('data:import-backup', () => this.importBackup());
    ipcMain.handle('data:reset-settings', () => this.resetSettings());
    ipcMain.handle('data:reset-all', () => this.resetAll());
    ipcMain.handle('data:open-folder', async () => {
      const target = path.dirname(this.store.filePath);
      const error = await shell.openPath(target);
      if (error) throw new Error('تعذّر فتح مجلد البيانات.');
    });
    ipcMain.handle('displays:list', () => getAllDisplaysInfo());
  }

  // ───────────────────────────── Lifecycle ─────────────────────────────

  dispose(): void {
    this.isQuitting = true;
    if (this.boundsTimer) clearTimeout(this.boundsTimer);
    if (this.displayTimer) clearTimeout(this.displayTimer);
    this.saveMainBounds();
    this.store.flush();
    try {
      globalShortcut.unregisterAll();
    } catch {
      // ignore
    }
    this.widget.destroy();
    this.overlay.destroy();
    if (this.tray) {
      this.tray.destroy();
      this.tray = null;
    }
  }

  private attachTestHooks(): void {
    if (process.env.MUDHAKKER_TEST !== '1') return;
    (globalThis as Record<string, unknown>).__mudhakkerTest = {
      app: this,
      state: () => this.store.getState(),
      runtime: () => this.scheduler.getRuntime(),
      fireScheduled: () => this.scheduler.triggerScheduledNow(),
      resume: () => this.handleResume(),
      suspend: () => this.scheduler.suspend(),
      displayChange: () => this.handleDisplayChange(),
      showMain: (section?: SectionId) => this.showMainWindow(section),
      hideMain: () => this.mainWindow?.hide(),
      togglePause: () => this.togglePause(),
      setWidgetEnabled: (enabled: boolean) => this.setWidgetEnabled(enabled),
      windowCount: () => BrowserWindow.getAllWindows().length,
      overlay: this.overlay,
      widget: this.widget,
      scheduler: this.scheduler,
    };
  }
}
