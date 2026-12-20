import { t } from './l10n';

/**
 * Updates of the app itself. At start, the app asks GitHub for its latest release. When there is a
 * newer one, it says so and lets the user choose: update now, later, or skip that version. Nothing
 * is downloaded before the user agrees.
 *
 * - `self`: the Windows installer and the AppImage replace themselves (electron-updater), then
 *   install the new version when the app restarts.
 * - `page`: the .deb package needs administrator rights to update, so the app only opens the
 *   download page.
 * - `store`: an app installed from the Microsoft Store or the Snap Store is updated by the store;
 *   the app does not check anything.
 */
export type UpdateKind = 'self' | 'page' | 'store';

export const DOWNLOAD_PAGE = 'https://agenteca.org/download';
export const LATEST_RELEASE = 'https://api.github.com/repos/Agenteca/agenteca-desktop/releases/latest';

export interface Runtime {
  platform: NodeJS.Platform;
  packaged: boolean;
  /** `process.windowsStore`: true in a package of the Microsoft Store. */
  windowsStore?: boolean;
  env: NodeJS.ProcessEnv;
}

/** How this copy of the app gets its updates, or `undefined` when it does not check (development, macOS, turned off). */
export function updateKind(r: Runtime): UpdateKind | undefined {
  if (!r.packaged || r.env.AGENTECA_NO_UPDATE_CHECK) return undefined;
  if (r.windowsStore || r.env.SNAP) return 'store';
  if (r.platform === 'win32') return 'self';
  if (r.platform === 'linux') return r.env.APPIMAGE ? 'self' : 'page';
  return undefined;
}

/** `v1.2.3` or `1.2.3` → `1.2.3`; anything else (a pre-release, a broken tag) → `undefined`. */
export function versionOf(tag: string | undefined): string | undefined {
  const m = /^v?(\d+\.\d+\.\d+)$/.exec(tag?.trim() ?? '');
  return m?.[1];
}

/** True when `candidate` is a later version than `current` (both `x.y.z`). */
export function isNewer(candidate: string, current: string): boolean {
  const a = candidate.split('.').map(Number);
  const b = current.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  return false;
}

/** The part of electron-updater the app uses, so that tests can replace it. */
export interface SelfUpdater {
  /** The version of the latest release, without downloading it. */
  check(): Promise<string | undefined>;
  download(): Promise<void>;
  /** Quits and installs now (`true`), or when the app quits (`false`). */
  install(now: boolean): void;
}

export interface UpdateHost {
  currentVersion: string;
  skippedVersion?: string;
  skip(version: string): void;
  /** A dialog with these buttons; resolves with the index of the button chosen, `cancel` on Escape. */
  ask(message: string, buttons: string[], cancel: number): Promise<number>;
  openExternal(url: string): void;
  /** The tag of the latest release on GitHub (for `page`). */
  latestTag(): Promise<string | undefined>;
  selfUpdater(): SelfUpdater;
}

/** Checks once, and offers the update. A network error says nothing: the app works without it. */
export async function offerUpdate(
  kind: UpdateKind | undefined,
  host: UpdateHost,
): Promise<'none' | 'offered'> {
  if (kind === undefined || kind === 'store') return 'none';
  try {
    const updater = kind === 'self' ? host.selfUpdater() : undefined;
    const latest = updater ? versionOf(await updater.check()) : versionOf(await host.latestTag());
    if (!latest || !isNewer(latest, host.currentVersion) || latest === host.skippedVersion) return 'none';

    const message = t('Agenteca {0} is available. You have version {1}.', [latest, host.currentVersion]);
    const first = updater ? t('Update now') : t('Download');
    const choice = await host.ask(message, [first, t('Later'), t('Skip this version')], 1);
    if (choice === 2) host.skip(latest);
    if (choice !== 0) return 'offered';

    if (!updater) {
      host.openExternal(DOWNLOAD_PAGE);
      return 'offered';
    }
    try {
      await updater.download();
    } catch {
      const open = await host.ask(
        t('The update could not be downloaded. You can download it from the Agenteca site.'),
        [t('Open the download page'), t('Close')],
        1,
      );
      if (open === 0) host.openExternal(DOWNLOAD_PAGE);
      return 'offered';
    }
    const restart = await host.ask(
      t('Agenteca {0} is downloaded. Restart now to install it?', [latest]),
      [t('Restart now'), t('At the next launch')],
      1,
    );
    updater.install(restart === 0);
    return 'offered';
  } catch {
    return 'none';
  }
}
