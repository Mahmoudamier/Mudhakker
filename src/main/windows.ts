import { app, BrowserWindow, screen } from 'electron';
import path from 'node:path';
import { OVERLAY_SHADOW_MARGIN, WIDGET_SHADOW_MARGIN } from '../shared/constants';
import { getEnabledWidgetItems, pickNextWidgetItem } from '../shared/schedule';
import type {
  AppSettings,
  AppState,
  DisplayInfo,
  NotificationAppearance,
  NotificationPayload,
  WidgetAppearance,
} from '../shared/types';
import type { Store } from './store';

export function resourcePath(name: string): string {
  return app.isPackaged ? path.join(process.resourcesPath, name) : path.join(app.getAppPath(), 'resources', name);
}

export function preloadPath(): string {
  return path.join(__dirname, 'preload.cjs');
}

function rendererFile(page: string): string {
  return path.join(__dirname, '..', 'renderer', page);
}

export function loadRendererWindow(win: BrowserWindow, page: string): void {
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void win.loadURL(`${devUrl.replace(/\/$/, '')}/${page}`);
  } else {
    void win.loadFile(rendererFile(page));
  }
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(max, Math.max(min, value));
}

export function getAllDisplaysInfo(): DisplayInfo[] {
  const primary = screen.getPrimaryDisplay();
  const displays = screen.getAllDisplays().sort((a, b) => {
    if (a.id === primary.id) return -1;
    if (b.id === primary.id) return 1;
    return a.bounds.x - b.bounds.x;
  });
  let extraIndex = 0;
  return displays.map((d) => {
    const isPrimary = d.id === primary.id;
    let label = isPrimary ? `الشاشة الرئيسية — ${d.size.width}×${d.size.height}` : '';
    if (!isPrimary) {
      extraIndex += 1;
      label = `شاشة إضافية ${extraIndex} — ${d.size.width}×${d.size.height}`;
    }
    return {
      id: String(d.id),
      label,
      width: d.size.width,
      height: d.size.height,
      scaleFactor: d.scaleFactor,
      isPrimary,
      workArea: { ...d.workArea },
    };
  });
}

function resolveNotificationDisplay(notifications: AppSettings['notifications']) {
  if (notifications.monitorId === 'cursor') {
    return screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  }
  const byId = screen.getAllDisplays().find((d) => String(d.id) === notifications.monitorId);
  return byId ?? screen.getPrimaryDisplay();
}

export function computeOverlayBounds(
  display: Electron.Display,
  windowWidth: number,
  windowHeight: number,
  notifications: AppSettings['notifications'],
): { x: number; y: number; width: number; height: number } {
  const wa = display.workArea;
  const w = Math.min(windowWidth, Math.max(200, wa.width - 16));
  const h = Math.min(windowHeight, Math.max(120, wa.height - 16));
  const margin = 16;
  let x: number;
  let y: number;

  switch (notifications.position) {
    case 'top-left':
      x = wa.x + margin;
      y = wa.y + margin;
      break;
    case 'bottom-right':
      x = wa.x + wa.width - w - margin;
      y = wa.y + wa.height - h - margin;
      break;
    case 'bottom-left':
      x = wa.x + margin;
      y = wa.y + wa.height - h - margin;
      break;
    case 'custom': {
      const cx = wa.x + (wa.width * notifications.customPosition.xPercent) / 100;
      const cy = wa.y + (wa.height * notifications.customPosition.yPercent) / 100;
      x = cx - w / 2;
      y = cy - h / 2;
      break;
    }
    case 'top-right':
    default:
      x = wa.x + wa.width - w - margin;
      y = wa.y + margin;
      break;
  }

  x = Math.round(clamp(x, wa.x + 4, wa.x + wa.width - w - 4));
  y = Math.round(clamp(y, wa.y + 4, wa.y + wa.height - h - 4));
  return { x, y, width: w, height: h };
}

interface OverlayOptions {
  getSettings: () => AppSettings;
  onVisibilityChange: () => void;
}

export class OverlayController {
  win: BrowserWindow | null = null;
  private loaded = false;
  private visible = false;
  private payload: NotificationPayload | null = null;
  private hideTimer: NodeJS.Timeout | null = null;
  private forceHideTimer: NodeJS.Timeout | null = null;
  private hideSent = false;
  private ignoringMouse = true;

  constructor(private readonly options: OverlayOptions) {}

  isVisible(): boolean {
    return this.visible;
  }

  private ensureWindow(): BrowserWindow {
    if (this.win && !this.win.isDestroyed()) return this.win;

    const win = new BrowserWindow({
      width: 460,
      height: 280,
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      focusable: false,
      alwaysOnTop: true,
      hasShadow: false,
      roundedCorners: false,
      acceptFirstMouse: true,
      title: 'مُذَكِّر',
      webPreferences: {
        preload: preloadPath(),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
        devTools: !app.isPackaged,
      },
    });

    win.setMenuBarVisibility(false);
    win.setAlwaysOnTop(true, 'floating');
    win.setSkipTaskbar(true);
    try {
      win.setIgnoreMouseEvents(true, { forward: true });
    } catch {
      // Ignore if not supported.
    }
    this.ignoringMouse = true;
    this.win = win;
    this.loaded = false;

    win.webContents.on('did-finish-load', () => {
      if (this.win !== win) return;
      this.loaded = true;
      if (this.payload) {
        win.webContents.send('notification:show', this.payload);
      }
    });

    win.webContents.on('render-process-gone', () => {
      this.loaded = false;
      this.visible = false;
      this.payload = null;
      this.options.onVisibilityChange();
    });

    win.on('closed', () => {
      if (this.win === win) {
        this.win = null;
        this.loaded = false;
        this.visible = false;
        this.payload = null;
      }
    });

    loadRendererWindow(win, 'notification.html');
    return win;
  }

  show(payload: NotificationPayload): void {
    this.clearTimers();
    this.hideSent = false;
    this.payload = payload;
    const win = this.ensureWindow();
    if (this.loaded) {
      win.webContents.send('notification:show', payload);
    }
    // The renderer will report its measured size via notifyReady, which positions and shows the window.
  }

  notifyReady(size: { width: number; height: number }): void {
    if (!this.payload || !this.win || this.win.isDestroyed()) return;
    const width = clamp(Math.round(size.width), 200, 1400);
    const height = clamp(Math.round(size.height), 100, 1400);
    const settings = this.options.getSettings();
    const display = resolveNotificationDisplay(settings.notifications);
    const bounds = computeOverlayBounds(display, width, height, settings.notifications);

    this.win.setBounds(bounds, false);
    this.win.setAlwaysOnTop(true, 'floating');
    this.win.setSkipTaskbar(true);
    if (!this.win.isVisible()) {
      this.win.showInactive();
    }
    if (!this.visible) {
      this.visible = true;
      this.options.onVisibilityChange();
    }
    this.ignoringMouse = true;
    try {
      this.win.setIgnoreMouseEvents(true, { forward: true });
    } catch {
      // ignore
    }
    this.startAutoHide(this.payload.durationMs);
  }

  notifyResize(size: { width: number; height: number }): void {
    if (!this.payload || !this.win || this.win.isDestroyed() || !this.visible) return;
    const width = clamp(Math.round(size.width), 200, 1400);
    const height = clamp(Math.round(size.height), 100, 1400);
    const settings = this.options.getSettings();
    const display = resolveNotificationDisplay(settings.notifications);
    const bounds = computeOverlayBounds(display, width, height, settings.notifications);
    const current = this.win.getBounds();
    if (current.x !== bounds.x || current.y !== bounds.y || current.width !== bounds.width || current.height !== bounds.height) {
      this.win.setBounds(bounds, false);
    }
  }

  private startAutoHide(durationMs: number): void {
    if (this.hideTimer) clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => {
      this.hideTimer = null;
      this.requestHide();
    }, Math.max(1000, durationMs));
  }

  requestHide(): void {
    if (!this.visible || !this.win || this.win.isDestroyed() || this.hideSent) return;
    this.hideSent = true;
    this.win.webContents.send('notification:hide');
    this.forceHideTimer = setTimeout(() => this.finishHide(), 500);
  }

  finishHide(): void {
    this.clearTimers();
    if (this.win && !this.win.isDestroyed()) {
      this.win.hide();
      try {
        this.win.setIgnoreMouseEvents(true, { forward: true });
      } catch {
        // ignore
      }
    }
    this.ignoringMouse = true;
    const wasVisible = this.visible;
    this.visible = false;
    this.hideSent = false;
    this.payload = null;
    if (wasVisible) this.options.onVisibilityChange();
  }

  hideImmediately(): void {
    const wasVisible = this.visible;
    this.clearTimers();
    if (this.win && !this.win.isDestroyed()) {
      this.win.hide();
      try {
        this.win.setIgnoreMouseEvents(true, { forward: true });
      } catch {
        // ignore
      }
    }
    this.ignoringMouse = true;
    this.visible = false;
    this.hideSent = false;
    this.payload = null;
    if (wasVisible) this.options.onVisibilityChange();
  }

  setIgnoreMouse(ignore: boolean): void {
    if (!this.win || this.win.isDestroyed() || !this.visible) return;
    if (ignore === this.ignoringMouse) return;
    this.ignoringMouse = ignore;
    try {
      if (ignore) this.win.setIgnoreMouseEvents(true, { forward: true });
      else this.win.setIgnoreMouseEvents(false);
    } catch {
      // ignore
    }
  }

  reposition(): void {
    if (!this.payload || !this.win || this.win.isDestroyed() || !this.visible) return;
    const b = this.win.getBounds();
    const settings = this.options.getSettings();
    const display = resolveNotificationDisplay(settings.notifications);
    const bounds = computeOverlayBounds(display, b.width, b.height, settings.notifications);
    this.win.setBounds(bounds, false);
  }

  private clearTimers(): void {
    if (this.hideTimer) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
    if (this.forceHideTimer) {
      clearTimeout(this.forceHideTimer);
      this.forceHideTimer = null;
    }
  }

  destroy(): void {
    this.clearTimers();
    if (this.win && !this.win.isDestroyed()) this.win.destroy();
    this.win = null;
    this.visible = false;
    this.payload = null;
  }
}

export function getWidgetWindowSize(appearance: WidgetAppearance): { width: number; height: number } {
  return {
    width: Math.round(appearance.width + WIDGET_SHADOW_MARGIN * 2),
    height: Math.round(appearance.height + WIDGET_SHADOW_MARGIN * 2),
  };
}

function intersectionArea(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.height, b.y + b.height);
  if (x2 <= x1 || y2 <= y1) return 0;
  return (x2 - x1) * (y2 - y1);
}

export function resolveWidgetPosition(
  pos: { x: number; y: number } | null,
  width: number,
  height: number,
): { x: number; y: number } {
  const primary = screen.getPrimaryDisplay();
  const clampToDisplay = (display: Electron.Display, x: number, y: number) => {
    const wa = display.workArea;
    return {
      x: Math.round(clamp(x, wa.x, Math.max(wa.x, wa.x + wa.width - width))),
      y: Math.round(clamp(y, wa.y, Math.max(wa.y, wa.y + wa.height - height))),
    };
  };

  if (pos) {
    const rect = { x: Math.round(pos.x), y: Math.round(pos.y), width, height };
    let best: { display: Electron.Display; area: number } | null = null;
    for (const display of screen.getAllDisplays()) {
      const area = intersectionArea(rect, display.workArea);
      if (area > 0 && (!best || area > best.area)) best = { display, area };
    }
    const minVisible = Math.min(width * height * 0.25, 80 * 60);
    if (best && best.area >= minVisible) {
      return clampToDisplay(best.display, rect.x, rect.y);
    }
  }

  const wa = primary.workArea;
  return {
    x: Math.round(wa.x + 28),
    y: Math.round(wa.y + Math.max(16, wa.height - height - 28)),
  };
}

interface WidgetOptions {
  store: Store;
  onRotate: () => void;
}

export class WidgetController {
  win: BrowserWindow | null = null;
  private loaded = false;
  private pendingShow = false;
  private programmaticMove = false;
  private dragTimer: NodeJS.Timeout | null = null;
  private dragStart: { cursorX: number; cursorY: number; x: number; y: number; width: number; height: number; startedAt: number } | null = null;
  private lastDragPos = { x: 0, y: 0 };
  private rotTimer: NodeJS.Timeout | null = null;
  private rotSignature = '';
  private lastAlwaysOnTop: boolean | null = null;

  constructor(private readonly options: WidgetOptions) {}

  private ensureWindow(state: AppState): BrowserWindow {
    if (this.win && !this.win.isDestroyed()) return this.win;
    const size = getWidgetWindowSize(state.settings.widgetAppearance);
    const position = resolveWidgetPosition(state.settings.widget.position, size.width, size.height);
    const alwaysOnTop = state.settings.widget.alwaysOnTop;

    const win = new BrowserWindow({
      x: position.x,
      y: position.y,
      width: size.width,
      height: size.height,
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      focusable: false,
      alwaysOnTop,
      hasShadow: false,
      roundedCorners: false,
      acceptFirstMouse: true,
      title: 'الويدجت الشخصية — مُذَكِّر',
      webPreferences: {
        preload: preloadPath(),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
        devTools: !app.isPackaged,
      },
    });

    win.setMenuBarVisibility(false);
    win.setSkipTaskbar(true);
    if (alwaysOnTop) win.setAlwaysOnTop(true, 'floating');
    this.lastAlwaysOnTop = alwaysOnTop;
    this.win = win;
    this.loaded = false;

    win.webContents.on('did-finish-load', () => {
      if (this.win !== win) return;
      this.loaded = true;
      if (this.pendingShow) {
        this.pendingShow = false;
        this.applyState(this.options.store.getState());
      }
    });

    win.webContents.on('render-process-gone', () => {
      this.loaded = false;
      this.win = null;
    });

    win.on('moved', () => {
      if (this.programmaticMove || this.dragStart || !this.win || this.win.isDestroyed()) return;
      const b = this.win.getBounds();
      this.savePosition(b.x, b.y);
    });

    win.on('closed', () => {
      if (this.win === win) {
        this.win = null;
        this.loaded = false;
      }
    });

    loadRendererWindow(win, 'widget.html');
    return win;
  }

  private savePosition(x: number, y: number): void {
    this.options.store.update(
      (state) => {
        state.settings.widget.position = { x: Math.round(x), y: Math.round(y) };
      },
      { persist: 'soon' },
    );
  }

  applyState(state: AppState): void {
    const { widget, widgetAppearance } = state.settings;
    if (!widget.enabled) {
      this.pendingShow = false;
      this.stopDrag();
      this.clearRotation();
      if (this.win && !this.win.isDestroyed() && this.win.isVisible()) {
        this.win.hide();
      }
      return;
    }

    const win = this.ensureWindow(state);
    const size = getWidgetWindowSize(widgetAppearance);
    const position = resolveWidgetPosition(widget.position, size.width, size.height);
    const target = { x: position.x, y: position.y, width: size.width, height: size.height };

    if (!this.loaded) {
      this.pendingShow = true;
    } else {
      if (this.lastAlwaysOnTop !== widget.alwaysOnTop) {
        if (widget.alwaysOnTop) win.setAlwaysOnTop(true, 'floating');
        else win.setAlwaysOnTop(false);
        this.lastAlwaysOnTop = widget.alwaysOnTop;
      }
      const current = win.getBounds();
      if (current.x !== target.x || current.y !== target.y || current.width !== target.width || current.height !== target.height) {
        this.programmaticMove = true;
        win.setBounds(target, false);
        this.programmaticMove = false;
      }
      win.setSkipTaskbar(true);
      if (!win.isVisible()) win.showInactive();
    }

    this.armRotation(state);
  }

  private rotationSignature(state: AppState): string | null {
    const w = state.settings.widget;
    const enabled = getEnabledWidgetItems(state.widgetItems);
    const shouldRotate = w.enabled && w.autoRotate && !w.pinnedId && enabled.length > 1;
    if (!shouldRotate) return null;
    return JSON.stringify([
      w.currentId,
      w.rotationSeconds,
      w.rotationMode,
      enabled.map((i) => i.id),
    ]);
  }

  private clearRotation(): void {
    if (this.rotTimer) {
      clearTimeout(this.rotTimer);
      this.rotTimer = null;
    }
    this.rotSignature = '';
  }

  private armRotation(state: AppState): void {
    const sig = this.rotationSignature(state);
    if (sig === null) {
      this.clearRotation();
      return;
    }
    if (sig === this.rotSignature && this.rotTimer) return;
    if (this.rotTimer) clearTimeout(this.rotTimer);
    this.rotSignature = sig;
    const seconds = Math.max(5, state.settings.widget.rotationSeconds);
    this.rotTimer = setTimeout(() => this.rotate(), seconds * 1000);
  }

  private rotate(): void {
    this.rotTimer = null;
    const state = this.options.store.getState();
    const w = state.settings.widget;
    if (!w.enabled || !w.autoRotate || w.pinnedId) {
      this.clearRotation();
      return;
    }
    const next = pickNextWidgetItem(state.widgetItems, w.currentId, w.rotationMode, 1);
    if (next && next.id !== w.currentId) {
      this.options.store.update((s) => {
        s.settings.widget.currentId = next.id;
      });
      this.options.onRotate();
    }
    // Re-arm using the fresh state. If the signature did not change, arm explicitly.
    const fresh = this.options.store.getState();
    this.rotSignature = '';
    this.armRotation(fresh);
  }

  startDrag(): void {
    if (!this.win || this.win.isDestroyed() || this.dragStart) return;
    const cursor = screen.getCursorScreenPoint();
    const b = this.win.getBounds();
    this.dragStart = {
      cursorX: cursor.x,
      cursorY: cursor.y,
      x: b.x,
      y: b.y,
      width: b.width,
      height: b.height,
      startedAt: Date.now(),
    };
    this.lastDragPos = { x: b.x, y: b.y };
    this.dragTimer = setInterval(() => {
      if (!this.win || this.win.isDestroyed() || !this.dragStart) {
        this.stopDrag();
        return;
      }
      const ds = this.dragStart;
      if (Date.now() - ds.startedAt > 90_000) {
        this.endDrag();
        return;
      }
      const cur = screen.getCursorScreenPoint();
      const nx = ds.x + (cur.x - ds.cursorX);
      const ny = ds.y + (cur.y - ds.cursorY);
      if (nx !== this.lastDragPos.x || ny !== this.lastDragPos.y) {
        this.lastDragPos = { x: nx, y: ny };
        this.programmaticMove = true;
        this.win.setBounds({ x: nx, y: ny, width: ds.width, height: ds.height }, false);
        this.programmaticMove = false;
      }
    }, 16);
  }

  endDrag(): void {
    if (!this.dragStart) return;
    const ds = this.dragStart;
    this.stopDrag();
    if (!this.win || this.win.isDestroyed()) return;
    const b = this.win.getBounds();
    const clamped = resolveWidgetPosition({ x: b.x, y: b.y }, ds.width, ds.height);
    if (clamped.x !== b.x || clamped.y !== b.y) {
      this.programmaticMove = true;
      this.win.setBounds({ x: clamped.x, y: clamped.y, width: ds.width, height: ds.height }, false);
      this.programmaticMove = false;
    }
    this.savePosition(clamped.x, clamped.y);
    this.options.store.flush();
  }

  stopDrag(): void {
    if (this.dragTimer) {
      clearInterval(this.dragTimer);
      this.dragTimer = null;
    }
    this.dragStart = null;
  }

  reposition(): void {
    if (!this.win || this.win.isDestroyed()) return;
    this.applyState(this.options.store.getState());
  }

  destroy(): void {
    this.stopDrag();
    this.clearRotation();
    if (this.win && !this.win.isDestroyed()) this.win.destroy();
    this.win = null;
    this.loaded = false;
  }
}

export { OVERLAY_SHADOW_MARGIN, WIDGET_SHADOW_MARGIN };
