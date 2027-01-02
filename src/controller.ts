import path from 'node:path';
import type {
  InfoData,
  InstalledPackageData,
  PackData,
  SearchResultData,
  SkillsData,
} from '@agenteca/cli/client';
import { plural, t } from './l10n';
import type { Link } from './deeplink';
import type {
  ChatApp,
  AccountView,
  ContextState,
  FromWebview,
  PanelState,
  SelectionView,
  SidebarState,
  ToolId,
  ToWebview,
} from './protocol';
import { type AhubService, type ChangeKind, type CopySource, UserError } from './service';
import { type Asked, called } from './plain';
import { LockWatch } from './lock-watch';
import type { Settings } from './settings';
import { Watch } from './watch';
import {
  accountView,
  alertOf,
  catalogCards,
  catalogIdentity,
  catalogRef,
  checkView,
  codePlace,
  installedAs,
  copyView,
  installedCards,
  limitLines,
  unreachable,
  packCards,
  packChoices,
  packageView,
  planView,
  putFirst,
  selectionView,
  shareView,
  titlesOf,
  updateCards,
  usages,
} from './view-model';

/** What the controller asks of the desktop: dialogs, links, and whether Git is there. */
export interface DesktopUi {
  /** Opens an https link in the browser of the system. */
  openExternal(url: string): void;
  /** Asks for a folder; undefined when the user cancels. */
  chooseFolder(): Promise<string | undefined>;
  /** Puts a text in the clipboard. */
  copyText(text: string): void;
  /** Shows a message with buttons; resolves to the index of the button chosen. */
  notify(message: string, buttons: string[]): Promise<number>;
  /** Whether the `git` command can be run. */
  hasGit(): Promise<boolean>;
  /** Whether the Claude app is on this computer. */
  hasClaude(): boolean;
  /** Downloads the file of a skill and opens it with the Claude app, which asks before it adds it. */
  openInClaude(name: string, href: string): Promise<void>;
}

const ALL = '*';
type Action = 'install' | 'update' | 'remove' | 'copy';
const GIT_URL = 'https://git-scm.com/downloads';
const placeOf = (folder: string) => ({ path: folder, name: path.basename(folder) || folder });

/**
 * Everything the window shows, kept in the main process: the list (catalog, installed extensions,
 * updates) and, on the right, an extension, a selection of several or a copy of skills, with its plan. A change is applied only after the user approves
 * that exact plan (planHash).
 */
export class Controller {
  private sidebar: SidebarState = {
    tab: 'catalog',
    query: '',
    tools: [],
    usages: [],
    loading: true,
    catalog: [],
    packs: [],
    installed: [],
    updates: [],
    warnings: [],
    limits: [],
  };
  private panel: PanelState | null = null;
  /** The page that is open; `identity` is what the project calls the extension, whatever its catalog calls it. */
  private open:
    { ref: string; webUrl?: string; identity?: string; chatApps?: InfoData['chatApps'] } | undefined;
  private kind: ChangeKind | 'copy' = 'add';
  /** The extensions of a link, or the installed ones to share; `ticks` are the user's choices. */
  private selection:
    { mode: 'install' | 'share'; refs: string[]; ticks: Map<string, boolean>; pack?: PackData } | undefined;
  /** Skills found for a copy between tools, and the user's choices. */
  private copy: { data: SkillsData; from?: ToolId; to?: ToolId[]; unticked: Set<string> } | undefined;
  private tools: ToolId[] | undefined;
  private overwrite: string[] = [];
  private gitMissing = false;
  private results: SearchResultData[] = [];
  /** The whole catalog, read at the start: descriptions and pages of the installed extensions. */
  private directory: SearchResultData[] = [];
  private installedData: InstalledPackageData[] = [];
  /** A sign-in under way: the code shown to the user, and the wait for their agreement. */
  private signing: { server?: string; code?: AccountView['code']; wait: AbortController } | undefined;
  /** The extension of a private space that was asked for before signing in. */
  private wanted: string | undefined;
  /** The site of a company to sign in to: typed by the user, or given by a link (`asked`). */
  private site: { server: string; asked?: true } | undefined;
  /** A plan is being applied: what changes on the disk comes from here, and the lists are read afterwards. */
  private applying = false;
  private readonly lock = new LockWatch(() => void this.changedElsewhere());
  /** Something changed elsewhere while the page was busy, or showed a plan: it follows once it is free. */
  private behind = false;
  private followId = 0;
  private readonly watch = new Watch(
    async () => alertOf(checkView(await this.service.check())),
    (alert) => {
      this.sidebar = { ...this.sidebar, alert };
      this.post({ type: 'sidebar', state: this.sidebar });
    },
  );
  private loadId = 0;
  private panelId = 0;

  constructor(
    private readonly service: AhubService,
    private readonly settings: Settings,
    private readonly ui: DesktopUi,
    private readonly post: (message: ToWebview) => void,
  ) {}

  // --- State sent to the window ------------------------------------------------

  private context(): ContextState {
    const s = this.settings.get();
    return {
      scope: s.scope,
      ...(s.scope === 'project' && s.project ? { project: placeOf(s.project) } : {}),
      recents: s.recents.map(placeOf),
      gitMissing: this.gitMissing,
    };
  }

  private postAll(): void {
    this.post({ type: 'context', state: this.context() });
    this.post({ type: 'sidebar', state: this.sidebar });
    this.post({ type: 'panel', state: this.panel });
  }

  private setPanel(changes: Partial<PanelState>): void {
    if (!this.panel) return;
    const next: PanelState = { ...this.panel, ...changes };
    for (const [k, v] of Object.entries(changes))
      if (v === undefined) delete (next as unknown as Record<string, unknown>)[k];
    this.panel = next;
    this.post({ type: 'panel', state: this.panel });
    if (this.behind && !this.applying && !next.plan && !next.busy) void this.follow();
  }

  // --- List ----------------------------------------------------------------

  private filtered() {
    const { tools, usage } = this.sidebar;
    const visible = this.results.filter(
      (r) =>
        (tools.length === 0 || r.tools?.some((x) => (tools as string[]).includes(x))) &&
        (!usage || r.tags?.includes(usage)),
    );
    return catalogCards(visible, this.installedData);
  }

  async load(): Promise<void> {
    const id = ++this.loadId;
    if (this.lock.reading(this.service.lockFile())) void this.follow();
    this.sidebar = { ...this.sidebar, loading: true };
    this.post({ type: 'sidebar', state: this.sidebar });
    const failure = (e: unknown) => {
      if (e instanceof UserError && (e.code === 'NO_PROJECT' || e.code === 'NOT_FOUND')) return undefined;
      return e instanceof Error ? e.message : String(e);
    };
    let error: string | undefined;
    const { query } = this.sidebar;
    const [installed, outdated, found, packs, whole, everyday] = await Promise.all([
      this.service.installed().catch((e: unknown) => ((error ??= failure(e)), [])),
      this.service.outdated().catch((e: unknown) => ((error ??= failure(e)), [])),
      this.service.search(query).catch((e: unknown) => ((error ??= failure(e)), undefined)),
      // Without the packs, the rest of the window works: the search says when the catalog is unreachable.
      this.service.packs().catch(() => []),
      // A search typed before the first list came: the installed ones need it for their clear names.
      query && this.directory.length === 0 ? this.service.search('').catch(() => undefined) : undefined,
      // What everybody has to do comes first when nothing is searched; without it, the order of the catalog.
      query ? undefined : this.service.pack('everyday-life@agenteca').catch(() => undefined),
    ]);
    if (id !== this.loadId) return;
    this.installedData = installed;
    this.results = putFirst(found?.results ?? [], everyday?.packages?.map((p) => p.name) ?? []);
    this.directory = (query ? whole : found)?.results ?? this.directory;
    const foundUsages = usages(this.results);
    const usage = foundUsages.some((u) => u.tag === this.sidebar.usage) ? this.sidebar.usage : undefined;
    const offline = unreachable(found);
    this.sidebar = {
      ...this.sidebar,
      usages: foundUsages,
      usage,
      loading: false,
      error,
      packs: packCards(packs),
      installed: installedCards(installed, this.directory),
      updates: updateCards(outdated, this.directory),
      catalog: [],
      unreachable: offline,
      warnings: [
        ...(found?.unread ?? []),
        ...((!offline && found?.failures.map((f) => `${f.registry}: ${f.message}`)) || []),
      ],
      limits: limitLines(found?.limits, found?.hidden),
    };
    if (!error) delete this.sidebar.error;
    this.sidebar.catalog = this.filtered();
    this.post({ type: 'sidebar', state: this.sidebar });
    const { scope, project } = this.settings.get();
    void this.watch.follow(scope === 'project' ? project : undefined, installed);
  }

  /** Extensions were installed or removed elsewhere: the lists are read again, and the page follows. */
  async changedElsewhere(): Promise<void> {
    if (!this.applying) await Promise.all([this.follow(), this.load()]);
  }

  /** What is installed changed elsewhere: only what the page says of it is read again. */
  private async follow(): Promise<void> {
    if (this.applying || !this.panel) return;
    // A plan on the screen stays there: ahub refuses it if it no longer holds.
    const held = () => this.panel?.plan !== undefined || this.panel?.busy !== undefined;
    this.behind = held();
    if (this.behind) return;
    const id = this.panelId;
    const turn = ++this.followId;
    const installed = await this.service.installed().catch(() => undefined);
    if (!installed || turn !== this.followId || id !== this.panelId || !this.panel || this.applying) return;
    this.behind = held();
    if (this.behind) return;
    this.installedData = installed;
    // “… is installed”, said of an earlier change, may have become false.
    const done = undefined;
    if (this.panel.check) await this.check();
    else if (this.selection) this.setPanel({ selection: this.selected(), done });
    else if (this.copy) {
      this.setPanel({ done });
      await this.readSkills(id);
    } else if (this.open && this.panel.pkg) {
      const there = installedAs(installed, this.open.identity ?? '', this.open.ref);
      this.open.identity = there?.identity ?? this.open.identity;
      this.setPanel({ pkg: { ...this.panel.pkg, installed: there !== undefined }, done });
    }
  }

  /** What is installed, for a page that opens. It may be the first to see a change: the lists follow it. */
  private async nowInstalled(): Promise<InstalledPackageData[]> {
    if (this.lock.reading(this.service.lockFile())) void this.load();
    return this.service.installed().catch(() => []);
  }

  /** Stops what goes on by itself, when the app closes. */
  close(): void {
    this.cancelSignIn();
    this.lock.stop();
  }

  private card(ref: string) {
    return [...this.sidebar.catalog, ...this.sidebar.installed, ...this.sidebar.updates].find(
      (c) => c.ref === ref,
    );
  }

  /** Forgets what the right side was showing, and gives a number to what comes next. */
  private leave(): number {
    this.open = undefined;
    this.selection = undefined;
    this.copy = undefined;
    this.tools = undefined;
    this.overwrite = [];
    this.behind = false;
    return ++this.panelId;
  }

  // --- Open extension --------------------------------------------------------

  /** Shows an extension; with `action`, computes its plan at once. */
  async openPackage(ref: string, action?: 'install' | 'update' | 'remove'): Promise<void> {
    const card = this.card(ref);
    // An installed extension of the catalog: its page has the description and the examples there.
    const entry = this.directory.find((r) => catalogIdentity(r.source) === ref.toLowerCase());
    const webUrl = card?.webUrl ?? entry?.webUrl;
    const id = this.leave();
    this.open = { ref, ...(webUrl ? { webUrl } : {}) };
    this.panel = {
      title: card?.title ?? card?.name ?? ref.replace(/@[^@]*$/, ''),
      busy: t('Reading the extension…'),
    };
    this.post({ type: 'panel', state: this.panel });
    try {
      const [info, installed] = await Promise.all([
        this.service.info(entry ? catalogRef(entry) : ref),
        this.nowInstalled(),
      ]);
      if (id !== this.panelId) return;
      const there = installedAs(installed, info.identity, ref);
      this.open.identity = there?.identity ?? info.identity;
      this.open.chatApps = info.chatApps;
      this.setPanel({
        pkg: packageView(info, ref, there !== undefined, this.open.webUrl),
        busy: undefined,
        error: undefined,
      });
    } catch (e) {
      if (id !== this.panelId) return;
      this.fail(e);
      // A sign-in comes first. Otherwise the plan says by itself what stands in the way, as in the editors.
      if (e instanceof UserError && e.code === 'AUTH_REQUIRED') return;
    }
    if (action) await this.start(action);
  }

  /**
   * To an application that keeps its skills itself. Claude on this computer opens the file and asks
   * before it adds it. Otherwise, the page of the site has the file and says where to click.
   */
  private async addToChat(app: ChatApp, skill?: string): Promise<void> {
    const pkg = this.panel?.pkg;
    const files = this.open?.chatApps?.find((c) => c.app === app)?.skills;
    if (!pkg || !files?.length || this.panel?.busy) return;
    if (app !== 'claude-app' || !this.ui.hasClaude()) {
      if (pkg.webUrl) this.ui.openExternal(`${pkg.webUrl}#install-${app}`);
      return;
    }
    const before = this.panel?.chat ?? files.map(({ name }) => ({ name, opened: false }));
    const file = files.length === 1 ? files[0] : files.find((f) => f.name === skill);
    if (!file) {
      this.setPanel({ chat: before, done: undefined, error: undefined });
      return;
    }
    const id = this.panelId;
    this.setPanel({ busy: t('Preparing the file for Claude…'), done: undefined, error: undefined });
    try {
      await this.ui.openInClaude(file.name, file.href);
      if (id !== this.panelId) return;
      this.setPanel({
        busy: undefined,
        done: t('Claude opens with “{0}”. Look at what it shows, then add it there.', [file.name]),
        ...(files.length > 1
          ? { chat: before.map((s) => (s.name === file.name ? { ...s, opened: true } : s)) }
          : {}),
      });
    } catch {
      if (id !== this.panelId) return;
      this.setPanel({
        busy: undefined,
        error: t(
          'The file could not be opened with Claude. The page of the extension says how to add it yourself.',
        ),
      });
    }
  }

  async updateAll(): Promise<void> {
    this.leave();
    this.open = { ref: ALL };
    this.panel = { title: t('Update all extensions') };
    await this.start('update');
  }

  // --- Several extensions at once ----------------------------------------------

  private selected(): SelectionView | undefined {
    if (!this.selection) return undefined;
    const { mode, refs, ticks, pack } = this.selection;
    if (pack)
      return {
        ...selectionView(refs, pack.packages ?? [], this.installedData, ticks),
        mode: 'pack',
        ...(pack.description ? { description: pack.description } : {}),
        ...(pack.webUrl ? { webUrl: pack.webUrl } : {}),
      };
    return mode === 'install'
      ? selectionView(refs, this.directory, this.installedData, ticks)
      : shareView(
          this.installedData,
          this.directory,
          new Set([...ticks].filter(([, on]) => !on).map(([ref]) => ref)),
        );
  }

  /** What a link of the site asks for: one extension, or several to install with one plan. */
  async openLinked({ packages: refs, pack, server }: Link): Promise<void> {
    if (refs.length === 0) return;
    if (server && !(await this.signedInAt(server))) {
      this.cancelSignIn();
      this.wanted = refs[0];
      this.site = { server, asked: true };
      return this.openSettings();
    }
    if (pack) return this.openPack(pack, refs);
    if (refs.length === 1) return this.openPackage(refs[0]!);
    const id = this.leave();
    this.selection = { mode: 'install', refs, ticks: new Map() };
    this.panel = { title: t('Extensions to install'), busy: t('Reading the catalog…') };
    this.post({ type: 'panel', state: this.panel });
    await this.readDirectory(id);
  }

  /**
   * Shows a pack: what it offers, to install with one plan. `wanted`: what the user already ticked on
   * the site, in place of what the pack ticks by itself.
   */
  async openPack(ref: string, wanted?: string[]): Promise<void> {
    const id = this.leave();
    const card = this.sidebar.packs.find((p) => p.ref === ref);
    this.panel = { title: card?.title ?? ref, busy: t('Reading the catalog…') };
    this.post({ type: 'panel', state: this.panel });
    try {
      const [pack, installed] = await Promise.all([this.service.pack(ref), this.nowInstalled()]);
      if (id !== this.panelId) return;
      const packages = pack ? packChoices(pack) : [];
      const refs = packages.map(catalogRef);
      // The pack changed since the link was made: its extensions are still shown, as any selection.
      if (wanted?.some((r) => !refs.includes(r))) return await this.openLinked({ packages: wanted });
      if (!pack) return;
      this.installedData = installed;
      const ticks = new Map(wanted && refs.map((r) => [r, wanted.includes(r)] as const));
      this.selection = { mode: 'install', refs, ticks, pack: { ...pack, packages } };
      this.setPanel({ busy: undefined, title: pack.title, selection: this.selected() });
    } catch (e) {
      if (id !== this.panelId) return;
      if (wanted) await this.openLinked({ packages: wanted });
      else this.fail(e);
    }
  }

  /** Shows the selection once the whole catalog and the installed extensions are known. */
  private async readDirectory(id: number): Promise<void> {
    try {
      const [found, installed] = await Promise.all([this.service.search(''), this.nowInstalled()]);
      if (id !== this.panelId) return;
      this.directory = found.results;
      this.installedData = installed;
      this.setPanel({ busy: undefined, selection: this.selected() });
    } catch (e) {
      if (id === this.panelId) this.fail(e);
    }
  }

  /** The installed extensions, as a link that installs them somewhere else. */
  async share(): Promise<void> {
    const id = this.leave();
    this.selection = { mode: 'share', refs: [], ticks: new Map() };
    this.panel = { title: t('Share my extensions'), busy: t('Reading the catalog…') };
    this.post({ type: 'panel', state: this.panel });
    await this.readDirectory(id);
  }

  /** Looks again at what is installed: known traps, files changed or gone, extensions that the catalog withdrew. */
  async check(): Promise<void> {
    const id = this.leave();
    this.panel = { title: t('Check my extensions'), busy: t('Checking your extensions…') };
    this.post({ type: 'panel', state: this.panel });
    try {
      const check = checkView(await this.service.check(), this.directory);
      this.watch.tell(alertOf(check));
      if (id === this.panelId) this.setPanel({ busy: undefined, check });
    } catch (e) {
      if (id === this.panelId) this.fail(e);
    }
  }

  // --- Account and private spaces ----------------------------------------------

  /** The account and its private spaces. `ask`: every server signed in to is asked, not only the known ones. */
  async openSettings(ask = false): Promise<void> {
    const id = this.leave();
    this.panel = { title: t('Settings'), busy: ask ? t('Looking for your private spaces…') : t('Loading…') };
    this.post({ type: 'panel', state: this.panel });
    try {
      const account = accountView(await this.service.spaces(ask));
      if (id !== this.panelId) return;
      const code = this.signing?.code;
      this.setPanel({ busy: undefined, account: { ...account, ...(code ? { code } : {}), ...this.site } });
    } catch (e) {
      if (id === this.panelId) this.fail(e);
    }
  }

  private async signedInAt(server: string): Promise<boolean> {
    const address = (url: string) => url.replace(/\/+$/, '').toLowerCase();
    const known = await this.service.spaces().catch(() => undefined);
    return known?.accounts.some((a) => !a.expired && address(a.url) === address(server)) ?? false;
  }

  /**
   * Shows a code to enter on GitHub, or on the site of a company (`server`), then waits for the user,
   * whatever they look at meanwhile. `work`: with a Google or Microsoft account of their company.
   */
  async signIn(server?: string, work = false): Promise<void> {
    const { wanted, site } = this;
    // Asked from an extension that could not be read: where the sign-in has ended, if there is such a site.
    if (server === undefined && this.panel?.signIn)
      server = (await this.service.spaces().catch(() => undefined))?.accounts.find((a) => a.expired)?.url;
    this.cancelSignIn();
    this.wanted = wanted;
    if (server !== undefined) this.site = site?.server === server ? site : { server };
    const signing: NonNullable<Controller['signing']> = { server, wait: new AbortController() };
    this.signing = signing;
    const { signal } = signing.wait;
    await this.openSettings();
    const id = this.panelId;
    if (this.panel?.account) this.setPanel({ busy: t('Loading…') });
    try {
      const code = await this.service.beginLogin(server, work);
      if (signal.aborted) return;
      const url = code.verificationUri;
      const { workToo } = code;
      signing.code = { text: code.userCode, url, place: codePlace(url), ...(workToo ? { workToo } : {}) };
      if (this.panel?.account)
        this.setPanel({ busy: undefined, account: { ...this.panel.account, code: signing.code } });
      await this.service.finishLogin(signal, code.server);
      if (signal.aborted) return;
      this.signing = undefined;
      this.site = undefined;
      this.wanted = undefined;
      const here = this.panel?.account !== undefined;
      await this.load();
      if (!here || !this.panel?.account) return;
      if (wanted) await this.openPackage(wanted);
      else await this.openSettings();
    } catch (e) {
      if (signal.aborted) return;
      this.signing = undefined;
      if (this.panel?.account) {
        const { code: _code, ...account } = this.panel.account;
        const refused = e instanceof UserError && e.code === 'AUTH_REQUIRED';
        this.setPanel({
          busy: undefined,
          account,
          error: refused
            ? t('The sign-in was refused, or the code expired. Choose “Sign in” to try again.')
            : e instanceof Error
              ? e.message
              : String(e),
        });
      } else if (id === this.panelId) this.fail(e);
    }
  }

  /** Stops waiting for the user. */
  cancelSignIn(): void {
    this.signing?.wait.abort();
    this.signing = undefined;
    this.wanted = undefined;
    this.site = undefined;
  }

  private async signOut(registry?: string): Promise<void> {
    try {
      await this.service.logout(registry);
      await this.openSettings();
      await this.load();
    } catch (e) {
      this.fail(e);
    }
  }

  // --- Copy of skills between tools --------------------------------------------

  async copySkills(): Promise<void> {
    const id = this.leave();
    this.panel = { title: t('Copy skills to another tool'), busy: t('Looking for your skills…') };
    this.post({ type: 'panel', state: this.panel });
    await this.readSkills(id);
  }

  private async readSkills(id: number): Promise<void> {
    try {
      const data = await this.service.skills();
      if (id !== this.panelId) return;
      this.copy = { ...(this.copy ?? { unticked: new Set<string>() }), data };
      this.setPanel({ busy: undefined, ...this.copyState() });
    } catch (e) {
      if (id === this.panelId) this.fail(e);
    }
  }

  private copyState(): Partial<PanelState> {
    const copy = this.copy && copyView(this.copy.data, this.copy);
    return copy
      ? { copy }
      : { copy: undefined, error: t('No skill was found in the folders of your tools.') };
  }

  /** The user ticks or unticks a line; a plan already shown no longer matches the choice. */
  private toggle(ref: string): void {
    if (this.selection) {
      const item = this.panel?.selection?.items.find((i) => i.ref === ref);
      if (!item || (item.note && !item.checked)) return;
      this.selection.ticks.set(ref, !item.checked);
      this.setPanel({ selection: this.selected(), plan: undefined, done: undefined });
    } else if (this.copy) {
      if (!this.copy.unticked.delete(ref)) this.copy.unticked.add(ref);
      this.setPanel({ ...this.copyState(), plan: undefined, done: undefined });
    }
  }

  private copySource(): CopySource | undefined {
    const copy = this.panel?.copy;
    if (!copy) return undefined;
    const skills = copy.items.filter((i) => i.checked).map((i) => i.name);
    return copy.to.length > 0 && skills.length > 0 ? { from: copy.from, to: copy.to, skills } : undefined;
  }

  // --- Plan ----------------------------------------------------------------

  private fail(e: unknown): void {
    const signIn = e instanceof UserError && e.code === 'AUTH_REQUIRED';
    // Shown again once signed in.
    if (signIn && this.open && this.open.ref !== ALL) this.wanted = this.open.ref;
    this.setPanel({
      busy: undefined,
      error: signIn
        ? t('This comes from a private space: sign in with an account that is in this space.')
        : e instanceof Error
          ? e.message
          : String(e),
      signIn: signIn || undefined,
    });
  }

  private packages(): string[] {
    if (this.selection) return this.panel?.selection?.items.filter((i) => i.checked).map((i) => i.ref) ?? [];
    if (!this.open || this.open.ref === ALL) return [];
    return [this.kind === 'add' ? this.open.ref : (this.open.identity ?? this.open.ref)];
  }

  /** The pack that says how its extensions are installed, when they come from one. */
  private pack(): string | undefined {
    const pack = this.selection?.pack;
    return pack?.packages?.some((p) => p.choice) ? `${pack.name}@${pack.registry}` : undefined;
  }

  /** What the plan is about: the open extension, or what is ticked. */
  private asked(): Asked[] {
    if (this.panel?.pkg) return [this.panel.pkg];
    // Its page could not be read: only its name is known.
    if (this.open && this.open.ref !== ALL) return [{ name: this.panel?.title ?? this.open.ref }];
    const items: Array<Asked & { checked: boolean }> =
      this.panel?.selection?.items ?? this.panel?.copy?.items ?? [];
    return items.filter((i) => i.checked);
  }

  async start(action: Action, tools?: ToolId[]): Promise<void> {
    if (!this.panel) return;
    const id = this.panelId;
    const source = this.copySource();
    if (action === 'copy' ? !source : this.selection && this.packages().length === 0) return;
    this.kind = action === 'install' ? 'add' : action;
    if (tools) this.tools = tools;
    this.setPanel({
      busy: t('Looking at what will change…'),
      error: undefined,
      done: undefined,
      chooseTools: undefined,
    });
    try {
      const plan =
        this.kind === 'copy'
          ? await this.service.planCopy(source!, this.overwrite)
          : await this.service.plan(this.kind, this.packages(), this.tools, this.overwrite, this.pack());
      if (id !== this.panelId) return;
      this.setPanel({
        busy: undefined,
        plan: planView(this.kind, plan, {
          installed: this.installedData,
          asked: this.asked(),
          titleOf: titlesOf(this.directory),
        }),
      });
    } catch (e) {
      if (e instanceof UserError) void this.explain(e.notices);
      if (id !== this.panelId) return;
      if (e instanceof UserError && e.code === 'NO_TARGET')
        this.setPanel({ busy: undefined, chooseTools: true, plan: undefined });
      else this.fail(e);
    }
  }

  /** What to tell once a plan is applied: what is ready, and what to do now. */
  private doneMessage(asked: Asked[]): string {
    const one = asked.length === 1 ? called(asked[0]!) : this.panel?.title;
    if (this.kind === 'remove') return t('{0} is removed.', [one ?? '']);
    const ready =
      this.kind === 'update'
        ? this.open?.ref === ALL
          ? t('Your extensions are up to date.')
          : t('{0} is up to date.', [one ?? ''])
        : this.kind === 'copy'
          ? plural(asked.length, '{0} skill copied.|{0} skills copied.')
          : asked.length === 1
            ? t('{0} is installed.', [one ?? ''])
            : plural(asked.length, '{0} extension installed.|{0} extensions installed.');
    return `${ready} ${t('Open a new conversation with your assistant to use it.')}`;
  }

  private async apply(planHash: string): Promise<void> {
    const panel = this.panel;
    if (!panel?.plan || panel.plan.planHash !== planHash || panel.plan.scan.blocked) return;
    const id = this.panelId;
    const source = this.copySource();
    if (this.kind === 'copy' && !source) return;
    const asked = this.asked();
    this.setPanel({ busy: t('Working…') });
    this.applying = true;
    try {
      const done =
        this.kind === 'copy'
          ? await this.service.applyCopy(source!, planHash, this.overwrite)
          : await this.service.apply(
              this.kind,
              this.packages(),
              planHash,
              this.tools,
              this.overwrite,
              this.pack(),
            );
      this.overwrite = [];
      this.behind = false;
      if (id === this.panelId)
        this.setPanel({
          busy: undefined,
          plan: undefined,
          done: this.doneMessage(asked),
          ...(panel.pkg ? { pkg: { ...panel.pkg, installed: this.kind !== 'remove' } } : {}),
        });
      await this.explain(done.notices);
      await this.load();
      if (id !== this.panelId) return;
      if (this.selection) this.setPanel({ selection: this.selected() });
      if (this.copy) await this.readSkills(id);
    } catch (e) {
      if (id === this.panelId) this.fail(e);
      if (e instanceof UserError) await this.explain(e.notices);
    } finally {
      this.applying = false;
    }
  }

  /** Said once by ahub, whether it installed or failed: what it counts, with a way to turn it off at once. */
  private async explain(notices: string[]): Promise<void> {
    for (const notice of notices) {
      const choice = await this.ui.notify(notice, [t('OK'), t('Turn off')]);
      if (choice === 1) await this.service.setInstallCount(false).catch(() => undefined);
    }
  }

  // --- Where extensions go -----------------------------------------------------

  private async changePlace(): Promise<void> {
    this.leave();
    this.panel = null;
    this.post({ type: 'context', state: this.context() });
    this.post({ type: 'panel', state: null });
    await this.load();
  }

  // --- Messages of the window ------------------------------------------------

  /** Looks once for Git, needed to install extensions. */
  async checkGit(): Promise<void> {
    this.gitMissing = !(await this.ui.hasGit());
  }

  async receive(m: FromWebview): Promise<void> {
    switch (m.type) {
      case 'ready':
        this.postAll();
        await this.load();
        return;
      case 'useUser':
        this.settings.update({ scope: 'user' });
        await this.changePlace();
        return;
      case 'useProject':
        if (!this.settings.get().recents.includes(m.path)) return;
        this.settings.useProject(m.path);
        await this.changePlace();
        return;
      case 'chooseProject': {
        const folder = await this.ui.chooseFolder();
        if (folder) {
          this.settings.useProject(folder);
          await this.changePlace();
        } else this.post({ type: 'context', state: this.context() });
        return;
      }
      case 'getGit':
        this.ui.openExternal(GIT_URL);
        return;
      case 'tab':
        this.sidebar = { ...this.sidebar, tab: m.tab };
        this.post({ type: 'sidebar', state: this.sidebar });
        return;
      case 'search':
        this.sidebar = { ...this.sidebar, query: m.query, tools: m.tools };
        await this.load();
        return;
      case 'refresh':
        await this.load();
        return;
      case 'usage':
        this.sidebar = { ...this.sidebar, usage: m.tag };
        this.sidebar = { ...this.sidebar, catalog: this.filtered() };
        this.post({ type: 'sidebar', state: this.sidebar });
        return;
      case 'open':
        await this.openPackage(m.ref);
        return;
      case 'openPack':
        await this.openPack(m.ref);
        return;
      case 'act':
        await this.openPackage(m.ref, m.action);
        return;
      case 'updateAll':
        await this.updateAll();
        return;
      case 'close':
        this.leave();
        this.panel = null;
        this.post({ type: 'panel', state: null });
        return;
      case 'openWeb':
        if (/^https:\/\//.test(m.url)) this.ui.openExternal(m.url);
        return;
      case 'toggle':
        this.toggle(m.ref);
        return;
      case 'share':
        await this.share();
        return;
      case 'check':
        await this.check();
        return;
      case 'copyLink': {
        const url = this.panel?.selection?.url;
        if (!url) return;
        this.ui.copyText(url);
        this.setPanel({ done: t('Link copied. Whoever opens it can read the list and install it.') });
        return;
      }
      case 'addToChat':
        await this.addToChat(m.app, m.skill);
        return;
      case 'copyExample': {
        const example = this.panel?.pkg?.examples[m.index];
        if (example) this.ui.copyText(example);
        return;
      }
      case 'copySkills':
        await this.copySkills();
        return;
      case 'settings':
        this.wanted = undefined;
        if (!this.signing) this.site = undefined;
        await this.openSettings();
        return;
      case 'signIn':
        await this.signIn(m.server?.trim());
        return;
      case 'workSignIn':
        if (this.signing) await this.signIn(this.signing.server, true);
        return;
      case 'cancelSignIn':
        this.cancelSignIn();
        await this.openSettings();
        return;
      case 'openGitHub': {
        const code = this.signing?.code;
        if (!code) return;
        this.ui.copyText(code.text);
        if (/^https:\/\//.test(code.url)) this.ui.openExternal(code.url);
        return;
      }
      case 'signOut':
        await this.signOut(m.registry);
        return;
      case 'readSpaces':
        await this.openSettings(true);
        // A space joined since has extensions to show, and may have a rule.
        await this.load();
        return;
      case 'copyTools':
        if (!this.copy) return;
        if (m.from !== this.panel?.copy?.from) this.copy.unticked.clear();
        this.copy = { ...this.copy, from: m.from, to: m.to };
        this.setPanel({ ...this.copyState(), plan: undefined, done: undefined });
        return;
      case 'plan':
        await this.start(m.action, m.tools);
        return;
      case 'apply':
        await this.apply(m.planHash);
        return;
      case 'overwrite':
        // Agreement to lose these files changes the plan: it is computed again, and that plan is shown.
        this.overwrite = this.panel?.plan?.conflicts ?? [];
        await this.start(this.kind === 'add' ? 'install' : this.kind);
        return;
      case 'cancel':
        this.overwrite = [];
        this.setPanel({ plan: undefined, chooseTools: undefined, error: undefined });
        return;
      default:
        return;
    }
  }
}
