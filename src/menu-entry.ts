import { copyFileSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { LINK_SCHEME } from './deeplink';
import { t } from './l10n';

/**
 * An AppImage is one file on its own: no installer puts it in the menu of applications, and the
 * system does not know that it opens the `agenteca://` links of the catalog site. The app offers to
 * declare itself, with a small file in the user's own folder. Nothing is written without agreement.
 */
export const MENU_ENTRY = 'agenteca.desktop';
const ICON = 'agenteca.png';
/** Marks the entries this module wrote: any other one is left alone. */
const MARK = 'X-Agenteca-AppImage=true';

export interface MenuRuntime {
  env: NodeJS.ProcessEnv;
  home: string;
}

/**
 * - `ours`: this module wrote the entry.
 * - `other`: something else already opens the links (the .deb package, AppImageLauncher…).
 * - `none`: the links of the site open nothing.
 */
export type MenuState = 'ours' | 'other' | 'none';

const absolute = (dir: string | undefined): dir is string => !!dir && path.isAbsolute(dir);

function dataHome(r: MenuRuntime): string {
  return absolute(r.env.XDG_DATA_HOME) ? r.env.XDG_DATA_HOME : path.join(r.home, '.local', 'share');
}

/** Folders of the system that describe applications, without the one inside the AppImage. */
function applicationFolders(r: MenuRuntime): string[] {
  const inside = r.env.APPDIR;
  const dirs = (r.env.XDG_DATA_DIRS || '/usr/local/share:/usr/share').split(':').filter(absolute);
  return [dataHome(r), ...dirs]
    .filter((dir) => !inside || !path.normalize(dir).startsWith(path.normalize(inside)))
    .map((dir) => path.join(dir, 'applications'));
}

function read(file: string): string {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

export function menuState(r: MenuRuntime): MenuState {
  if (read(path.join(dataHome(r), 'applications', MENU_ENTRY)).includes(MARK)) return 'ours';
  const opensLinks = new RegExp(`^MimeType=(.*;)?\\s*x-scheme-handler/${LINK_SCHEME}\\s*(;|$)`, 'm');
  for (const folder of new Set(applicationFolders(r))) {
    let names: string[];
    try {
      names = readdirSync(folder);
    } catch {
      continue;
    }
    if (names.some((n) => n.endsWith('.desktop') && opensLinks.test(read(path.join(folder, n)))))
      return 'other';
  }
  return 'none';
}

/** Value of a key: a backslash is doubled. */
const value = (s: string) => s.replace(/\\/g, '\\\\');
/** Argument of `Exec`, quoted only when it must be: `xdg-settings` does not read quotes. */
const argument = (s: string) => (/^[\w@+=:,./-]+$/.test(s) ? s : value(`"${s.replace(/["`$\\]/g, '\\$&')}"`));

/** Text of the entry. `TryExec` hides it from the menu once the AppImage is deleted. */
export function entryText(appImage: string, icon: string): string {
  return [
    '[Desktop Entry]',
    'Type=Application',
    'Name=Agenteca',
    'Comment=Catalog of skills and extensions for AI assistants',
    `Exec=${argument(appImage)} %U`,
    `TryExec=${value(appImage)}`,
    `Icon=${value(icon)}`,
    'Terminal=false',
    'StartupWMClass=agenteca',
    'Categories=Development;',
    `MimeType=x-scheme-handler/${LINK_SCHEME};`,
    MARK,
    '',
  ].join('\n');
}

/** Writes the entry and its icon, when they changed. Returns the folder of the entry. */
export function writeEntry(r: MenuRuntime, icon: string): string {
  const appImage = r.env.APPIMAGE;
  // A line break would end the value and start another key; GNOME ignores an entry whose program has a `%`.
  if (!absolute(appImage) || /[\r\n%]/.test(appImage) || /[\r\n]/.test(dataHome(r)))
    throw new Error('No usable AppImage');
  const folder = path.join(dataHome(r), 'applications');
  const iconFile = path.join(dataHome(r), 'icons', 'hicolor', '512x512', 'apps', ICON);
  const file = path.join(folder, MENU_ENTRY);
  const text = entryText(appImage, iconFile);
  if (read(file) === text) return folder;
  mkdirSync(path.dirname(iconFile), { recursive: true });
  copyFileSync(icon, iconFile);
  mkdirSync(folder, { recursive: true });
  writeFileSync(`${file}.tmp`, text);
  renameSync(`${file}.tmp`, file);
  return folder;
}

export interface MenuHost {
  currentVersion: string;
  /** Version that asked last: the question comes back once per version. */
  askedVersion?: string;
  asked(version: string): void;
  ask(message: string, buttons: string[], cancel: number): Promise<number>;
  /** Writes the entry and tells the system. */
  add(): void;
}

/** Offers, once per version, to add the AppImage to the applications of the computer. */
export async function offerMenuEntry(
  state: MenuState | undefined,
  host: MenuHost,
): Promise<'none' | 'added' | 'declined' | 'failed'> {
  if (state !== 'none' || host.askedVersion === host.currentVersion) return 'none';
  const choice = await host.ask(
    t(
      'Add Agenteca to the applications of this computer? You will find it in the menu, and “Open in the app” on agenteca.org will open it.',
    ),
    [t('Add it'), t('Not now')],
    1,
  );
  host.asked(host.currentVersion);
  if (choice !== 0) return 'declined';
  try {
    host.add();
  } catch {
    await host.ask(t('Agenteca could not be added to the applications.'), [t('Close')], 0);
    return 'failed';
  }
  await host.ask(t('Agenteca is now in the applications of this computer.'), [t('Close')], 0);
  return 'added';
}
