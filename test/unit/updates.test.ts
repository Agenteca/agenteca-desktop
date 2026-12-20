import { describe, expect, it, vi } from 'vitest';
import {
  DOWNLOAD_PAGE,
  isNewer,
  offerUpdate,
  type SelfUpdater,
  type UpdateHost,
  updateKind,
  versionOf,
} from '../../src/updates';

describe('how the app gets its updates', () => {
  const env = {};
  it('updates itself as a Windows installer or an AppImage', () => {
    expect(updateKind({ platform: 'win32', packaged: true, env })).toBe('self');
    expect(updateKind({ platform: 'linux', packaged: true, env: { APPIMAGE: '/x/Agenteca.AppImage' } })).toBe(
      'self',
    );
  });

  it('opens the download page for the .deb package', () => {
    expect(updateKind({ platform: 'linux', packaged: true, env })).toBe('page');
  });

  it('leaves the updates to the Microsoft Store and the Snap Store', () => {
    expect(updateKind({ platform: 'win32', packaged: true, windowsStore: true, env })).toBe('store');
    expect(
      updateKind({ platform: 'linux', packaged: true, env: { SNAP: '/snap/agenteca/12', APPIMAGE: '' } }),
    ).toBe('store');
  });

  it('does not check in development, on macOS, or when it is turned off', () => {
    expect(updateKind({ platform: 'win32', packaged: false, env })).toBeUndefined();
    expect(updateKind({ platform: 'darwin', packaged: true, env })).toBeUndefined();
    expect(
      updateKind({ platform: 'win32', packaged: true, env: { AGENTECA_NO_UPDATE_CHECK: '1' } }),
    ).toBeUndefined();
  });
});

describe('versions', () => {
  it('reads the tag of a release', () => {
    expect(versionOf('v0.4.0')).toBe('0.4.0');
    expect(versionOf('1.2.3')).toBe('1.2.3');
    expect(versionOf('v1.0.0-beta.1')).toBeUndefined();
    expect(versionOf(undefined)).toBeUndefined();
  });

  it('compares them number by number', () => {
    expect(isNewer('0.4.0', '0.3.9')).toBe(true);
    expect(isNewer('0.10.0', '0.9.0')).toBe(true);
    expect(isNewer('0.3.0', '0.3.0')).toBe(false);
    expect(isNewer('0.2.9', '0.3.0')).toBe(false);
  });
});

function host(answers: number[], over: Partial<UpdateHost> = {}) {
  const updater: SelfUpdater = {
    check: vi.fn(async () => '0.4.0'),
    download: vi.fn(async () => undefined),
    install: vi.fn(),
  };
  const h: UpdateHost & { asked: string[][] } = {
    currentVersion: '0.3.0',
    skip: vi.fn(),
    asked: [],
    ask: vi.fn(async (message: string, buttons: string[]) => {
      h.asked.push([message, ...buttons]);
      return answers.shift() ?? 1;
    }),
    openExternal: vi.fn(),
    latestTag: vi.fn(async () => 'v0.4.0'),
    selfUpdater: () => updater,
    ...over,
  };
  return { h, updater };
}

describe('offering an update', () => {
  it('downloads only after the user agrees, then installs at once or at the next launch', async () => {
    const { h, updater } = host([0, 0]);
    expect(await offerUpdate('self', h)).toBe('offered');
    expect(h.asked[0]).toEqual([
      'Agenteca 0.4.0 is available. You have version 0.3.0.',
      'Update now',
      'Later',
      'Skip this version',
    ]);
    expect(updater.download).toHaveBeenCalledOnce();
    expect(updater.install).toHaveBeenCalledWith(true);

    const later = host([0, 1]);
    await offerUpdate('self', later.h);
    expect(later.updater.install).toHaveBeenCalledWith(false);
  });

  it('downloads nothing when the user says later, and remembers a skipped version', async () => {
    const later = host([1]);
    await offerUpdate('self', later.h);
    expect(later.updater.download).not.toHaveBeenCalled();
    expect(later.h.skip).not.toHaveBeenCalled();

    const skip = host([2]);
    await offerUpdate('self', skip.h);
    expect(skip.h.skip).toHaveBeenCalledWith('0.4.0');
    expect(skip.updater.download).not.toHaveBeenCalled();
    // The skipped version is not offered again.
    const again = host([0], { skippedVersion: '0.4.0' });
    expect(await offerUpdate('self', again.h)).toBe('none');
    expect(again.h.asked).toEqual([]);
  });

  it('opens the download page for the .deb package', async () => {
    const { h, updater } = host([0]);
    await offerUpdate('page', h);
    expect(h.asked[0]![1]).toBe('Download');
    expect(h.openExternal).toHaveBeenCalledWith(DOWNLOAD_PAGE);
    expect(updater.download).not.toHaveBeenCalled();
  });

  it('says nothing when the app is up to date, offline, or installed from a store', async () => {
    const upToDate = host([0], { latestTag: async () => 'v0.3.0' });
    expect(await offerUpdate('page', upToDate.h)).toBe('none');
    const offline = host([0], {
      latestTag: async () => {
        throw new Error('offline');
      },
    });
    expect(await offerUpdate('page', offline.h)).toBe('none');
    const store = host([0]);
    expect(await offerUpdate('store', store.h)).toBe('none');
    expect(await offerUpdate(undefined, store.h)).toBe('none');
    expect([...upToDate.h.asked, ...offline.h.asked, ...store.h.asked]).toEqual([]);
  });

  it('offers the download page when the download fails', async () => {
    const { h, updater } = host([0, 0]);
    vi.mocked(updater.download).mockRejectedValueOnce(new Error('network'));
    await offerUpdate('self', h);
    expect(h.asked[1]![0]).toContain('could not be downloaded');
    expect(h.openExternal).toHaveBeenCalledWith(DOWNLOAD_PAGE);
    expect(updater.install).not.toHaveBeenCalled();
  });
});
