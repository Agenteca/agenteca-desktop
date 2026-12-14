import path from 'node:path';
import type { InstalledPackageData, SearchResultData } from '@agenteca/cli/client';
import { t } from './l10n';
import type { ContextState, FromWebview, PanelState, SidebarState, ToolId, ToWebview } from './protocol';
import { type AhubService, type ChangeKind, UserError } from './service';
import type { Settings } from './settings';
import { catalogCards, installedCards, packageView, planView, updateCards, usages } from './view-model';

/** What the controller asks of the desktop: dialogs, links, and whether Git is there. */
export interface DesktopUi {
  /** Opens an https link in the browser of the system. */
  openExternal(url: string): void;
  /** Asks for a folder; undefined when the user cancels. */
  chooseFolder(): Promise<string | undefined>;
  /** Shows a message with buttons; resolves to the index of the button chosen. */
  notify(message: string, buttons: string[]): Promise<number>;
  /** Whether the `git` command can be run. */
  hasGit(): Promise<boolean>;
}

const ALL = '*';
const GIT_URL = 'https://git-scm.com/downloads';
const placeOf = (folder: string) => ({ path: folder, name: path.basename(folder) || folder });

/**
 * Everything the window shows, kept in the main process: the list (catalog, installed packages,
 * updates) and the open package with its plan. A change is applied only after the user approves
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
    installed: [],
    updates: [],
    warnings: [],
  };
  private panel: PanelState | null = null;
  private open: { ref: string; webUrl?: string } | undefined;
  private kind: ChangeKind = 'add';
  private tools: ToolId[] | undefined;
  private overwrite: string[] = [];
  private gitMissing = false;
  private results: SearchResultData[] = [];
  private installedData: InstalledPackageData[] = [];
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
    this.sidebar = { ...this.sidebar, loading: true };
    this.post({ type: 'sidebar', state: this.sidebar });
    const failure = (e: unknown) => {
      if (e instanceof UserError && (e.code === 'NO_PROJECT' || e.code === 'NOT_FOUND')) return undefined;
      return e instanceof Error ? e.message : String(e);
    };
    let error: string | undefined;
    const [installed, outdated, found] = await Promise.all([
      this.service.installed().catch((e: unknown) => ((error ??= failure(e)), [])),
      this.service.outdated().catch((e: unknown) => ((error ??= failure(e)), [])),
      this.service.search(this.sidebar.query).catch((e: unknown) => ((error ??= failure(e)), undefined)),
    ]);
    if (id !== this.loadId) return;
    this.installedData = installed;
    this.results = found?.results ?? [];
    const foundUsages = usages(this.results);
    const usage = foundUsages.some((u) => u.tag === this.sidebar.usage) ? this.sidebar.usage : undefined;
    this.sidebar = {
      ...this.sidebar,
      usages: foundUsages,
      usage,
      loading: false,
      error,
      installed: installedCards(installed),
      updates: updateCards(outdated),
      catalog: [],
      warnings: found?.failures.map((f) => `${f.registry}: ${f.message}`) ?? [],
    };
    if (!error) delete this.sidebar.error;
    this.sidebar.catalog = this.filtered();
    this.post({ type: 'sidebar', state: this.sidebar });
  }

  private card(ref: string) {
    return [...this.sidebar.catalog, ...this.sidebar.installed, ...this.sidebar.updates].find(
      (c) => c.ref === ref,
    );
  }

  // --- Open package ----------------------------------------------------------

  /** Shows a package; with `action`, computes its plan at once. */
  async openPackage(ref: string, action?: 'install' | 'update' | 'remove'): Promise<void> {
    const card = this.card(ref);
    const id = ++this.panelId;
    this.open = { ref, ...(card?.webUrl ? { webUrl: card.webUrl } : {}) };
    this.tools = undefined;
    this.overwrite = [];
    this.panel = { title: card?.name ?? ref, busy: t('Reading the package…') };
    this.post({ type: 'panel', state: this.panel });
    try {
      const [info, installed] = await Promise.all([
        this.service.info(ref),
        this.service.installed().catch(() => []),
      ]);
      if (id !== this.panelId) return;
      const isInstalled = installed.some((p) => p.direct && p.name === info.name);
      this.setPanel({
        pkg: packageView(info, ref, isInstalled, this.open.webUrl),
        busy: undefined,
        error: undefined,
      });
    } catch (e) {
      if (id !== this.panelId) return;
      this.setPanel({ busy: undefined, error: e instanceof Error ? e.message : String(e) });
      return;
    }
    if (action) await this.start(action);
  }

  async updateAll(): Promise<void> {
    ++this.panelId;
    this.open = { ref: ALL };
    this.tools = undefined;
    this.overwrite = [];
    this.panel = { title: t('Update all packages') };
    await this.start('update');
  }

  private packages(): string[] {
    return !this.open || this.open.ref === ALL ? [] : [this.open.ref];
  }

  async start(action: 'install' | 'update' | 'remove', tools?: ToolId[]): Promise<void> {
    if (!this.panel) return;
    const id = this.panelId;
    this.kind = action === 'install' ? 'add' : action;
    if (tools) this.tools = tools;
    this.setPanel({
      busy: t('Computing the plan of {0}…', [this.panel.title]),
      error: undefined,
      done: undefined,
      chooseTools: undefined,
    });
    try {
      const plan = await this.service.plan(this.kind, this.packages(), this.tools, this.overwrite);
      if (id !== this.panelId) return;
      this.setPanel({ busy: undefined, plan: planView(this.kind, plan) });
    } catch (e) {
      if (id !== this.panelId) return;
      if (e instanceof UserError && e.code === 'NO_TARGET')
        this.setPanel({ busy: undefined, chooseTools: true, plan: undefined });
      else this.setPanel({ busy: undefined, error: e instanceof Error ? e.message : String(e) });
    }
  }

  private async apply(planHash: string): Promise<void> {
    const panel = this.panel;
    if (!panel?.plan || panel.plan.planHash !== planHash || panel.plan.scan.blocked) return;
    const id = this.panelId;
    this.setPanel({ busy: t('{0}…', [panel.title]) });
    try {
      const done = await this.service.apply(this.kind, this.packages(), planHash, this.tools, this.overwrite);
      this.overwrite = [];
      if (id === this.panelId) {
        const message = t('{0} file(s) written, {1} removed.', [
          done.result?.written.length ?? 0,
          done.result?.removed.length ?? 0,
        ]);
        this.setPanel({
          busy: undefined,
          plan: undefined,
          done: message,
          ...(panel.pkg ? { pkg: { ...panel.pkg, installed: this.kind !== 'remove' } } : {}),
        });
      }
      // Shown once by ahub: what install counts send, with a way to turn them off at once.
      for (const notice of done.notices) {
        const choice = await this.ui.notify(notice, [t('OK'), t('Turn off')]);
        if (choice === 1) await this.service.setInstallCount(false).catch(() => undefined);
      }
      await this.load();
    } catch (e) {
      if (id === this.panelId)
        this.setPanel({ busy: undefined, error: e instanceof Error ? e.message : String(e) });
    }
  }

  // --- Where packages go -------------------------------------------------------

  private async changePlace(): Promise<void> {
    ++this.panelId;
    this.panel = null;
    this.open = undefined;
    this.post({ type: 'context', state: this.context() });
    this.post({ type: 'panel', state: null });
    await this.load();
  }

  // --- Messages of the window ------------------------------------------------

  /** Looks once for Git, needed to install packages. */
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
      case 'act':
        await this.openPackage(m.ref, m.action);
        return;
      case 'updateAll':
        await this.updateAll();
        return;
      case 'close':
        ++this.panelId;
        this.panel = null;
        this.open = undefined;
        this.post({ type: 'panel', state: null });
        return;
      case 'openWeb':
        if (/^https:\/\//.test(m.url)) this.ui.openExternal(m.url);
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
