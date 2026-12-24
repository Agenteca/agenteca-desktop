import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { entryText, type MenuHost, menuState, offerMenuEntry, writeEntry } from '../../src/menu-entry';

let home: string;
let system: string;
beforeEach(() => {
  home = mkdtempSync(path.join(os.tmpdir(), 'agenteca-menu-'));
  system = path.join(home, 'system');
  mkdirSync(path.join(system, 'applications'), { recursive: true });
  writeFileSync(path.join(home, 'icon.png'), 'image');
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

const runtime = (env: NodeJS.ProcessEnv = {}) => ({
  home,
  env: { APPIMAGE: '/opt/Agenteca.AppImage', XDG_DATA_DIRS: system, ...env },
});
const applications = () => path.join(home, '.local', 'share', 'applications');
const entry = () => readFileSync(path.join(applications(), 'agenteca.desktop'), 'utf8');

describe.skipIf(process.platform === 'win32')('the menu entry of the AppImage', () => {
  it('opens the links of the site with the AppImage, and disappears with it', () => {
    expect(menuState(runtime())).toBe('none');
    expect(writeEntry(runtime(), path.join(home, 'icon.png'))).toBe(applications());
    expect(entry()).toContain('\nExec=/opt/Agenteca.AppImage %U\nTryExec=/opt/Agenteca.AppImage\n');
    expect(entry()).toContain('\nMimeType=x-scheme-handler/agenteca;\n');
    const icon = /^Icon=(.*)$/m.exec(entry())![1]!;
    expect(readFileSync(icon, 'utf8')).toBe('image');
    expect(readdirSync(applications())).toEqual(['agenteca.desktop']);
    expect(menuState(runtime())).toBe('ours');
  });

  it('follows the AppImage when it moves, and the folder of the user', () => {
    const env = { XDG_DATA_HOME: path.join(home, 'data') };
    writeEntry(runtime(env), path.join(home, 'icon.png'));
    writeEntry(runtime({ ...env, APPIMAGE: '/home/me/Apps/Agenteca.AppImage' }), path.join(home, 'icon.png'));
    const text = readFileSync(path.join(home, 'data', 'applications', 'agenteca.desktop'), 'utf8');
    expect(text).toContain('Exec=/home/me/Apps/Agenteca.AppImage %U');
    expect(text).not.toContain('/opt/');
  });

  it('leaves alone what already opens the links, but not the entry inside the AppImage', () => {
    const inside = path.join(home, 'mount');
    mkdirSync(path.join(inside, 'usr', 'share', 'applications'), { recursive: true });
    const text = '[Desktop Entry]\nExec=agenteca %U\nMimeType=text/plain;x-scheme-handler/agenteca;\n';
    writeFileSync(path.join(inside, 'usr', 'share', 'applications', 'agenteca.desktop'), text);
    const env = { APPDIR: inside, XDG_DATA_DIRS: `${inside}/usr/share/::${system}` };
    expect(menuState(runtime(env))).toBe('none');
    writeFileSync(path.join(system, 'applications', 'agenteca.desktop'), text);
    expect(menuState(runtime(env))).toBe('other');
  });

  it('quotes a path that needs it, and refuses one that the system would not read', () => {
    expect(entryText('/home/me/Mes applis/Agenteca.AppImage', '/i.png')).toContain(
      'Exec="/home/me/Mes applis/Agenteca.AppImage" %U\n',
    );
    expect(entryText('/home/me/"my" $apps\\Agenteca.AppImage', '/i.png')).toContain(
      'Exec="/home/me/\\\\"my\\\\" \\\\$apps\\\\\\\\Agenteca.AppImage" %U\n',
    );
    for (const APPIMAGE of ['/tmp/a\nExec=evil', '/tmp/100%/Agenteca.AppImage', 'relative', undefined])
      expect(() => writeEntry(runtime({ APPIMAGE }), path.join(home, 'icon.png'))).toThrow();
    expect(menuState(runtime())).toBe('none');
  });
});

describe('offering the menu entry', () => {
  const host = (answer: number, over: Partial<MenuHost> = {}) => ({
    currentVersion: '0.8.0',
    asked: vi.fn(),
    ask: vi.fn(async () => answer),
    add: vi.fn(),
    ...over,
  });

  it('writes nothing before the user agrees, and says when it is done', async () => {
    const yes = host(0);
    expect(await offerMenuEntry('none', yes)).toBe('added');
    expect(yes.add).toHaveBeenCalledOnce();
    expect(yes.ask).toHaveBeenCalledTimes(2);

    const no = host(1);
    expect(await offerMenuEntry('none', no)).toBe('declined');
    expect(no.add).not.toHaveBeenCalled();
    expect(no.asked).toHaveBeenCalledWith('0.8.0');
  });

  it('asks once per version, and never when the links already open something', async () => {
    for (const [state, over] of [
      ['none', { askedVersion: '0.8.0' }],
      ['ours', {}],
      ['other', {}],
      [undefined, {}],
    ] as const) {
      const h = host(0, over);
      expect(await offerMenuEntry(state, h)).toBe('none');
      expect(h.ask).not.toHaveBeenCalled();
    }
    expect(await offerMenuEntry('none', host(1, { askedVersion: '0.7.0' }))).toBe('declined');
  });

  it('says so when it fails', async () => {
    const h = host(0, {
      add: () => {
        throw new Error('read-only');
      },
    });
    expect(await offerMenuEntry('none', h)).toBe('failed');
    expect(h.ask).toHaveBeenLastCalledWith('Agenteca could not be added to the applications.', ['Close'], 0);
  });
});
