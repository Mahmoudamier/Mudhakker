// Moves the previous dist/renderer out of the way before a Vite build so the new
// output never mixes with stale hashed assets. Moving (rename) is atomic and avoids
// bulk deletions, which some sandboxed build environments restrict.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const target = path.join(root, 'dist', 'renderer');

if (fs.existsSync(target)) {
  const aside = path.join(os.tmpdir(), `mudhakker-renderer-old-${Date.now()}`);
  try {
    fs.renameSync(target, aside);
    console.log('Moved previous dist/renderer aside');
  } catch (error) {
    console.warn('Could not move previous dist/renderer aside:', error?.message || error);
  }
}
