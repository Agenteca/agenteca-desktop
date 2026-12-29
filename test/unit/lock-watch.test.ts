import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { LockWatch } from '../../src/lock-watch';

let dir: string;
let watch: LockWatch | undefined;
beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'agenteca-lock-'));
});
afterEach(() => watch?.stop());
afterAll(() => rm(dir, { recursive: true, force: true }));
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('extensions changed elsewhere', () => {
  it('are told once, even in a folder that did not exist', async () => {
    const changed = vi.fn();
    const folder = path.join(dir, '.apm');
    const file = path.join(folder, 'apm.lock.yaml');
    watch = new LockWatch(changed, 20);
    watch.reading(file);
    await mkdir(folder);
    await writeFile(file, 'one');
    await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(1), 3000);

    // Written by the app itself, which reads the lists right after.
    await writeFile(file, 'two!');
    watch.reading(file);
    await pause(150);
    expect(changed).toHaveBeenCalledTimes(1);

    await rm(file);
    await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(2), 3000);
  });

  it('are looked for where the window shows them, and nowhere once the app closes', async () => {
    const changed = vi.fn();
    const [first, second] = [path.join(dir, 'first.yaml'), path.join(dir, 'second.yaml')];
    watch = new LockWatch(changed, 20);
    watch.reading(first);
    watch.reading(second);
    await writeFile(first, 'one');
    await pause(150);
    expect(changed).not.toHaveBeenCalled();
    watch.reading(undefined);
    await writeFile(second, 'one');
    await pause(150);
    expect(changed).not.toHaveBeenCalled();
  });
});
