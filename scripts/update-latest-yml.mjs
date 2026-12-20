// After the Windows installer is signed, its bytes change: this rewrites the size and the sha512 of
// the files listed in release/latest.yml (read by the app to update itself), and drops the
// blockmap of the unsigned file, so that the app downloads the whole signed installer.
// Usage: node scripts/update-latest-yml.mjs [release-folder]
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const dir = process.argv[2] ?? 'release';
const ymlPath = path.join(dir, 'latest.yml');
const lines = readFileSync(ymlPath, 'utf8').split('\n');

const facts = (file) => {
  const bytes = readFileSync(path.join(dir, file));
  return {
    sha512: createHash('sha512').update(bytes).digest('base64'),
    size: statSync(path.join(dir, file)).size,
  };
};

let current; // the file the next sha512/size lines belong to
const out = [];
for (const line of lines) {
  const url = /^(\s*-\s*url:\s*)(\S+)\s*$/.exec(line);
  const top = /^path:\s*(\S+)\s*$/.exec(line);
  if (url) current = { file: url[2] };
  if (top) current = { file: top[1] };
  if (/^\s*blockMapSize:/.test(line)) continue;
  const sha = /^(\s*)sha512:/.exec(line);
  const size = /^(\s*)size:/.exec(line);
  if (sha && current) out.push(`${sha[1]}sha512: ${facts(current.file).sha512}`);
  else if (size && current) out.push(`${size[1]}size: ${facts(current.file).size}`);
  else out.push(line);
}
writeFileSync(ymlPath, out.join('\n'));

for (const line of out) {
  const url = /url:\s*(\S+)/.exec(line);
  if (url && existsSync(path.join(dir, `${url[1]}.blockmap`))) rmSync(path.join(dir, `${url[1]}.blockmap`));
}
console.log(out.join('\n'));
