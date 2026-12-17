import { build } from 'esbuild';
import path from 'node:path';

const root = path.resolve(__dirname, '..');

async function main() {
  await Promise.all([
    build({
      entryPoints: [path.join(root, 'src/main/index.ts')],
      outfile: path.join(root, 'dist-electron/main/index.js'),
      bundle: true,
      platform: 'node',
      format: 'cjs',
      target: 'node22',
      external: ['electron', 'better-sqlite3', 'pdfjs-dist', 'electron-updater'],
      alias: { '@': path.join(root, 'src') },
      sourcemap: false,
    }),
    build({
      entryPoints: [path.join(root, 'src/preload/index.ts')],
      outfile: path.join(root, 'dist-electron/preload/index.js'),
      bundle: true,
      platform: 'node',
      format: 'cjs',
      target: 'node22',
      external: ['electron'],
      alias: { '@': path.join(root, 'src') },
      sourcemap: false,
    }),
  ]);
  console.log('Electron main e preload compilados em dist-electron/.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
