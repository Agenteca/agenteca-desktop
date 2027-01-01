import { execFile } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeTheme,
  net,
  protocol,
  session,
  shell,
} from 'electron';
import { AppImageUpdater, NsisUpdater } from 'electron-updater';
import { Controller } from './controller';
import { LINK_SCHEME, linkFromArgs, readLink } from './deeplink';
import { ahubLanguage, t, useLanguage } from './l10n';
import { MENU_ENTRY, type MenuRuntime, menuState, offerMenuEntry, writeEntry } from './menu-entry';
import { isMessage } from './messages';
import type { Boot, ToolId, ToWebview } from './protocol';
import { AhubService, ahubCommand } from './service';
import { Settings } from './settings';
import { LATEST_RELEASE, offerUpdate, type SelfUpdater, updateKind } from './updates';
import { webviewStrings } from './view-model';

/**
 * Main process of the Agenteca app. The window is a page with no access to Node, served by the app
 * itself (app://agenteca/); it only sends and receives plain messages. Everything that touches the
 * computer goes through the copy of ahub included in the app, after the user approves its plan.
 */

const SCHEME = 'app';
const HOST = 'agenteca';
const RENDERER = path.join(__dirname, 'renderer');

// Development and tests: a separate folder for the settings, a screenshot, what to open.
const userData = process.env.AGENTECA_USER_DATA;
if (userData) app.setPath('userData', userData);
const screenshot = process.argv
  .find((a) => a === '--screenshot' || a.startsWith('--screenshot='))
  ?.replace(/^--screenshot=?/, '');

protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true } }]);
// Asking for the lock hands the arguments of this launch to the app already running, if there is one.
const firstInstance = app.requestSingleInstanceLock();
Menu.setApplicationMenu(null);

let win: BrowserWindow | undefined;

function post(message: ToWebview): void {
  if (process.env.AGENTECA_DEBUG) {
    const short = (key: string, value: unknown) =>
      ['pkg', 'plan', 'catalog', 'installed', 'updates', 'usages', 'selection', 'copy', 'check'].includes(
        key,
      ) && value
        ? '…'
        : value;
    console.log('→', JSON.stringify(message, short));
  }
  if (win && !win.isDestroyed()) win.webContents.send('agenteca:message', message);
}

function ahubScript(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'ahub', 'ahub.cjs')
    : path.join(__dirname, 'ahub', 'ahub.cjs');
}

/** Serves the files of the window, and nothing outside its folder. */
function serveRenderer(): void {
  protocol.handle(SCHEME, (request) => {
    const url = new URL(request.url);
    const file = path.normalize(path.join(RENDERER, decodeURIComponent(url.pathname)));
    if (url.host !== HOST || !file.startsWith(RENDERER + path.sep))
      return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
}

/** No navigation, no new window, no permission, no embedded page: the window stays the app. */
function lockDown(): void {
  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-navigate', (event) => event.preventDefault());
    contents.on('will-attach-webview', (event) => event.preventDefault());
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  });
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
}

function hasGit(): Promise<boolean> {
  return new Promise((resolve) => {
    execFile('git', ['--version'], { timeout: 10_000, windowsHide: true }, (error) => resolve(!error));
  });
}

async function main(): Promise<void> {
  await app.whenReady();
  const lang = useLanguage(app.getPreferredSystemLanguages()[0] ?? app.getLocale());
  const theme = process.env.AGENTECA_THEME;
  if (theme === 'dark' || theme === 'light') nativeTheme.themeSource = theme;
  serveRenderer();
  lockDown();

  const settings = new Settings(path.join(app.getPath('userData'), 'settings.json'));
  const command = ahubCommand({ script: ahubScript(), runtime: process.execPath });
  const service = new AhubService(() => {
    const s = settings.get();
    return {
      ahubPath: command.ahubPath,
      binArgs: command.binArgs,
      // ahub answers in the language of the app.
      env: { ...process.env, ...command.env, AHUB_LANG: ahubLanguage(lang) },
      tools: [],
      scope: s.scope,
      ...(s.project ? { cwd: s.project } : {}),
    };
  });
  const controller = new Controller(
    service,
    settings,
    {
      openExternal: (url) => {
        if (/^https:\/\//.test(url)) void shell.openExternal(url);
      },
      chooseFolder: async () => {
        const options = { title: t('Choose a project folder'), properties: ['openDirectory' as const] };
        const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
        return result.canceled ? undefined : result.filePaths[0];
      },
      copyText: (text) => clipboard.writeText(text),
      notify: async (message, buttons) => {
        const options = {
          type: 'info' as const,
          title: 'Agenteca',
          message,
          buttons,
          defaultId: 0,
          cancelId: 0,
        };
        const result = win ? await dialog.showMessageBox(win, options) : await dialog.showMessageBox(options);
        return result.response;
      },
      hasGit,
      hasClaude: () => app.getApplicationNameForProtocol('claude://') !== '',
      openInClaude,
    },
    post,
  );
  await controller.checkGit();

  const boot: Boot = { lang, strings: webviewStrings() };
  ipcMain.handle('agenteca:boot', (event) => (event.sender === win?.webContents ? boot : undefined));
  ipcMain.on('agenteca:message', (event, message: unknown) => {
    if (event.sender !== win?.webContents || !isMessage(message)) return;
    void controller.receive(message);
  });

  win = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 860,
    minHeight: 560,
    title: 'Agenteca',
    icon: path.join(__dirname, 'icon.png'),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0b0c14' : '#fafaff',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  win.once('ready-to-show', () => win?.show());
  win.on('closed', () => {
    win = undefined;
  });
  app.on('will-quit', () => controller.close());
  app.on('second-instance', (_event, args) => {
    if (win?.isMinimized()) win.restore();
    win?.focus();
    // A link of the site opened while the app runs: its extensions are shown, nothing is installed.
    void controller.openLinked(linkFromArgs(args));
  });
  await win.loadURL(`${SCHEME}://${HOST}/index.html`);
  void controller.openLinked(linkFromArgs(process.argv));

  if (screenshot !== undefined) await takeScreenshot(controller, screenshot || 'screenshot.png');
  else setTimeout(() => void offerMenu(settings).then(() => checkForUpdate(settings)), 5000);
}

/** A question of the app itself, over its window. */
async function ask(message: string, buttons: string[], cancel: number): Promise<number> {
  const options = {
    type: 'info' as const,
    title: 'Agenteca',
    message,
    buttons,
    defaultId: 0,
    cancelId: cancel,
  };
  const result = win ? await dialog.showMessageBox(win, options) : await dialog.showMessageBox(options);
  return result.response;
}

/** The AppImage, which no installer declares to the system; undefined for any other copy of the app. */
function appImage(): MenuRuntime | undefined {
  const env = process.env;
  return process.platform === 'linux' && app.isPackaged && env.APPIMAGE && !env.SNAP
    ? { env, home: app.getPath('home') }
    : undefined;
}

/** Writes the menu entry of the AppImage, then makes it the one that opens the links of the site. */
function addToMenu(runtime: MenuRuntime): void {
  const folder = writeEntry(runtime, path.join(__dirname, 'icon.png'));
  // Tools of the system: without the libraries of the AppImage. A desktop with none of them reads the entry itself.
  const env = { ...process.env, LD_LIBRARY_PATH: '' };
  const run = (command: string, args: string[]) =>
    execFile(command, args, { env, timeout: 10_000 }, () => undefined);
  run('update-desktop-database', [folder]);
  run('xdg-mime', ['default', MENU_ENTRY, `x-scheme-handler/${LINK_SCHEME}`]);
}

/** Once per version: may the AppImage be added to the applications of this computer? */
async function offerMenu(settings: Settings): Promise<void> {
  const runtime = appImage();
  const { menuAskedVersion } = settings.get();
  await offerMenuEntry(runtime && menuState(runtime), {
    currentVersion: app.getVersion(),
    ...(menuAskedVersion ? { askedVersion: menuAskedVersion } : {}),
    asked: (version) => settings.update({ menuAskedVersion: version }),
    ask,
    add: () => addToMenu(runtime!),
  });
}

/** The Windows installer and the AppImage update themselves; nothing is downloaded before the user agrees. */
function selfUpdater(): SelfUpdater {
  const updater = process.platform === 'win32' ? new NsisUpdater() : new AppImageUpdater();
  updater.autoDownload = false;
  updater.autoInstallOnAppQuit = false;
  updater.logger = null;
  return {
    check: async () => (await updater.checkForUpdates())?.updateInfo.version,
    download: async () => {
      // Read once, at the end of the download: set later, the update would never be installed.
      updater.autoInstallOnAppQuit = true;
      await updater.downloadUpdate();
    },
    // Otherwise it is installed when the app quits, so that the next launch opens the new version.
    install: (now) => {
      // Silent: the Windows installer asks nothing again, and the app opens by itself afterwards.
      if (now) updater.quitAndInstall(true, true);
    },
  };
}

/**
 * The file of a skill, opened by the application that the system gives to `.skill`: Claude. It is kept in
 * the downloads, where the user finds it, and where Claude can read it whatever the way this app was installed.
 */
async function openInClaude(name: string, href: string): Promise<void> {
  if (!/^[a-z0-9-]{1,64}$/.test(name)) throw new Error('Unexpected name of a skill');
  const response = await net.fetch(href, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const folder = path.join(app.getPath('downloads'), 'Agenteca');
  await mkdir(folder, { recursive: true });
  const file = path.join(folder, `${name}.skill`);
  await writeFile(file, Buffer.from(await response.arrayBuffer()));
  const problem = await shell.openPath(file);
  if (problem) throw new Error(problem);
}

/** Once, a few seconds after the start: is there a newer version of the app? */
async function checkForUpdate(settings: Settings): Promise<void> {
  const kind = updateKind({
    platform: process.platform,
    packaged: app.isPackaged,
    windowsStore: process.windowsStore,
    env: process.env,
  });
  await offerUpdate(kind, {
    currentVersion: app.getVersion(),
    ...(settings.get().skippedVersion ? { skippedVersion: settings.get().skippedVersion } : {}),
    skip: (version) => settings.update({ skippedVersion: version }),
    ask,
    openExternal: (url) => void shell.openExternal(url),
    latestTag: async () => {
      const response = await net.fetch(LATEST_RELEASE, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Agenteca-desktop' },
      });
      if (!response.ok) return undefined;
      return ((await response.json()) as { tag_name?: string }).tag_name;
    },
    selfUpdater,
  });
}

/** `--screenshot[=file]`: an image of the window once the catalog is shown, then quit (development). */
async function takeScreenshot(controller: Controller, file: string): Promise<void> {
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  await wait(Number(process.env.AGENTECA_SCREENSHOT_WAIT ?? 8000));
  const open = process.env.AGENTECA_OPEN;
  if (open) {
    // A link of the site, `share`, `copy`, `updates` or the reference of an extension.
    if (open.startsWith(`${LINK_SCHEME}:`)) await controller.openLinked(readLink(open));
    else if (open === 'share') await controller.receive({ type: 'share' });
    else if (open === 'check') await controller.receive({ type: 'check' });
    else if (open === 'copy') await controller.receive({ type: 'copySkills' });
    else if (open === 'settings') await controller.receive({ type: 'settings' });
    else if (open === 'packs') await controller.receive({ type: 'tab', tab: 'packs' });
    else if (open.startsWith('pack:')) {
      await controller.receive({ type: 'tab', tab: 'packs' });
      await controller.receive({ type: 'openPack', ref: open.slice(5) });
    } else if (open === 'updates') {
      await controller.receive({ type: 'tab', tab: 'updates' });
      await controller.receive({ type: 'updateAll' });
    } else await controller.receive({ type: 'open', ref: open });
    const action = process.env.AGENTECA_ACTION;
    const tools = process.env.AGENTECA_TOOLS?.split(',').filter(Boolean) as ToolId[] | undefined;
    if (action === 'install' || action === 'update' || action === 'remove' || action === 'copy')
      await controller.receive({ type: 'plan', action, ...(tools ? { tools } : {}) });
    await wait(1500);
  }
  const image = await win!.webContents.capturePage();
  writeFileSync(path.resolve(file), image.toPNG());
  app.quit();
}

/** Links `agenteca://open?package=…` of the catalog site open extensions in the app. */
function registerLinks(): void {
  const runtime = appImage();
  if (runtime) {
    // Added before: the entry follows the AppImage when its file was moved, renamed or replaced.
    if (menuState(runtime) === 'ours') {
      try {
        addToMenu(runtime);
      } catch {
        // The app works without it.
      }
    }
  } else if (process.defaultApp && process.argv[1])
    app.setAsDefaultProtocolClient(LINK_SCHEME, process.execPath, [path.resolve(process.argv[1])]);
  else app.setAsDefaultProtocolClient(LINK_SCHEME);
}

if (firstInstance) {
  registerLinks();
  app.on('window-all-closed', () => app.quit());
  main().catch((e: unknown) => {
    dialog.showErrorBox('Agenteca', e instanceof Error ? (e.stack ?? e.message) : String(e));
    app.exit(1);
  });
} else {
  // `quit` before the app is ready does nothing: without `exit`, a second launch would stay hidden.
  app.exit(0);
}
