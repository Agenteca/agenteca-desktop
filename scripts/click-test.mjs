// Uses the app through its window, with real mouse clicks, as a person would:
//   node scripts/click-test.mjs <port> <folder for the screenshots> [command that opens a link…]
// The app must run with `--remote-debugging-port=<port>`, in English, opened by the link of LINK_COLD.
// Without a command, the second link goes through the system (`rundll32`, Windows only).
// It installs part of a pack, then an extension, for the current user, checks the files and removes them.
// AGENTECA_PRIVATE='<words to search>|<title>|<skill>' also installs and removes an extension of a private
// catalog, for which `ahub` is already signed in.
// AGENTECA_SPACE='<JSON>' tries a private space instead of all that, with a server that stands in for GitHub:
//   link      the extension of the space, by which the app was opened, nobody being signed in
//   title, skill   its title in the window, and its folder once installed
//   agree     address to call in place of the agreement of the user on GitHub
//   login, space   what the settings then show
//   refused   an extension of the public catalog that the space does not accept
// AGENTECA_COMPANY='<JSON>' tries the site that a company has for itself, instead of all that:
//   server    its address; the app was opened by a link to one of its extensions, with `&server=<address>`
//   title, skill   its title in the window, and its folder once installed
//   agree     command that enters, on that site, the code given as its last argument
//   expire    command that ends the sign-in, as the site does after some days
//   login, space   what the settings then show
// AGENTECA_WORK='<JSON>' tries a private space with a Google or Microsoft account, on a server that offers it
// next to GitHub. The same fields, where `server` is the site on which the code is entered.
// AGENTECA_COUNTS='<JSON>' tries what ahub counts (the counts must be on, with a catalog made for the test):
//   link, title, skill   an extension that installs, and what it shows
//   the app was opened by the link of `drawio`, whose repository does not answer
//   close     command that answers “OK” to the message of the system, which this script cannot reach
// AGENTECA_TRAP='<JSON>' tries an extension whose repository became hostile after the catalog read it:
//   title, skill   its title in the window, and the folder that must never be written
//   the app was opened by its link, and git is told to read another repository in its place
// AGENTECA_CHECK=1 tries the check of what is installed: `docx` with a trap written in it since, `xlsx` that lost
// its licence, and `pdf` withdrawn by the catalog made for the test
// AGENTECA_CHAT=<file> tries the Claude app: the system opens `.skill` files and links with a program that writes
// what it is given in that file
// AGENTECA_OTHER=1 tries an assistant that has no name here, on a computer where none is recognized
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

/** Its name, its title and the names of its skills all differ: what a mistake would confuse. */
const LINK_COLD = 'agenteca://open?package=finance-operations@agenteca';
const LINK_WARM = 'agenteca://open?package=pdf@agenteca&package=docx@agenteca';
/** What someone ticked in a pack on the site: neither is what the pack ticks by itself. */
const LINK_PACK = 'agenteca://open?package=drawio@agenteca&package=trello@agenteca&pack=projects';
/** Two extensions of a family, each with a skill `cold-start-interview`. */
const LINK_NAMES =
  'agenteca://open?package=commercial-legal@agenteca&package=privacy-legal@agenteca&pack=legal';
/** Its automations are never installed, and its workflows only are for Claude Code. */
const LINK_PARTS = 'agenteca://open?package=claude-security@agenteca';
/** Two services of this extension have no address: said when it is installed, and only then. */
const LINK_REMARK = 'agenteca://open?package=legal@agenteca';
/** ahub 0.16.1 repeats it with each other extension. AGENTECA_LOCAL_AHUB: the app was given a newer one. */
const SAYS_ONCE =
  !!process.env.AGENTECA_LOCAL_AHUB ||
  JSON.parse(readFileSync('package-lock.json', 'utf8')).packages['node_modules/@agenteca/cli'].version !==
    '0.16.1';
/** The address of its service is the one of the server of each company. */
const LINK_VALUE = 'agenteca://open?package=jfrog@agenteca';
/** Since ahub 0.19.1. */
const NAMES_VALUES =
  !!process.env.AGENTECA_LOCAL_AHUB ||
  !/^0\.(?:1[0-8]\.|19\.0$)/.test(
    JSON.parse(readFileSync('package-lock.json', 'utf8')).packages['node_modules/@agenteca/cli'].version,
  );
const SAME_NAME = ['cold-start-interview', 'privacy-legal-cold-start-interview'];
const CARD = 'Check client identity';
const NAME = 'finance-operations@agenteca';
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
/** A click by a slower hand: the window gets news, and draws itself again, between the press and the release. */
const heldClick = async (selector, text, effect) => {
  const find = `[...document.querySelectorAll(${JSON.stringify(selector)})].find((e) =>
    new RegExp(${JSON.stringify(text)}, 'i').test(e.innerText.trim()) && !e.disabled && e.getClientRects().length > 0)`;
  await until(`“${text}” to hold`, `!!${find}`);
  const at = await js(`(() => { const e = ${find}; e.scrollIntoView({ block: 'center' });
    if (window.news === undefined) window.agenteca.onMessage(() => window.news++);
    window.news = 0; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  const mouse = (type) =>
    send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1 });
  await mouse('mousePressed');
  await js(`window.agenteca.post({ type: 'ready' })`);
  await sleep(400);
  const news = await js('window.news');
  await mouse('mouseReleased');
  if (news === 0) throw new Error(`nothing came while “${text}” was held`);
  await until(`what the click on “${text}” does`, effect, 5000);
};
const step = (text) => console.log(`✓ ${text}`);
const skillFolders = (names = SKILLS) =>
  ['.claude', '.agents', '.codex', '.cursor']
    .map((folder) => path.join(homedir(), folder, 'skills'))
    .filter((folder) => existsSync(folder))
    .flatMap((folder) => readdirSync(folder).map((name) => path.join(folder, name)))
    .filter((file) => names.includes(path.basename(file)));

// Empty as long as the page is not loaded.
const detail = `(document.getElementById('detail')?.innerText ?? '')`;
const [command, ...args] = opener.length > 0 ? opener : ['rundll32', 'url.dll,FileProtocolHandler'];
const openLink = (link) => execFile(command, [...args, link], () => undefined);
/** The lines ticked in the selection. */
const ticked = () =>
  js(`[...document.querySelectorAll('#detail .ticks input:checked')].map((e) =>
    document.querySelector('label[for="' + e.id + '"] b').innerText).join(', ')`);
const remove = async (title) => {
  await click('.tabs button, [role=tab], button', '^My extensions');
  await click('.list .item', title);
  await click('#detail button', '^Remove$');
  await until('the plan of the removal', `!!document.querySelector('#detail .plan')`);
  await click('#detail button', '^Remove now$');
  await until(
    'the end of the removal',
    `/removed/i.test(document.querySelector('.notice.ok')?.innerText ?? '')`,
    180_000,
  );
};
const installNow = async () => {
  await until('the plan, or its question', `!!document.querySelector('#detail .plan')`);
  if (/Install for which tools/i.test(await js(detail))) {
    await click('#detail .plan label', '^Claude Code$');
    await click('#detail button', '^Continue$');
  }
  await click('#detail button', '^Install now$');
  await until('the end of the installation', `!!document.querySelector('.notice.ok')`, 180_000);
};
const buttons = () =>
  js(`[...document.querySelectorAll('#detail button')].map((e) => e.innerText.trim()).join('|')`);

/**
 * The Claude app: a program that stands in for it writes what it is given in AGENTECA_CHAT. The app was
 * opened by the link of an extension with five skills; the second has one, and is for Gemini too.
 */
async function chatApps(log) {
  const given = () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : []);
  const received = async (what, count) => {
    for (const end = Date.now() + 30_000; Date.now() < end; await sleep(250))
      if (given().length >= count) return given()[count - 1];
    await shot('failure');
    throw new Error(`${what}: nothing was opened. The window says: ${(await js(detail)).slice(0, 800)}`);
  };
  const isSkill = (file, name) => {
    if (path.basename(file) !== `${name}.skill`) throw new Error(`${file} in place of ${name}.skill`);
    if (!readFileSync(file).subarray(0, 2).equals(Buffer.from('PK')))
      throw new Error(`${file}: not an archive`);
  };
  await click('#detail button', '^Add to Claude$');
  await until('its five skills', `document.querySelectorAll('#detail .notice .actions button').length === 5`);
  await shot('claude-several');
  const names = (
    await js(
      `[...document.querySelectorAll('#detail .notice .actions button')].map((e) => e.innerText).join('|')`,
    )
  ).split('|');
  for (const [i, name] of names.slice(0, 2).entries()) {
    await click('#detail .notice .actions button', `^${name}$`);
    isSkill(await received(name, i + 1), name);
    await until(`${name} ticked`, `${detail}.includes('${name} ✓')`);
  }
  step(`two skills of five given to Claude, one by one: ${names.slice(0, 2).join(', ')}`);
  await shot('claude-given');
  openLink('agenteca://open?package=ai-prompt-engineering-safety-review@agenteca');
  await until('the second extension', `${detail}.includes('ai-prompt-engineering-safety-review')`);
  await click('#detail button', '^Add to Claude$');
  isSkill(await received('the only skill', 3), 'ai-prompt-engineering-safety-review');
  await until(
    'what to do in Claude',
    `/Claude opens with/.test(document.querySelector('.notice.ok')?.innerText ?? '')`,
  );
  await shot('claude-one');
  step('the only skill of another, in one click');
  await click('#detail button', '^Add to Gemini');
  const address = await received('the page for Gemini', 4);
  if (!/^https:\/\/agenteca\.org\/packages\/.*#install-gemini-app$/.test(address)) throw new Error(address);
  step(`for Gemini, the page of the site: ${address}`);
  if (skillFolders([...names, 'ai-prompt-engineering-safety-review']).length > 0)
    throw new Error('something was installed for the assistants');
  step('nothing was written for the assistants of the computer');
}

/** Someone of a company: signs in, installs from the private space, and meets what it does not accept. */
async function privateSpace({ title, skill, agree, login, space, refused }) {
  const file = path.join(homedir(), '.claude', 'skills', skill, 'SKILL.md');
  await until('the question of the link', `/comes from a private space/.test(${detail})`);
  await shot('s1-sign-in-asked');
  await click('#detail button', '^Sign in$');
  await until('the code', `!!document.querySelector('#detail .code')`);
  await shot('s2-code');
  await click('#detail button', '^Copy the code and open GitHub');
  await fetch(agree);
  await until('the extension, once signed in', `/Install/.test(${detail}) && /${title}/i.test(${detail})`);
  await shot('s3-extension');
  if (!new RegExp(`Private space: ${space}`).test(await js(detail)))
    throw new Error('the page does not say which space the extension comes from');
  step('signed in from the app, which then shows the extension of the link');
  await click('#detail button', '^Install$');
  await installNow();
  if (!existsSync(file)) throw new Error(`the skill of the space is not on the disk: ${file}`);
  await shot('s4-installed');
  step('installed from the private space, by clicks');

  await click('.tabs button, [role=tab], button', '^Explore$');
  await until('the rule of the space', `/only lets you install/.test(document.body.innerText)`);
  await shot('s5-explore');
  openLink(`agenteca://open?package=${refused}`);
  await until('why it cannot be installed', `/you cannot install it/.test(${detail})`);
  await shot('s6-refused');
  if (/(^|\|)Install(\||$)/.test(await buttons())) throw new Error('“Install” is offered for a refused one');
  step(`${refused} is explained, and not offered`);

  await click('#top button', '^Settings$');
  await until('the account', `new RegExp('Signed in as ${login}[^]*${space}').test(${detail})`);
  await shot('s7-settings');
  await click('#detail button', '^Look again$');
  await until('the account, read again', `new RegExp('Signed in as ${login}[^]*${space}').test(${detail})`);
  await remove(title);
  if (existsSync(file)) throw new Error(`the skill of the space is still on the disk: ${file}`);
  step('removed by clicks');
  await click('#top button', '^Settings$');
  await click('#detail button', '^Sign out$');
  await until('the end of the sign-out', `/needs no account/.test(${detail})`);
  await click('.tabs button, [role=tab], button', '^Explore$');
  await until('the whole catalog', `!/only lets you install/.test(document.body.innerText)`);
  await shot('s8-signed-out');
  step('signed out: the rule of the space no longer applies');
}

/** Fails, is told what ahub counts, then installs, removes and fails again without a word. */
async function trap({ title, skill }) {
  const folder = path.join(homedir(), '.claude', 'skills', skill);
  await until('the page of the extension', `/${title}/i.test(${detail})`);
  await shot('t1-page');
  await click('#detail button', '^Install$');
  await until('the plan, or its question', `!!document.querySelector('#detail .plan')`);
  if (/Install for which tools/i.test(await js(detail))) {
    await click('#detail .plan label', '^Claude Code$');
    await click('#detail button', '^Continue$');
  }
  await until(
    'the refusal',
    `/serious problem/i.test(document.querySelector('#detail .plan')?.innerText ?? '')`,
  );
  await shot('t2-refused');
  const button = `[...document.querySelectorAll('#detail button')].find((e) => /^Install now$/.test(e.innerText.trim()))`;
  if ((await js(`${button}?.disabled`)) !== true) throw new Error('the button to install can be clicked');
  // Clicks all the same, where the button is.
  const at = await js(
    `(() => { const r = ${button}.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`,
  );
  for (const type of ['mousePressed', 'mouseReleased'])
    await send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
  await sleep(3000);
  if (existsSync(folder)) throw new Error(`on the disk: ${folder}`);
  console.log(await js(`document.querySelector('#detail .plan').innerText`));
  await click('#detail button', '^Cancel$');
  step('an extension that became hostile is refused: its button does nothing, and nothing is written');
}

/** Looks again at what is installed, and puts right what the page says, by its own buttons. */
async function checkInstalled() {
  const at = (...names) => path.join(homedir(), '.claude', 'skills', ...names);
  const boxes = `[...document.querySelectorAll('#detail .box')].map((e) => e.innerText)`;
  const check = async (answer) => {
    await click('.tabs button, [role=tab], button', '^My extensions');
    await click('button', '^Check my extensions$');
    await until('the answer of the check', `/${answer}/.test(${detail})`);
  };
  const press = async (title, button) => {
    const i = await js(`${boxes}.findIndex((text) => /${title}/i.test(text))`);
    if (i < 0) throw new Error(`nothing is said of ${title}: ${await js(boxes)}`);
    await js(`document.querySelectorAll('#detail .box')[${i}].id = 'chosen'`);
    await click('#chosen button', `^${button}$`);
    await until('the plan', `!!document.querySelector('#detail .plan')`);
  };
  const done = (what) =>
    until(
      what,
      `!!document.querySelector('.notice.ok') && !document.querySelector('#detail .plan')`,
      180_000,
    );

  const alert = `document.querySelector('.notice.danger[role=status]')`;
  await until(
    'the danger said without being asked',
    `/2 extensions have a serious/.test(${alert}?.innerText)`,
  );
  await shot('v0-alert');
  step('the danger is said by itself');
  await click('.notice.danger button', '^Check my extensions$');
  await until('the answer of the check', `/2 extensions have a serious problem/.test(${detail})`);
  await shot('v1-check');
  console.log((await js(boxes)).join('\n--\n'));
  if (!(await js(`${boxes}.some((text) => /withdrew it/.test(text) && /pdf/i.test(text))`)))
    throw new Error('the withdrawn extension is not named');
  step('the trap, the withdrawn extension and the missing file are said');

  // First, while the two others are still there: what was edited in one is not in the way of another.
  await press('Files are missing', 'Put the files back');
  await shot('v2-repair');
  await click('#detail button', '^Update now$');
  await done('the return of the file');
  if (!existsSync(at('xlsx', 'LICENSE.txt'))) throw new Error('the file did not come back');
  step('the missing file is back by clicks');

  await check('2 extensions have a serious problem');
  await press('withdrew it', 'Remove');
  await click('#detail button', '^Remove now$');
  await done('the removal of the withdrawn extension');
  if (existsSync(at('pdf'))) throw new Error('pdf is still on the disk');
  step('the withdrawn extension is removed by clicks');

  await check('1 extension has a serious problem');
  await press('curl', 'Remove');
  await until('the file changed since', `/edited by hand/.test(${detail})`);
  await shot('v3-edited');
  await click('#detail button', '^Overwrite these files$');
  await until('the new plan', `!/edited by hand/.test(${detail}) && /Remove now/.test(${detail})`);
  await shot('v4-agreed');
  await click('#detail button', '^Remove now$');
  await done('the removal of the one with a trap');
  if (existsSync(at('docx'))) throw new Error('docx is still on the disk');
  step('the one with a trap is removed by clicks, although one of its files was edited');

  await check('1 extension checked: no known problem');
  await until('nothing more to say', `${boxes}.length === 0`);
  if (await js(`!!${alert}`)) throw new Error('the danger is still said');
  await shot('v5-sound');
  step('nothing more is said');
}

/** Someone who uses Windsurf, Kiro, Zed…: chosen once, its skills go to the folder that these share. */
async function otherAssistant() {
  const shared = path.join(homedir(), '.agents', 'skills');
  await until('the page of the extension', `/${CARD}/i.test(${detail})`);
  await click('#detail button', '^Install$');
  await until('the question', `/Install for which tools/i.test(${detail})`);
  await click('#detail .plan label', '^Windsurf, Kiro, Zed');
  await shot('o1-chosen');
  await click('#detail button', '^Continue$');
  await until('the plan', `/Install now/.test(${detail})`);
  await shot('o2-plan');
  console.log(await js(`document.querySelector('#detail .plan').innerText`));
  await click('#detail button', '^Install now$');
  await until('the end of the installation', `!!document.querySelector('.notice.ok')`, 180_000);
  for (const name of SKILLS)
    if (!existsSync(path.join(shared, name, 'SKILL.md'))) throw new Error(`not in ${shared}: ${name}`);
  if (existsSync(path.join(homedir(), '.claude')))
    throw new Error('written for an assistant that nobody chose');
  await shot('o3-installed');
  step('installed by clicks for an assistant without a name here');
  openLink('agenteca://open?package=docx@agenteca');
  await until('another extension', `/Word/i.test(${detail}) && !/${CARD}/i.test(${detail})`);
  await click('#detail button', '^Install$');
  await until('the plan, without the question', `/Install now/.test(${detail})`);
  await shot('o4-second');
  await click('#detail button', '^Install now$');
  await until(
    'the second installation',
    `/installed/i.test(document.querySelector('.notice.ok')?.innerText ?? '')`,
    180_000,
  );
  if (!existsSync(path.join(shared, 'docx', 'SKILL.md'))) throw new Error('docx is not in the shared folder');
  step('the choice is kept for the next one');
  await remove(CARD);
  if (skillFolders().length > 0) throw new Error(`still on the disk: ${skillFolders().join(', ')}`);
  await shot('o5-removed');
  step('removed by clicks');
}

async function counts({ link, title, skill, close }) {
  const file = path.join(homedir(), '.claude', 'skills', skill, 'SKILL.md');
  const failed = `!!document.querySelector('#detail .notice.danger, #detail .error, [role=alert]')`;
  const installFromList = async () => {
    await type('input[type=search]', 'drawio');
    await until('the search', `/drawio/.test(document.querySelector('.list .item')?.innerText ?? '')`);
    await click('.list .item button', '^Install$');
  };
  await until('why its page cannot be read', failed);
  await installFromList();
  await sleep(4000);
  await until('the failure', failed);
  await shot('n1-failed');
  execFileSync(close[0], close.slice(1), { stdio: 'inherit' });
  step('the first failure is shown, and ahub says once what it counts');
  openLink(link);
  await until('the other extension', `/${title}/i.test(${detail})`);
  await click('#detail button', '^Install$');
  await installNow();
  if (!existsSync(file)) throw new Error(`not on the disk: ${file}`);
  await shot('n2-installed');
  step('installed by clicks, without the message');
  await remove(title);
  if (existsSync(file)) throw new Error(`still on the disk: ${file}`);
  step('removed by clicks');
  await click('.tabs button, [role=tab], button', '^Explore$');
  await installFromList();
  await until('the failure', `${failed} && /drawio|diagram/i.test(${detail})`);
  await shot('n3-failed-again');
  step('failed again, without the message');
}

/** Replaces what is in a field, as with the keyboard. */
const type = async (selector, text) => {
  await js(
    `(() => { const e = document.querySelector(${JSON.stringify(selector)}); e.focus(); e.select(); })()`,
  );
  await send('Input.insertText', { text });
};

/** Waits for the code to enter on a site, then enters it there with the command of the test. */
const enterCode = async (host, agree, name) => {
  await until(
    'the code',
    `!!document.querySelector('#detail .code') && ${detail}.includes('Enter this code on ${host}')`,
  );
  await shot(name);
  const shown = await js(`document.querySelector('#detail .code').innerText.trim()`);
  await until('the button to the site', `${detail}.includes('Copy the code and open ${host}')`);
  execFileSync(agree[0], [...agree.slice(1), shown]);
};

/** Someone whose account is the one of their company: takes it instead of GitHub, and finds it again later. */
async function workAccount({ server, title, skill, agree, expire, login, space }) {
  const host = new URL(server).host;
  const file = path.join(homedir(), '.claude', 'skills', skill, 'SKILL.md');
  const signedIn = `new RegExp('Signed in as ${login}[^]*${space}').test(${detail})`;
  await until('the question of the link', `/comes from a private space/.test(${detail})`);
  await click('#detail button', '^Sign in$');
  await until('the code of GitHub', `${detail}.includes('Enter this code on GitHub')`);
  await until('the other way', `/Google or Microsoft account/.test(${detail})`);
  await shot('w1-github');
  await click('#detail button', '^Sign in with my work account$');
  await enterCode(host, agree, 'w2-work');
  if (/Google or Microsoft account/.test(await js(detail))) throw new Error('the same way is offered twice');
  await until('the extension, once signed in', `/Install/.test(${detail}) && /${title}/i.test(${detail})`);
  await shot('w3-extension');
  step('signed in with a work account in place of GitHub, the extension of the link is shown');
  await click('#detail button', '^Install$');
  await installNow();
  if (!existsSync(file)) throw new Error(`the skill of the space is not on the disk: ${file}`);
  await remove(title);
  if (existsSync(file)) throw new Error(`the skill of the space is still on the disk: ${file}`);
  step('installed, then removed, by clicks');

  await click('#top button', '^Settings$');
  await until('the account', signedIn);
  await shot('w4-settings');
  execFileSync(expire[0], expire.slice(1));
  await click('#detail button', '^Look again$');
  await until('the end of the sign-in', `/Your sign-in has ended/.test(${detail})`);
  await shot('w5-ended');
  await click('#detail button', '^Sign in again$');
  await enterCode(host, agree, 'w6-again');
  await until('the account, back', `${signedIn} && !/Your sign-in has ended/.test(${detail})`);
  step('told that the sign-in has ended, signed in again with the same work account');
  await click('#detail button', '^Sign out$');
  await until('the end of the sign-out', `/needs no account/.test(${detail})`);
  await click('#detail .actions button', '^Sign in$');
  await until('GitHub first, once signed out', `${detail}.includes('Enter this code on GitHub')`);
  await click('#detail button', '^Cancel$');
  await until('no code any more', `!document.querySelector('#detail .code')`);
  await shot('w7-signed-out');
  step('signed out; the next sign-in begins with GitHub, and can be cancelled');
}

/** Someone whose company has its own site: signs in there from a link, again later, then by its address. */
async function companySite({ server, title, skill, agree, expire, login, space }) {
  const host = new URL(server).host;
  const file = path.join(homedir(), '.claude', 'skills', skill, 'SKILL.md');
  const address = `document.querySelector('#company-address')?.value`;
  const signedIn = `new RegExp('Signed in as ${login} on ${host}[^]*${space}').test(${detail})`;

  await until('the question of the link', `/The extension you asked for is on this site/.test(${detail})`);
  await shot('c1-asked');
  if ((await js(address)) !== server) throw new Error('the address of the link is not shown');
  if (existsSync(path.join(homedir(), '.config', 'ahub', 'login.json')))
    throw new Error('a sign-in began before any click');
  step('a link of the site shows its address, and waits');
  await click('#detail .field button', '^Sign in$');
  await enterCode(host, agree, 'c2-code');
  await until('the extension, once signed in', `/Install/.test(${detail}) && /${title}/i.test(${detail})`);
  await shot('c3-extension');
  step('signed in without a terminal, the extension of the link is shown');
  await click('#detail button', '^Install$');
  await installNow();
  if (!existsSync(file)) throw new Error(`the skill is not on the disk: ${file}`);
  await remove(title);
  if (existsSync(file)) throw new Error(`the skill is still on the disk: ${file}`);
  step('installed, then removed, by clicks');

  await click('#top button', '^Settings$');
  await until('the account', signedIn);
  await shot('c4-settings');
  execFileSync(expire[0], expire.slice(1));
  await click('#detail button', '^Look again$');
  await until('the end of the sign-in', `/Your sign-in has ended/.test(${detail})`);
  await shot('c5-ended');
  await click('#detail button', '^Sign in again$');
  await enterCode(host, agree, 'c6-again');
  await until('the account, back', `${signedIn} && !/Your sign-in has ended/.test(${detail})`);
  await shot('c7-back');
  step('told that the sign-in has ended, signed in again on the same site');

  await click('#detail button', '^Sign out$');
  await until('the end of the sign-out', `/needs no account/.test(${detail})`);
  await type('#company-address', 'nothing.invalid');
  await click('#detail .field button', '^Sign in$');
  await until(
    'why it fails',
    `/nothing\\.invalid cannot be found/.test(document.querySelector('.notice.danger')?.innerText ?? '')`,
  );
  await shot('c8-wrong');
  if ((await js(address)) !== 'nothing.invalid') throw new Error('the address typed is lost');
  await type('#company-address', host);
  await click('#detail .field button', '^Sign in$');
  await enterCode(host, agree, 'c9-typed');
  await until('the account, from the address typed', signedIn);
  await shot('c10-typed-account');
  step('signed in by typing the address, after a mistake');
}

let code = 0;
try {
  if (process.env.AGENTECA_CHECK) await checkInstalled();
  else if (process.env.AGENTECA_OTHER) await otherAssistant();
  else if (process.env.AGENTECA_CHAT) await chatApps(process.env.AGENTECA_CHAT);
  else if (process.env.AGENTECA_TRAP) await trap(JSON.parse(process.env.AGENTECA_TRAP));
  else if (process.env.AGENTECA_COUNTS) await counts(JSON.parse(process.env.AGENTECA_COUNTS));
  else if (process.env.AGENTECA_WORK) await workAccount(JSON.parse(process.env.AGENTECA_WORK));
  else if (process.env.AGENTECA_COMPANY) await companySite(JSON.parse(process.env.AGENTECA_COMPANY));
  else if (process.env.AGENTECA_SPACE) await privateSpace(JSON.parse(process.env.AGENTECA_SPACE));
  else await everything();
} catch (error) {
  console.log(`✗ ${error.message}`);
  code = 1;
}
await Promise.race([send('Browser.close'), sleep(3000)]);
process.exit(code);

/** AGENTECA_AHUB: `dist/bin.js` of ahub, to change the same extensions outside the app, as in a terminal. */
async function elsewhere() {
  const ahub = (...args) =>
    new Promise((resolve, reject) => {
      execFile('node', [process.env.AGENTECA_AHUB, ...args, '--global', '--yes'], (error, out, err) =>
        error ? reject(new Error(`ahub ${args.join(' ')}: ${out}${err}`)) : resolve(),
      );
    });
  const offers = (name) =>
    `[...document.querySelectorAll('#detail button')].some((e) => e.innerText.trim() === '${name}' && !e.disabled)`;
  await ahub('remove', NAME);
  await until(
    'the page after a removal in a terminal',
    `${offers('Install')} && !${offers('Remove')}`,
    20_000,
  );
  if (await js(`/is installed/i.test(document.querySelector('.notice.ok')?.innerText ?? '')`))
    throw new Error('the page still says that the extension is installed');
  await shot('6-removed-elsewhere');
  await click('.tabs button, [role=tab], button', '^My extensions');
  const listed = `[...document.querySelectorAll('.list .item')].some((e) => /${CARD}/.test(e.innerText))`;
  await until('the list without it', `!(${listed})`, 20_000);
  await ahub('add', NAME, '--tool', 'claude');
  await until('the list with it again', listed, 20_000);
  await until('the page after an installation in a terminal', offers('Remove'), 20_000);
  await shot('6-installed-elsewhere');
  step('removed, then installed again in a terminal: the open page and the list follow');
}

async function everything() {
  await until('the page of the link that opened the app', `/${CARD}/.test(${detail})`);
  await shot('1-link-cold');
  step(`the app opened by a link shows its extension (${LINK_COLD})`);

  const chosenTab = (name) =>
    `[...document.querySelectorAll('[role=tab][aria-selected=true]')].some((e) => e.innerText.trim().startsWith('${name}'))`;
  for (const name of ['Technical information', 'Overview', 'My extensions', 'Explore'])
    await heldClick('[role=tab]', `^${name}`, chosenTab(name));
  step('a click holds when the window is drawn again under it');
  await until(
    'everyday tasks first in Explore, then the documents',
    `(() => { const l = [...document.querySelectorAll('.list .item b')].map((e) => e.innerText);
    return /email/.test(l[0]) && /meals/.test(l[1]) && l.slice(0, 12).some((t) => /Word/.test(t)); })()`,
  );
  await shot('1b-explore');
  step('Explore starts with what everybody has to do');

  openLink(LINK_WARM);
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

  await click('.list .item', 'Projects and product');
  await until('the software of the pack', `/Which software do you use/i.test(${detail})`);
  if (!/Which software do you use[^]*Trello/i.test(await js(detail)) || /Trello/.test(await ticked()))
    throw new Error('the pack does not offer Trello, or ticks it by itself');
  await shot('3b-pack');
  for (const title of (await ticked()).split(', ')) await click('#detail .ticks label', title);
  openLink(LINK_PACK);
  await until(
    'what the link ticks',
    `document.querySelectorAll('#detail .ticks input:checked').length === 2`,
  );
  const chosen = await ticked();
  if (!/diagram/i.test(chosen) || !/Trello/.test(chosen))
    throw new Error(`the link of a pack ticks ${chosen}`);
  await shot('3c-pack-link');
  step(`the link of a pack opens it with what was ticked on the site (${chosen})`);
  await click('#detail .ticks label', 'Prepare the roadmap');
  await click('#detail button', '^Continue');
  await until('the plan of the pack', `!!document.querySelector('#detail .plan')`);
  await shot('3d-pack-plan');
  // Product management brings sixteen online services by itself: only the one that was ticked is connected.
  const connects = await js(`document.querySelector('#detail .plan').innerText`);
  if (!/1 online service/i.test(connects) || /asana|slack/i.test(connects))
    throw new Error(`the plan of the pack connects something else: ${connects.slice(0, 600)}`);
  await click('#detail button', '^Install now$');
  await until('the end of the installation', `!!document.querySelector('.notice.ok')`, 180_000);
  await shot('3e-pack-installed');
  step('part of a pack installed by clicks, with the only software that was ticked');
  for (const title of ['Trello', 'product', 'diagram|draw']) await remove(title);
  step('and removed by clicks');

  await click('.tabs button, [role=tab], button', '^Packs$');
  openLink(LINK_NAMES);
  await until(
    'the two extensions of the family',
    `document.querySelectorAll('#detail .ticks input:checked').length === 2`,
  );
  await click('#detail button', '^Continue');
  await until('the plan, or its question', `!!document.querySelector('#detail .plan')`);
  if (/Install for which tools/i.test(await js(detail))) {
    await click('#detail .plan label', '^Claude Code$');
    await click('#detail button', '^Continue$');
  }
  await until('the plan that says the new names', `/names were already taken/.test(${detail})`);
  await shot('3f-same-name-plan');
  await click('#detail button', '^Install now$');
  await until('the end of the installation', `!!document.querySelector('.notice.ok')`, 180_000);
  await shot('3g-same-name-installed');
  const there = () => skillFolders(SAME_NAME);
  if (there().length !== 2) throw new Error(`skills of the same name on the disk: ${there().join(', ')}`);
  step(`two extensions with a skill of the same name installed together: ${there().join(', ')}`);
  for (const title of ['Review vendor contracts', 'Handle personal data']) await remove(title);
  if (there().length > 0) throw new Error(`still on the disk: ${there().join(', ')}`);
  step('and removed by clicks');

  openLink(LINK_PARTS);
  await until('the extension with automations', `/security holes/i.test(${detail})`);
  await click('#detail button', '^Install$');
  await until('the plan, or its question', `!!document.querySelector('#detail .plan')`);
  if (/Install for which tools/i.test(await js(detail))) {
    await click('#detail .plan label', '^Claude Code$');
    await click('#detail button', '^Continue$');
  }
  await until('what will not be installed', `/its automations [^]* are not installed for/.test(${detail})`);
  await shot('3h-parts-plan');
  await click('#detail button', '^Install now$');
  await until('the end of the installation', `!!document.querySelector('.notice.ok')`, 180_000);
  const workflows = path.join(homedir(), '.claude', 'workflows');
  const chained = existsSync(workflows) ? readdirSync(workflows) : [];
  if (chained.length === 0) throw new Error('the workflows of the extension are not on the disk');
  await shot('3i-parts-installed');
  step(`the plan says that automations are not installed; the workflows are: ${chained.join(', ')}`);
  await remove('security holes');
  if (existsSync(workflows)) throw new Error('the workflows are still on the disk');
  step('and removed by clicks');

  if (SAYS_ONCE) {
    const planOf = async (link, title) => {
      openLink(link);
      await until('the page of the extension', `/${title}/i.test(${detail})`);
      await click('#detail button', '^Install$');
      await until('the plan, or its question', `!!document.querySelector('#detail .plan')`);
      if (/Install for which tools/i.test(await js(detail))) {
        await click('#detail .plan label', '^Claude Code$');
        await click('#detail button', '^Continue$');
      }
      await until('the plan', `/Install now/.test(${detail})`);
      return js(`document.querySelector('#detail .plan').innerText`);
    };
    const legal = 'contracts';
    if (!/gives no address for it/.test(await planOf(LINK_REMARK, legal)))
      throw new Error('the plan does not say that a service has no address');
    await click('#detail button', '^Install now$');
    await until('the end of the installation', `!!document.querySelector('.notice.ok')`, 180_000);
    const next = await planOf('agenteca://open?package=pdf@agenteca', 'PDF');
    if (/gives no address for it|legal/i.test(next))
      throw new Error(`the plan repeats what was said about another extension: ${next.slice(0, 600)}`);
    await shot('3j-plan-without-the-remarks-of-another');
    await click('#detail button', '^Cancel$');
    await remove(legal);
    step('what is said of an extension is not said again when another one is installed');
    if (NAMES_VALUES) {
      const jfrog = await planOf(LINK_VALUE, 'JFrog');
      if (!/need what only you have: JFROG_URL/.test(jfrog))
        throw new Error(`the plan does not name the address that only the user has: ${jfrog.slice(0, 600)}`);
      // Its address is in a variable: it is still an online service, not a program of the computer.
      if (!/connects your assistant to 1 online service/.test(jfrog) || /It can start/.test(jfrog))
        throw new Error(`the plan takes an online service for a program: ${jfrog.slice(0, 600)}`);
      await shot('3k-plan-with-the-address-to-give');
      await click('#detail button', '^Cancel$');
      step('the address that only the user has is named before the installation');
    } else console.log('- skipped, needs ahub 0.19.1: the address that only the user has');
  } else console.log('- skipped, needs a later ahub: what is said of an extension is not said again');

  await click('.tabs button, [role=tab], button', '^Explore$');
  await click('input[type=search]', '');
  await send('Input.insertText', { text: 'kyc' });
  await until(
    'the result of the search',
    `(() => { const l = [...document.querySelectorAll('.list .item')];
    return l.length > 0 && l.length < 20 && l.some((e) => /${CARD}/.test(e.innerText)); })()`,
  );
  await click('.list .item', CARD);
  await until('the page of the extension', `/${CARD}/.test(${detail})`);
  await click('#detail button', '^Install$');
  await until('the plan, or its question', `!!document.querySelector('#detail .plan')`);
  // The folder of the assistant was empty once the pack was removed, and went with it: the app asks again.
  if (/Install for which tools/i.test(await js(detail))) {
    await click('#detail .plan label', '^Claude Code$');
    await click('#detail button', '^Continue$');
    step('with no assistant on the computer, the app asks which one to install for');
  }
  await until('the plan', `/Install now/.test(${detail})`);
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

  if (process.env.AGENTECA_AHUB) await elsewhere();

  await remove(CARD);
  const left = skillFolders();
  if (left.length > 0) throw new Error(`skills still on the disk: ${left.join(', ')}`);
  await shot('7-removed');
  step('removed by clicks: nothing of it is left on the disk');

  if (process.env.AGENTECA_PRIVATE) {
    const [words, title, skill] = process.env.AGENTECA_PRIVATE.split('|');
    const file = path.join(homedir(), '.claude', 'skills', skill, 'SKILL.md');
    await click('.tabs button, [role=tab], button', '^Explore$');
    await click('input[type=search]', '');
    await js(`document.querySelector('input[type=search]').select()`);
    await send('Input.insertText', { text: words });
    await until(
      'the private extension',
      `[...document.querySelectorAll('.list .item')].some((e) => /${title}/i.test(e.innerText))`,
    );
    await click('.list .item', title);
    await until('its page', `/${title}/i.test(${detail})`);
    await shot('8-private');
    await click('#detail button', '^Install$');
    await until('the plan, or its question', `!!document.querySelector('#detail .plan')`);
    if (/Install for which tools/i.test(await js(detail))) {
      await click('#detail .plan label', '^Claude Code$');
      await click('#detail button', '^Continue$');
    }
    await click('#detail button', '^Install now$');
    await until('the end of the installation', `!!document.querySelector('.notice.ok')`, 180_000);
    await shot('9-private-installed');
    if (!existsSync(file)) throw new Error(`the private skill is not on the disk: ${file}`);
    await remove(title);
    if (existsSync(file)) throw new Error(`the private skill is still on the disk: ${file}`);
    step('an extension of a private catalog installed, then removed, by clicks');
  }
}
