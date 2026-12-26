// Uses the app through its window, with real mouse clicks, as a person would:
//   node scripts/click-test.mjs <port> <folder for the screenshots> [command that opens a link…]
// The app must run with `--remote-debugging-port=<port>`, in English, opened by the link of LINK_COLD.
// Without a command, the second link goes through the system (`rundll32`, Windows only).
// It installs an extension for the current user, checks the files, then removes it.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

/** Its name, its title and the names of its skills all differ: what a mistake would confuse. */
const LINK_COLD = 'agenteca://open?package=finance-operations@agenteca';
const LINK_WARM = 'agenteca://open?package=pdf@agenteca&package=docx@agenteca';
const CARD = 'KYC';
const SKILLS = ['kyc-doc-parse', 'kyc-rules'];

const [port, out, ...opener] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let page;
for (let i = 0; i < 120 && !page; i++) {
  try {
    const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    page = targets.find((t) => t.type === 'page' && t.url.startsWith('app:'));
  } catch {
    // Not started yet.
  }
  if (!page) await sleep(500);
}
if (!page) throw new Error('the window of the app did not open');

const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve) => (socket.onopen = resolve));
let last = 0;
const waiting = new Map();
socket.onmessage = (event) => {
  const message = JSON.parse(event.data);
  waiting.get(message.id)?.(message);
  waiting.delete(message.id);
};
const send = (method, params = {}) =>
  new Promise((resolve) => {
    waiting.set(++last, resolve);
    socket.send(JSON.stringify({ id: last, method, params }));
  });
const js = async (expression) => {
  const { result } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails).slice(0, 400));
  return result.result.value;
};
const shot = async (name) => {
  const { result } = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(path.join(out, `${name}.png`), Buffer.from(result.data, 'base64'));
};
const until = async (what, expression, ms = 90_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) if (await js(expression)) return;
  await shot('failure');
  throw new Error(
    `${what}: not seen. The window says: ${(await js('document.body.innerText')).slice(0, 1500)}`,
  );
};

/** Clicks in the middle of the first visible element of the selector whose text matches. */
const click = async (selector, text) => {
  const find = `[...document.querySelectorAll(${JSON.stringify(selector)})].find((e) =>
    new RegExp(${JSON.stringify(text)}, 'i').test(e.innerText.trim()) && !e.disabled && e.getClientRects().length > 0)`;
  await until(`“${text}” to click`, `!!${find}`);
  const at = await js(`(() => { const e = ${find}; e.scrollIntoView({ block: 'center' });
    const r = e.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2;
    const hit = document.elementFromPoint(x, y); return { x, y, hit: !!hit && (e.contains(hit) || hit.contains(e)) }; })()`);
  if (!at.hit) throw new Error(`“${text}” is covered by something else`);
  for (const type of ['mousePressed', 'mouseReleased'])
    await send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1 });
  await sleep(400);
};
const step = (text) => console.log(`✓ ${text}`);
const skillFolders = () =>
  ['.claude', '.agents', '.codex', '.cursor']
    .map((folder) => path.join(homedir(), folder, 'skills'))
    .filter((folder) => existsSync(folder))
    .flatMap((folder) => readdirSync(folder).map((name) => path.join(folder, name)))
    .filter((file) => SKILLS.includes(path.basename(file)));

// Empty as long as the page is not loaded.
const detail = `(document.getElementById('detail')?.innerText ?? '')`;
let code = 0;
try {
  await until('the page of the link that opened the app', `/${CARD}/.test(${detail})`);
  await shot('1-link-cold');
  step(`the app opened by a link shows its extension (${LINK_COLD})`);

  const [command, ...args] = opener.length > 0 ? opener : ['rundll32', 'url.dll,FileProtocolHandler'];
  execFile(command, [...args, LINK_WARM], () => undefined);
  await until(
    'the selection of the second link',
    `/pdf/i.test(document.body.innerText) && /docx/i.test(${detail})`,
  );
  await shot('2-link-warm');
  step('a second link reaches the app already open, with its two extensions');
  await click('button', '^×$');

  await click('.tabs button, [role=tab], button', '^Packs$');
  await until(
    'the packs',
    `document.querySelectorAll('.list .item').length >= 5 && /Legal/.test(document.body.innerText)`,
  );
  await shot('3-packs');
  step('a click on “Packs” shows the packs');

  await click('.tabs button, [role=tab], button', '^Explore$');
  await click('input[type=search]', '');
  await send('Input.insertText', { text: 'kyc' });
  await until(
    'the result of the search',
    `(() => { const l = [...document.querySelectorAll('.list .item')];
    return l.length > 0 && l.length < 20 && /${CARD}/.test(l[0].innerText); })()`,
  );
  await click('.list .item', CARD);
  await until('the page of the extension', `/${CARD}/.test(${detail})`);
  await click('#detail button', '^Install$');
  await until('the plan', `!!document.querySelector('#detail .plan')`);
  await shot('4-plan');
  // This extension has no program and no online service: the plan must not lend it those of another one.
  const said = await js(`document.querySelector('#detail .plan').innerText`);
  if (/online service|Programs? /i.test(said))
    throw new Error(`the plan announces something that is not of this extension: ${said.slice(0, 600)}`);
  await click('#detail button', '^Install now$');
  await until('the end of the installation', `!!document.querySelector('.notice.ok')`, 180_000);
  await shot('5-installed');
  const written = skillFolders();
  if (written.length < SKILLS.length)
    throw new Error(`skills missing on the disk: ${written.join(', ') || 'none'}`);
  step(`installed by clicks: ${written.join(', ')}`);

  await click('.tabs button, [role=tab], button', '^My extensions');
  await click('.list .item', CARD);
  await click('#detail button', '^Remove$');
  await until('the plan of the removal', `!!document.querySelector('#detail .plan')`);
  await shot('6-remove');
  await click('#detail button', '^Remove now$');
  await until(
    'the end of the removal',
    `/removed/i.test(document.querySelector('.notice.ok')?.innerText ?? '')`,
    180_000,
  );
  const left = skillFolders();
  if (left.length > 0) throw new Error(`skills still on the disk: ${left.join(', ')}`);
  await shot('7-removed');
  step('removed by clicks: nothing of it is left on the disk');
} catch (error) {
  console.log(`✗ ${error.message}`);
  code = 1;
}
await Promise.race([send('Browser.close'), sleep(3000)]);
process.exit(code);
