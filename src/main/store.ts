import fs from 'node:fs';
import path from 'node:path';
import { getBuiltinDhikr } from './data/builtinDhikr';
import {
  DEFAULT_WIDGET_ITEMS,
  getDefaultSettings,
  getDefaultState,
  sanitizeCustomDhikr,
  sanitizeSettings,
  sanitizeWidgetItem,
} from './data/defaults';
import type { AppSettings, AppState, DhikrItem, WidgetItem } from '../shared/types';

type Obj = Record<string, unknown>;

function asObj(value: unknown): Obj {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Obj) : {};
}

/** Merge built-in definitions from code with user preferences saved on disk. */
export function syncBuiltinDhikr(saved: unknown): DhikrItem[] {
  const savedList: Obj[] = Array.isArray(saved) ? saved.map(asObj) : [];
  const byKey = new Map<string, Obj>();
  for (const item of savedList) {
    if (item.origin === 'builtin' || (typeof item.id === 'string' && item.id.startsWith('builtin:'))) {
      const key = typeof item.builtinKey === 'string' ? item.builtinKey : typeof item.id === 'string' ? item.id.replace(/^builtin:/, '') : '';
      if (key) byKey.set(key, item);
    }
  }

  const builtins = getBuiltinDhikr().map((def) => {
    const prev = byKey.get(def.builtinKey ?? '');
    if (!prev) return def;
    const policyNever = def.category === 'after-prayer';
    return {
      ...def,
      enabled: typeof prev.enabled === 'boolean' ? prev.enabled : def.enabled,
      favorite: typeof prev.favorite === 'boolean' ? prev.favorite : def.favorite,
      allowNotification: policyNever ? false : typeof prev.allowNotification === 'boolean' ? prev.allowNotification : def.allowNotification,
      order: typeof prev.order === 'number' && Number.isFinite(prev.order) ? prev.order : def.order,
    };
  });

  const custom: DhikrItem[] = [];
  const usedIds = new Set<string>();
  let nextOrder = 1000;
  for (const raw of savedList) {
    if (raw.origin === 'builtin' || (typeof raw.id === 'string' && raw.id.startsWith('builtin:'))) continue;
    const item = sanitizeCustomDhikr(raw, nextOrder);
    if (!item) continue;
    if (usedIds.has(item.id)) item.id = `${item.id}-${Math.random().toString(36).slice(2, 6)}`;
    usedIds.add(item.id);
    if (typeof raw.order !== 'number') {
      item.order = nextOrder;
      nextOrder += 1;
    }
    custom.push(item);
  }

  return [...builtins, ...custom];
}

function normalizeWidgetItems(raw: unknown): WidgetItem[] {
  if (!Array.isArray(raw)) return DEFAULT_WIDGET_ITEMS.map((i) => ({ ...i }));
  const used = new Set<string>();
  const result: WidgetItem[] = [];
  raw.forEach((entry, index) => {
    const item = sanitizeWidgetItem(entry, index + 1);
    if (!item) return;
    if (used.has(item.id)) item.id = `${item.id}-${Math.random().toString(36).slice(2, 6)}`;
    used.add(item.id);
    result.push(item);
  });
  return result;
}

export function normalizeState(raw: unknown): AppState {
  const o = asObj(raw);
  const settings = sanitizeSettings(o.settings);
  const dhikr = syncBuiltinDhikr(o.dhikr);
  const widgetItems = normalizeWidgetItems(o.widgetItems);

  // Repair widget pointers so they always reference enabled content when possible.
  const enabled = widgetItems.filter((i) => i.enabled).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  if (settings.widget.pinnedId && !enabled.some((i) => i.id === settings.widget.pinnedId)) {
    settings.widget.pinnedId = null;
  }
  if (!settings.widget.currentId || !enabled.some((i) => i.id === settings.widget.currentId)) {
    settings.widget.currentId = enabled[0]?.id ?? null;
  }

  return { settings, dhikr, widgetItems };
}

export class Store {
  readonly filePath: string;
  readonly backupPath: string;
  readonly tmpPath: string;
  private state: AppState;
  private saveTimer: NodeJS.Timeout | null = null;

  constructor(dataDir: string) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.filePath = path.join(dataDir, 'mudhakker-data.json');
    this.backupPath = path.join(dataDir, 'mudhakker-data.bak.json');
    this.tmpPath = path.join(dataDir, 'mudhakker-data.tmp.json');
    this.state = this.load();
  }

  getState(): AppState {
    return this.state;
  }

  private readFile(file: string): AppState | null {
    try {
      if (!fs.existsSync(file)) return null;
      const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
      if (!raw || typeof raw !== 'object') return null;
      return normalizeState(raw);
    } catch (error) {
      console.error('[store] Failed to read', file, error);
      return null;
    }
  }

  private load(): AppState {
    const primary = this.readFile(this.filePath);
    if (primary) return primary;
    const backup = this.readFile(this.backupPath);
    if (backup) {
      console.warn('[store] Restored data from backup file');
      return backup;
    }
    const state = getDefaultState();
    state.dhikr = syncBuiltinDhikr([]);
    return state;
  }

  private writeNow(): void {
    try {
      const json = JSON.stringify(this.state, null, 2);
      fs.writeFileSync(this.tmpPath, json, 'utf8');
      if (fs.existsSync(this.filePath)) {
        try {
          fs.copyFileSync(this.filePath, this.backupPath);
        } catch {
          // Non-fatal: backup refresh failed.
        }
      }
      try {
        fs.renameSync(this.tmpPath, this.filePath);
      } catch {
        fs.writeFileSync(this.filePath, json, 'utf8');
        try {
          fs.unlinkSync(this.tmpPath);
        } catch {
          // ignore
        }
      }
    } catch (error) {
      console.error('[store] Failed to persist data', error);
    }
  }

  /** Persist immediately (used for meaningful state changes). */
  save(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.writeNow();
  }

  /** Debounced persist for high-frequency updates (window moves, drags). */
  saveSoon(delay = 250): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.writeNow();
    }, delay);
  }

  flush(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
      this.writeNow();
    }
  }

  update(mutator: (state: AppState) => void, options: { persist?: 'now' | 'soon' | 'none' } = {}): AppState {
    mutator(this.state);
    const mode = options.persist ?? 'now';
    if (mode === 'now') this.save();
    else if (mode === 'soon') this.saveSoon();
    return this.state;
  }

  /** Replace the whole state (backup import / full reset). */
  replaceState(next: AppState): AppState {
    this.state = next;
    this.save();
    return this.state;
  }

  resetSettingsOnly(): AppState {
    const defaults = getDefaultSettings();
    const enabled = this.state.widgetItems
      .filter((i) => i.enabled)
      .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
    defaults.widget.enabled = true;
    defaults.widget.currentId = enabled[0]?.id ?? null;
    defaults.widget.pinnedId = null;
    this.state.settings = defaults;
    this.save();
    return this.state;
  }

  resetAll(): AppState {
    const state = getDefaultState();
    state.dhikr = syncBuiltinDhikr([]);
    state.widgetItems = DEFAULT_WIDGET_ITEMS.map((i) => ({ ...i }));
    state.settings.widget.currentId = state.widgetItems[0]?.id ?? null;
    this.state = state;
    this.save();
    return this.state;
  }

  getCustomDhikr(): DhikrItem[] {
    return this.state.dhikr.filter((i) => i.origin === 'custom');
  }

  getSettings(): AppSettings {
    return this.state.settings;
  }
}
