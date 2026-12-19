import { build } from 'esbuild';
import { rmSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'dist', 'main');
const testDir = path.join(root, 'dist', 'test');

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
mkdirSync(testDir, { recursive: true });

const common = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  logLevel: 'info',
  sourcemap: false,
};

await build({
  ...common,
  entryPoints: [path.join(root, 'src', 'main', 'main.ts')],
  outfile: path.join(outDir, 'main.cjs'),
  external: ['electron'],
});

await build({
  ...common,
  entryPoints: [path.join(root, 'src', 'preload', 'preload.ts')],
  outfile: path.join(outDir, 'preload.cjs'),
  external: ['electron'],
});

// Pure scheduling logic bundle for unit tests.
await build({
  ...common,
  entryPoints: [path.join(root, 'src', 'shared', 'schedule.ts')],
  outfile: path.join(testDir, 'schedule.cjs'),
  external: ['electron'],
});

console.log('Main, preload and test bundles built.');
