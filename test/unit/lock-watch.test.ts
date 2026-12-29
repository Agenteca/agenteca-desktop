import { writeFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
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

// Written in one go: the watch never sees a file half written.
describe('extensions changed elsewhere', () => {
  it('are told once, even in a folder that did not exist', async () => {
    const changed = vi.fn();
    const folder = path.join(dir, '.apm');
    const file = path.join(folder, 'apm.lock.yaml');
    watch = new LockWatch(changed, 20);
    watch.reading(file);
    await mkdir(folder);
    writeFileSync(file, 'one');
    await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(1), 3000);

    // Whoever reads the lists before the next look is told of the change, and tells the others.
    writeFileSync(file, 'two!');
    expect(watch.reading(file)).toBe(true);
    expect(watch.reading(file)).toBe(false);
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
    // Another folder is not a change.
    writeFileSync(second, 'zero');
    expect(watch.reading(second)).toBe(false);
    writeFileSync(first, 'one');
    await pause(150);
    expect(changed).not.toHaveBeenCalled();
    watch.reading(undefined);
    writeFileSync(second, 'one');
    await pause(150);
    expect(changed).not.toHaveBeenCalled();
  });
});
