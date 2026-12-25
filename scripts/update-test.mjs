// Tries the updates of the app without publishing anything:
//   node scripts/update-test.mjs config <version> <folder>   writes <folder>.json, the electron-builder
//     configuration of a copy of the app with that version, which looks for its updates on this machine
//   node scripts/update-test.mjs serve <folder>              serves that folder to these copies
import { createReadStream, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';

const PORT = 8099;
const [command, ...args] = process.argv.slice(2);

if (command === 'config') {
  const [version, folder] = args;
  const { build } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const config = {
    ...build,
    publish: [{ provider: 'generic', url: `http://127.0.0.1:${PORT}/` }],
    directories: { ...build.directories, output: folder },
    extraMetadata: { version },
  };
  mkdirSync(folder, { recursive: true });
  writeFileSync(`${folder}.json`, JSON.stringify(config, null, 2));
} else if (command === 'serve') {
  createServer((request, response) => {
    // Only the names of the folder: nothing above it can be asked for.
    const file = path.join(args[0], path.basename(new URL(request.url, 'http://localhost').pathname));
    const size = statSync(file, { throwIfNoEntry: false })?.isFile() ? statSync(file).size : undefined;
    console.log(`${request.method} ${request.url} ${size ?? 'not found'}`);
    if (size === undefined) return response.writeHead(404).end();
    response.writeHead(200, { 'Content-Length': size });
    createReadStream(file).pipe(response);
  }).listen(PORT, '127.0.0.1');
} else {
  console.error('usage: update-test.mjs config <version> <folder> | serve <folder>');
  process.exit(1);
}
