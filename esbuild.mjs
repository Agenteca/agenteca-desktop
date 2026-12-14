import { copyFile, mkdir, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { build } from 'esbuild';

const production = process.argv.includes('--production');
await rm('dist', { recursive: true, force: true });

// Main process and preload: CommonJS for Electron; `electron` is provided by Electron itself.
for (const [entry, out] of [
  ['src/main.ts', 'dist/main.js'],
  ['src/preload.ts', 'dist/preload.js'],
]) {
  await build({
    entryPoints: [entry],
    outfile: out,
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: 'node22',
    external: ['electron'],
    sourcemap: !production,
    minify: production,
    logLevel: 'info',
  });
}

// The window: a page with no access to Node, served by the app itself (app://agenteca/).
await build({
  entryPoints: ['renderer/main.ts'],
  outfile: 'dist/renderer/renderer.js',
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  sourcemap: false,
  minify: production,
  logLevel: 'info',
});
for (const file of ['index.html', 'webview.css', 'desktop.css', 'icon.svg']) {
  await copyFile(path.join('renderer', file), path.join('dist', 'renderer', file));
}
await copyFile(path.join('build', 'icon.png'), path.join('dist', 'icon.png'));

// ahub itself, in one file (built by @agenteca/cli): the app runs it with the Node.js inside
// Electron, so its users install nothing else. Its license notices travel with it.
const cliDist = path.dirname(createRequire(import.meta.url).resolve('@agenteca/cli'));
await mkdir('dist/ahub', { recursive: true });
for (const file of ['ahub.cjs', 'ahub.cjs.LEGAL.txt']) {
  await copyFile(path.join(cliDist, '..', 'bundle', file), path.join('dist', 'ahub', file));
}
