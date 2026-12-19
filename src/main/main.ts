import { app, globalShortcut } from 'electron';
import path from 'node:path';
import { APP_ID } from '../shared/constants';
import { MudhakkerApp } from './app';

// Keep a stable, ASCII data directory (%APPDATA%\Mudhakker) regardless of locale.
app.setName('Mudhakker');
const dataDir = process.env.MUDHAKKER_DATA_DIR
  ? path.resolve(process.env.MUDHAKKER_DATA_DIR)
  : path.join(app.getPath('appData'), 'Mudhakker');
app.setPath('userData', dataDir);

if (process.platform === 'win32') {
  app.setAppUserModelId(APP_ID);
}

const gotLock = app.requestSingleInstanceLock();
let controller: MudhakkerApp | null = null;

if (!gotLock) {
  // Another instance already owns the app. The request above already notified it
  // (second-instance); exit cleanly so launchers do not report an error.
  app.exit(0);
} else {
  app.on('second-instance', () => {
    controller?.showMainWindow();
  });

  app.whenReady().then(() => {
    const startHidden = process.argv.includes('--hidden');
    controller = new MudhakkerApp(dataDir, startHidden);
    controller.init();
  });

  app.on('activate', () => {
    controller?.showMainWindow();
  });

  // The application lives in the system tray; closing the main window only hides it.
  app.on('window-all-closed', () => {
    // Intentionally empty on Windows.
  });

  app.on('before-quit', () => {
    if (controller && !controller.isQuitting) {
      controller.isQuitting = true;
      controller.dispose();
    }
  });

  app.on('will-quit', () => {
    // Safety net: ensure shortcut registrations are always released.
    globalShortcut.unregisterAll();
  });
}

process.on('uncaughtException', (error) => {
  console.error('[main] Uncaught exception', error);
});
process.on('unhandledRejection', (reason) => {
  console.error('[main] Unhandled rejection', reason);
});
