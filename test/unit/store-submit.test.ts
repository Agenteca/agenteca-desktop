// Runs scripts/store-submit.mjs, as the workflow does, against a server of this computer that answers
// as Partner Center and its storage service.
import { execFile, execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';

const LANGUAGES = ['en-us', 'fr-fr'];
const SECRET = 'the~secret+key/';
let folder: string;
let server: http.Server;
let address: string;
let requests: string[];
let store: any;

function makePackage(version: string, name = 'Agenteca.agenteca') {
  const manifest = `<?xml version="1.0"?><Package><Identity Name="${name}"\n ProcessorArchitecture="x64" Publisher="CN=x"\n Version="${version}" /></Package>`;
  writeFileSync(path.join(folder, 'AppxManifest.xml'), manifest);
  // Larger than two blocks, and random so that a block in the wrong place shows.
  writeFileSync(path.join(folder, 'app.bin'), randomBytes(9e6));
  const file = path.join(folder, 'Agenteca-Store.appx');
  execFileSync('zip', [
    '-q',
    '-j',
    file,
    path.join(folder, 'AppxManifest.xml'),
    path.join(folder, 'app.bin'),
  ]);
  return file;
}

function makeNotes(version: string, languages = LANGUAGES) {
  const file = path.join(folder, 'notes.json');
  const notes = Object.fromEntries(languages.map((language) => [language, `New in ${language}`]));
  writeFileSync(file, JSON.stringify({ version, notes }));
  return file;
}

const run = (args: string[], env: Record<string, string> = {}) =>
  new Promise<{ code: number; out: string }>((resolve) => {
    const child = execFile(
      process.execPath,
      ['scripts/store-submit.mjs', ...args],
      {
        env: {
          PATH: process.env.PATH,
          STORE_TEST_ADDRESS: address,
          STORE_TENANT_ID: 'tenant',
          STORE_CLIENT_ID: 'client',
          STORE_CLIENT_SECRET: SECRET,
          ...env,
        },
      },
      (_error, stdout, stderr) => resolve({ code: child.exitCode ?? -1, out: stdout + stderr }),
    );
  });

beforeEach(async () => {
  folder = mkdtempSync(path.join(os.tmpdir(), 'agenteca-store-test-'));
  requests = [];
  const submission = (id: string) => ({
    id,
    fileUploadUrl: `${address}/blob/${id}?sv=2014-02-14&sig=a+b%2Bc`,
    listings: Object.fromEntries(
      LANGUAGES.map((language) => [language, { baseListing: { description: 'Kept', releaseNotes: 'Old' } }]),
    ),
    applicationPackages: [{ fileName: 'old.appx', fileStatus: 'Uploaded', version: '0.8.2.0' }],
  });
  store = { blocks: new Map(), states: ['CommitStarted', 'CommitStarted', 'PreProcessing'], refusals: [] };
  server = http.createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const body = Buffer.concat(chunks);
    const url = new URL(request.url!, address);
    const line = `${request.method} ${url.pathname.replace('/api/v1.0/my/applications/9N9VZLNL2TT5', '')}`;
    const say = (value: unknown, code = 200) => {
      response.statusCode = code;
      response.end(typeof value === 'string' ? value : JSON.stringify(value));
    };
    if (url.pathname.startsWith('/blob/')) {
      expect(url.searchParams.get('sig')).toBe('a+b+c');
      if (store.blobRefusal)
        return say(`<?xml version="1.0"?><Error><Code>AuthenticationFailed</Code>sig=a+b</Error>`, 403);
      if (url.searchParams.get('comp') === 'block') store.blocks.set(url.searchParams.get('blockid'), body);
      else store.list = [...body.toString().matchAll(/<Latest>([^<]+)/g)].map((match) => match[1]);
      return say('', 201);
    }
    requests.push(line);
    if (line === 'POST /login/tenant/oauth2/token') {
      const form = new URLSearchParams(body.toString());
      return form.get('client_secret') === SECRET
        ? say({ access_token: 'token' })
        : say({ error: 'invalid_client' }, 401);
    }
    if (request.headers.authorization !== 'Bearer token') return say('', 401);
    if (store.refusals[0] === line) {
      store.refusals.shift();
      return say('busy', 503);
    }
    if (line === 'GET ')
      return say({
        primaryName: 'Agenteca',
        packageIdentityName: 'Agenteca.agenteca',
        lastPublishedApplicationSubmission: { id: '1' },
        ...(store.pending && { pendingApplicationSubmission: { id: store.pending } }),
      });
    if (line === 'GET /submissions/1') return say(submission('1'));
    if (line === 'POST /submissions') return say(submission('2'), 201);
    if (line === 'PUT /submissions/2') {
      store.written = JSON.parse(body.toString());
      return say(store.written);
    }
    if (line === 'POST /submissions/2/commit') {
      store.committed = true;
      return say({ status: 'CommitStarted' }, 202);
    }
    if (/^GET \/submissions\/\d\/status$/.test(line)) {
      if (!store.committed) return say({ status: 'PendingCommit' });
      const status = store.states.length > 1 ? store.states.shift() : store.states[0];
      const errors = status === 'CommitFailed' ? [{ code: 'InvalidArchive', details: 'Not readable' }] : [];
      return say({ status, statusDetails: { errors, warnings: [] } });
    }
    if (line === 'DELETE /submissions/2') return say('');
    return say('', 404);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(() => {
  server.close();
  rmSync(folder, { recursive: true, force: true });
});

const changes = () => requests.filter((line) => !line.startsWith('GET') && !line.startsWith('POST /login'));

test('without --send, everything is checked and nothing is created', async () => {
  const { code, out } = await run([makePackage('0.14.0.0'), '--notes', makeNotes('0.14.0')]);
  expect(out).toContain('Nothing was sent');
  expect(code).toBe(0);
  expect(changes()).toEqual([]);
});

test('--send changes the package and the notes only, and uploads the package as it is', async () => {
  store.refusals = ['GET ', 'PUT /submissions/2'];
  const file = makePackage('0.14.0.0');
  const { code, out } = await run([file, '--notes', makeNotes('0.14.0'), '--send']);
  expect(out).toContain('Submitted: 0.14.0.0, PreProcessing');
  expect(code).toBe(0);
  expect(store.written.applicationPackages.map((one: any) => [one.fileName, one.fileStatus])).toEqual([
    ['old.appx', 'PendingDelete'],
    ['Agenteca-Store.appx', 'PendingUpload'],
  ]);
  expect(store.written.listings['fr-fr'].baseListing).toEqual({
    description: 'Kept',
    releaseNotes: 'New in fr-fr',
  });

  expect(store.list.length).toBeGreaterThan(2);
  const archive = path.join(folder, 'received.zip');
  writeFileSync(archive, Buffer.concat(store.list.map((id: string) => store.blocks.get(id))));
  const received = execFileSync('unzip', ['-p', archive, 'Agenteca-Store.appx'], { maxBuffer: 2e7 });
  expect(received.equals(readFileSync(file))).toBe(true);
  expect(changes().filter((line) => line.startsWith('DELETE'))).toEqual([]);
  for (const hidden of [SECRET, 'token', 'sig=']) expect(out).not.toContain(hidden);
});

test('a submission already open is left alone', async () => {
  store.pending = '7';
  const { code, out } = await run([makePackage('0.14.0.0'), '--notes', makeNotes('0.14.0'), '--send']);
  expect(out).toContain('already open in Partner Center (7, PendingCommit)');
  expect(code).toBe(1);
  expect(changes()).toEqual([]);
});

test('what does not fit is said before anything is created', async () => {
  const cases: [string, string, string[], string, string?][] = [
    ['0.8.2', '0.8.2', LANGUAGES, 'not newer than 0.8.2.0'],
    ['0.14.0', '0.13.1', LANGUAGES, 'The notes are those of 0.13.1'],
    ['0.14.0', '0.14.0', ['en-us'], 'No notes in: fr-fr'],
    ['0.14.0', '0.14.0', [...LANGUAGES, 'de-de'], 'does not exist in: de-de'],
    ['0.14.0', '0.14.0', LANGUAGES, 'is not Agenteca: Another.app', 'Another.app'],
  ];
  for (const [version, noted, languages, expected, name] of cases) {
    const args = [makePackage(`${version}.0`, name), '--notes', makeNotes(noted, languages), '--send'];
    const { code, out } = await run(args);
    expect(out).toContain(expected);
    expect(code).toBe(1);
  }
  expect(changes()).toEqual([]);
});

test('when the upload is refused, the draft of this run is deleted and the address stays hidden', async () => {
  store.blobRefusal = true;
  const { code, out } = await run([makePackage('0.14.0.0'), '--notes', makeNotes('0.14.0'), '--send']);
  expect(out).toMatch(/Upload, part \d of \d: 403 AuthenticationFailed/);
  expect(out).toContain('nothing was submitted');
  expect(out).not.toContain('sig=');
  expect(code).toBe(1);
  expect(changes().at(-1)).toBe('DELETE /submissions/2');
});

test('when Microsoft refuses the submission, its reason is shown and the draft is deleted', async () => {
  store.states = ['CommitStarted', 'CommitFailed'];
  const { code, out } = await run([makePackage('0.14.0.0'), '--notes', makeNotes('0.14.0'), '--send']);
  expect(out).toContain('InvalidArchive Not readable');
  expect(code).toBe(1);
  expect(changes().at(-1)).toBe('DELETE /submissions/2');
});

test('the key is needed, and only goes to Microsoft or to this computer', async () => {
  const args = [makePackage('0.14.0.0'), '--notes', makeNotes('0.14.0')];
  expect((await run(args, { STORE_CLIENT_SECRET: '' })).out).toContain('The key of the Store is missing');
  expect((await run(args, { STORE_CLIENT_SECRET: 'wrong' })).out).toContain('Sign-in: 401');
  const other = await run(args, { STORE_TEST_ADDRESS: 'http://example.org:80' });
  expect(other.out).toContain('must be an address of this computer');
  expect(other.code).toBe(1);
});

test('the notes for the Store are those of this version, in the five languages of its page', () => {
  const { version, notes } = JSON.parse(readFileSync('store/whats-new.json', 'utf8'));
  expect(version).toBe(JSON.parse(readFileSync('package.json', 'utf8')).version);
  expect(Object.keys(notes).sort()).toEqual(['en-us', 'es-es', 'fr-fr', 'hi-in', 'zh-cn']);
  for (const text of Object.values<string>(notes)) expect(text.length).toBeLessThanOrEqual(1500);
});
