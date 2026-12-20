import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { Settings } from '../../src/settings';

const dirs: string[] = [];
afterAll(async () => {
  await Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true })));
});
async function file(content?: string): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'agenteca-desktop-settings-'));
  dirs.push(dir);
  const f = path.join(dir, 'conf', 'settings.json');
  if (content !== undefined) {
    await writeFile(path.join(dir, 'settings.json'), content);
    return path.join(dir, 'settings.json');
  }
  return f;
}

describe('settings', () => {
  it('starts for the user, with no project', async () => {
    expect(new Settings(await file()).get()).toEqual({ scope: 'user', recents: [] });
    expect(new Settings(await file('not json')).get()).toEqual({ scope: 'user', recents: [] });
  });

  it('remembers the project folders, most recent first, at most 8', async () => {
    const f = await file();
    const settings = new Settings(f);
    for (let i = 0; i < 10; i++) settings.useProject(`/p/${i}`);
    settings.useProject('/p/5');
    const saved = new Settings(f).get();
    expect(saved.scope).toBe('project');
    expect(saved.project).toBe('/p/5');
    expect(saved.recents).toEqual(['/p/5', '/p/9', '/p/8', '/p/7', '/p/6', '/p/4', '/p/3', '/p/2']);
    expect(JSON.parse(await readFile(f, 'utf8'))).toEqual(saved);
  });

  it('keeps only valid values from the file', async () => {
    const f = await file(
      JSON.stringify({ scope: 'project', project: 'relative/path', recents: ['/ok', 3, 'no'] }),
    );
    expect(new Settings(f).get()).toEqual({ scope: 'user', recents: ['/ok'] });
  });

  it('remembers a skipped version of the app, and nothing that is not a version', async () => {
    const f = await file();
    const settings = new Settings(f);
    settings.update({ skippedVersion: '0.4.0' });
    expect(new Settings(f).get().skippedVersion).toBe('0.4.0');
    expect(new Settings(await file('{"skippedVersion":"../x"}')).get().skippedVersion).toBeUndefined();
  });
});
