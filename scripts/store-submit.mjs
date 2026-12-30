// Sends a new version of the app to the Microsoft Store, through the submission API of Partner Center.
//   node scripts/store-submit.mjs <Agenteca-Store.appx> [--notes store/whats-new.json]          only checks
//   node scripts/store-submit.mjs <Agenteca-Store.appx> [--notes store/whats-new.json] --send   submits
//
// The new submission is the copy that Partner Center makes of the published one: the texts, the
// pictures, the price and the age ratings stay as they are. Only two things change: the package, and
// “What's new in this version” in each language.
//
// It never touches a draft that it did not create: when one is open, it stops and says so. When
// something fails before the end, it deletes the draft that it has just created.
//
// The key of the Store is read from STORE_TENANT_ID, STORE_CLIENT_ID and STORE_CLIENT_SECRET. It only
// goes to Microsoft (login.microsoftonline.com), and neither it nor the address given for the upload
// is ever printed. Needs `zip` and `unzip`; nothing else is installed.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { open } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const APP = '9N9VZLNL2TT5';
const NOTES_LIMIT = 1500; // characters, in Partner Center
const BLOCK = 4 * 1024 * 1024; // the largest block that every version of the storage service accepts

// The tests answer in place of Microsoft: only from this computer.
const fake = process.env.STORE_TEST_ADDRESS;
if (fake && !/^http:\/\/127\.0\.0\.1:\d+$/.test(fake))
  fail('STORE_TEST_ADDRESS must be an address of this computer.');
const LOGIN = fake ? `${fake}/login` : 'https://login.microsoftonline.com';
const API = fake ? `${fake}/api` : 'https://manage.devcenter.microsoft.com';
const WAIT = fake ? 20 : 30_000;

function fail(message) {
  throw new Error(message);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The answer of a server, tried again when the network or the server fails for a moment. */
async function call(what, url, options = {}, tries = 4) {
  for (let i = 1; ; i++) {
    let problem;
    try {
      const response = await fetch(url, { ...options, redirect: 'error' });
      if (response.ok) return response;
      const answer = await response.text();
      // The storage service explains a refusal with parts of the address, which gives access to the upload.
      const text = answer.includes('<Error>')
        ? (/<Code>(\w+)<\/Code>/.exec(answer)?.[1] ?? '')
        : answer.slice(0, 600);
      problem = `${response.status} ${text}`.trim();
      if (response.status !== 429 && response.status < 500) i = tries;
    } catch (error) {
      problem = error.cause?.code ?? error.message;
    }
    if (i >= tries) fail(`${what}: ${problem}`);
    await sleep(WAIT / 10);
  }
}

/** What the package says of itself. */
function readPackage(file) {
  const manifest = execFileSync('unzip', ['-p', file, 'AppxManifest.xml'], { encoding: 'utf8' });
  const identity = /<Identity\b[^>]*>/.exec(manifest)?.[0] ?? '';
  const value = (name) => new RegExp(`\\b${name}="([^"]*)"`).exec(identity)?.[1];
  const [name, version] = [value('Name'), value('Version')];
  if (!name || !version) fail(`${file} does not say its name and its version.`);
  return { name, version };
}

const newer = (a, b) => {
  const [x, y] = [a, b].map((version) => version.split('.').map(Number));
  for (let i = 0; i < 4; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
};

/** The languages of the page in the Store and those of the notes must be the same. */
function checkNotes(notes, version, languages) {
  if (`${notes.version}.0` !== version)
    fail(
      `The notes are those of ${notes.version}, and the package is ${version}: write the notes of this version.`,
    );
  const written = Object.keys(notes.notes);
  const missing = languages.filter((language) => !written.includes(language));
  const extra = written.filter((language) => !languages.includes(language));
  if (missing.length) fail(`No notes in: ${missing.join(', ')}.`);
  if (extra.length) fail(`The page in the Store does not exist in: ${extra.join(', ')}.`);
  for (const [language, text] of Object.entries(notes.notes)) {
    if (!text.trim()) fail(`The notes are empty in ${language}.`);
    if (text.length > NOTES_LIMIT)
      fail(`The notes are too long in ${language}: ${text.length} characters, ${NOTES_LIMIT} at most.`);
  }
}

/** Sends a file in blocks: one request would be refused above 64 MB by the older versions of the service. */
async function upload(file, address) {
  const url = address.replaceAll('+', '%2B'); // the signature in the address is not always encoded
  const handle = await open(file);
  try {
    const { size } = await handle.stat();
    const count = Math.ceil(size / BLOCK);
    const ids = Array.from({ length: count }, (_, i) =>
      Buffer.from(String(i).padStart(6, '0')).toString('base64'),
    );
    let next = 0;
    const worker = async () => {
      while (next < count) {
        const i = next++;
        const block = Buffer.alloc(Math.min(BLOCK, size - i * BLOCK));
        await handle.read(block, 0, block.length, i * BLOCK);
        await call(
          `Upload, part ${i + 1} of ${count}`,
          `${url}&comp=block&blockid=${encodeURIComponent(ids[i])}`,
          {
            method: 'PUT',
            body: block,
          },
        );
      }
    };
    await Promise.all(Array.from({ length: 4 }, worker));
    await call('End of the upload', `${url}&comp=blocklist`, {
      method: 'PUT',
      headers: { 'x-ms-blob-content-type': 'application/zip' },
      body: `<?xml version="1.0" encoding="utf-8"?><BlockList>${ids.map((id) => `<Latest>${id}</Latest>`).join('')}</BlockList>`,
    });
    return size;
  } finally {
    await handle.close();
  }
}

async function main() {
  const args = process.argv.slice(2);
  const send = args.includes('--send');
  const at = args.indexOf('--notes');
  const notesFile = at >= 0 ? args[at + 1] : path.join(import.meta.dirname, '../store/whats-new.json');
  const file = args.find((arg, i) => !arg.startsWith('--') && (at < 0 || i !== at + 1));
  if (!file || !notesFile)
    fail('Usage: node scripts/store-submit.mjs <package.appx> [--notes <file.json>] [--send]');

  const { STORE_TENANT_ID: tenant, STORE_CLIENT_ID: client, STORE_CLIENT_SECRET: secret } = process.env;
  if (!tenant || !client || !secret)
    fail('The key of the Store is missing: STORE_TENANT_ID, STORE_CLIENT_ID and STORE_CLIENT_SECRET.');

  const notes = JSON.parse(readFileSync(notesFile, 'utf8'));
  const { name, version } = readPackage(file);
  console.log(`Package: ${name} ${version}`);

  const login = await call('Sign-in', `${LOGIN}/${encodeURIComponent(tenant)}/oauth2/token`, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: client,
      client_secret: secret,
      resource: 'https://manage.devcenter.microsoft.com',
    }),
  });
  const { access_token: token } = await login.json();

  const app = async (what, method = 'GET', where = '', body = undefined, tries = undefined) => {
    const response = await call(
      what,
      `${API}/v1.0/my/applications/${APP}${where}`,
      {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
        body: body && JSON.stringify(body),
      },
      tries,
    );
    const text = await response.text();
    return text ? JSON.parse(text) : {};
  };

  const product = await app('Reading the app');
  if (product.packageIdentityName !== name) fail(`This package is not ${product.primaryName}: ${name}.`);
  const pending = product.pendingApplicationSubmission?.id;
  if (pending) {
    const { status } = await app('Reading the open submission', 'GET', `/submissions/${pending}/status`);
    fail(
      `A submission is already open in Partner Center (${pending}, ${status}). Finish it or delete it there first: this script does not touch it.`,
    );
  }
  const last = product.lastPublishedApplicationSubmission?.id;
  if (!last) fail('Nothing is published yet: the first submission is made in Partner Center.');
  const published = await app('Reading the published submission', 'GET', `/submissions/${last}`);
  const versions = published.applicationPackages.map((one) => one.version);
  console.log(`In the Store: ${versions.join(', ')}`);
  for (const one of versions)
    if (!newer(version, one)) fail(`${version} is not newer than ${one}, already in the Store.`);
  checkNotes(notes, version, Object.keys(published.listings));
  console.log(`Notes: ${Object.keys(notes.notes).join(', ')}`);

  if (!send) {
    console.log('Everything is ready. Nothing was sent: add --send to submit this version.');
    return;
  }

  const folder = mkdtempSync(path.join(os.tmpdir(), 'agenteca-store-'));
  let submission;
  try {
    const archive = path.join(folder, 'submission.zip');
    execFileSync('zip', ['-q', '-0', '-j', archive, file]);

    // Tried once: a second request could find the draft created by the first.
    submission = await app('Creating the submission', 'POST', '/submissions', undefined, 1);
    const { id, fileUploadUrl } = submission;
    console.log(`Submission created: ${id}`);
    checkNotes(notes, version, Object.keys(submission.listings));
    for (const [language, listing] of Object.entries(submission.listings))
      listing.baseListing.releaseNotes = notes.notes[language];
    for (const one of submission.applicationPackages) one.fileStatus = 'PendingDelete';
    submission.applicationPackages.push({
      fileName: path.basename(file),
      fileStatus: 'PendingUpload',
      minimumDirectXVersion: 'None',
      minimumSystemRam: 'None',
    });
    await app('Writing the submission', 'PUT', `/submissions/${id}`, submission);
    const size = await upload(archive, fileUploadUrl);
    console.log(`Package uploaded: ${(size / 1e6).toFixed(1)} MB`);
    await app('Submitting', 'POST', `/submissions/${id}/commit`, undefined, 1);

    let state;
    for (let i = 0; i < 60; i++) {
      state = await app('Reading the state', 'GET', `/submissions/${id}/status`);
      if (state.status !== 'CommitStarted') break;
      await sleep(WAIT);
    }
    for (const kind of ['warnings', 'errors'])
      for (const one of state.statusDetails?.[kind] ?? []) console.log(`${kind}: ${one.code} ${one.details}`);
    if (state.status === 'CommitStarted')
      fail('Microsoft is still reading the submission: look at it in Partner Center.');
    if (/Failed$|^PendingCommit$|^Canceled$/.test(state.status))
      fail(`Microsoft refused the submission: ${state.status}.`);
    console.log(`Submitted: ${version}, ${state.status}. Microsoft now checks it, then publishes it.`);
  } catch (error) {
    if (submission?.id) await undo(app, submission.id);
    throw error;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** Deletes the draft created by this run, unless Microsoft has already taken it. */
async function undo(app, id) {
  try {
    const { status } = await app('Reading the state', 'GET', `/submissions/${id}/status`);
    if (!['None', 'PendingCommit', 'CommitFailed', 'Canceled'].includes(status)) {
      console.log(`The submission ${id} stays in Partner Center: ${status}.`);
      return;
    }
    await app('Deleting the draft', 'DELETE', `/submissions/${id}`);
    console.log(`The draft ${id} was deleted: nothing was submitted.`);
  } catch (error) {
    console.log(`The draft ${id} could not be deleted, do it in Partner Center: ${error.message}`);
  }
}

try {
  await main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
