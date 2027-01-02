import type {
  AuditData,
  AuditedPackageData,
  ChangeData,
  InfoData,
  InstalledPackageData,
  OutdatedPackageData,
  PackChoiceData,
  PackData,
  SearchResultData,
  SkillsData,
  SpaceData,
  SpaceLimitData,
  SpacesData,
} from '@agenteca/cli/client';
import { plural, t } from './l10n';
import {
  type Asked,
  changesView,
  type Content,
  joinNames,
  planSummary,
  safetyLines,
  type TitleOf,
  whatItAdds,
} from './plain';
import type {
  AccountView,
  Card,
  CheckView,
  CopyView,
  Line,
  PackCard,
  PackageView,
  PlanView,
  Run,
  SelectionView,
  SidebarState,
  ToolId,
  Usage,
} from './protocol';
import { asTools, toolLabel, TOOLS } from './tools';

/** Pure logic of the window, with no dependency on Electron: testable as is. */

/** True when the plan changes something (a package, a file or a configuration entry). */
export function hasChanges(plan: ChangeData): boolean {
  return (
    plan.removedPackages.length > 0 ||
    plan.packages.some((p) => p.change !== 'unchanged') ||
    plan.files.some((f) => f.action !== 'unchanged') ||
    plan.removals.some((r) => r.action !== 'missing') ||
    plan.configFiles.some((c) => c.action !== 'unchanged')
  );
}

const order = (id: ToolId): number => TOOLS.findIndex((x) => x.id === id);

/** Reference of an installed extension, as ahub takes it back. */
export const installedRef = (p: InstalledPackageData): string =>
  p.source === 'local' ? p.identity.replace(/^local:/, '') : p.identity;

export const versionLabel = (p: { resolvedTag?: string; version?: string; commit?: string }): string =>
  p.resolvedTag ?? p.version ?? (p.commit ? p.commit.slice(0, 7) : '');

/** What `ahub` takes to install a result of a search. */
export const catalogRef = (r: Pick<SearchResultData, 'name' | 'registry' | 'reference'>): string =>
  r.reference ?? `${r.name}@${r.registry}`;

/** Identity ahub gives to an extension once installed, from its source in a catalog. */
export function catalogIdentity(source: string): string {
  // An extension of a private space: its source is already its identity.
  if (source.startsWith('space:')) return source.toLowerCase();
  const bare = source
    .replace(/#.*$/, '')
    .replace(/^(https?|ssh):\/\/([^/@]*@)?/, '')
    .replace(/^git@([^/:]+):/, '$1/')
    .replace(/^([^/:]+):\d+\//, '$1/')
    // Followed by a folder, where a GitLab subgroup needs it to say where the repository ends.
    .replace(/\.git(?=\/|$)/, '')
    .toLowerCase();
  if (/^(\.{0,2}\/|~|[a-z]:)/.test(bare)) return `local:${bare}`;
  return /^[^/]*\.[^/]*\//.test(bare) ? bare : `github.com/${bare}`;
}

/**
 * The installed extension a page is about. Never by name alone: a catalog may call it otherwise
 * (`finance-operations` for `operations`), and two of them may have the same name.
 */
export const installedAs = (
  installed: InstalledPackageData[],
  identity: string,
  ref?: string,
): InstalledPackageData | undefined =>
  installed.find(
    (p) => p.direct && (p.identity.toLowerCase() === identity.toLowerCase() || installedRef(p) === ref),
  );

/** The catalog entry of each installed extension, by identity. */
const byIdentity = (catalog: SearchResultData[]): Map<string, SearchResultData> =>
  new Map(catalog.map((r) => [catalogIdentity(r.source), r]));

/** The clear names of the catalog, by identity of the extension. */
export function titlesOf(catalog: SearchResultData[]): TitleOf {
  const known = byIdentity(catalog);
  return (identity) => known.get(identity.toLowerCase())?.title;
}

const titled = (title: string | undefined): { title?: string } => (title ? { title } : {});

/** Installed extensions, with the name and the description of the catalog when it lists them. */
export function installedCards(packages: InstalledPackageData[], catalog: SearchResultData[] = []): Card[] {
  const known = byIdentity(catalog);
  return packages
    .filter((p) => p.direct)
    .map((p) => ({
      ref: installedRef(p),
      name: p.name,
      ...titled(known.get(p.identity.toLowerCase())?.title),
      description:
        known.get(p.identity.toLowerCase())?.description ??
        plural(p.files.length + p.mergedFiles.length, '{0} file|{0} files'),
      meta: versionLabel(p),
      tools: asTools(p.targets),
      action: 'remove' as const,
    }));
}

/** Address of a selection on the catalog site takes at most this many extensions. */
const SHARE_MAX = 30;

/**
 * The installed extensions as a selection to share: those the official catalog lists have a number
 * there, which is all its link holds. `unticked` are the references the user left out.
 */
export function shareView(
  packages: InstalledPackageData[],
  catalog: SearchResultData[],
  unticked: ReadonlySet<string>,
): SelectionView {
  const known = byIdentity(catalog);
  const items: SelectionView['items'] = [];
  const left: string[] = [];
  const ids: string[] = [];
  let site = '';
  for (const p of packages.filter((x) => x.direct)) {
    const entry = known.get(p.identity.toLowerCase());
    const page = /^(https:\/\/[^/]+)\/packages\/(\d+)$/.exec(entry?.webUrl ?? '');
    if (!entry || !page || (site && page[1] !== site)) {
      left.push(p.name);
      continue;
    }
    site = page[1]!;
    const ref = installedRef(p);
    const checked = !unticked.has(ref) && ids.length < SHARE_MAX;
    if (checked) ids.push(page[2]!);
    items.push({
      ref,
      name: p.name,
      ...titled(entry.title),
      description: entry.description ?? '',
      checked,
    });
  }
  return {
    mode: 'share',
    items,
    ...(ids.length > 0 ? { url: `${site}/selection?p=${ids.join('-')}` } : {}),
    ...(left.length > 0 ? { left } : {}),
  };
}

const SHOWN = 3;
const firstOf = (files: string[]): string =>
  files.length > SHOWN
    ? t('{0} and {1} more', [files.slice(0, SHOWN).join(', '), files.length - SHOWN])
    : files.join(', ');

function checkLines(p: AuditedPackageData): Line[] {
  const serious = p.findings.filter((f) => f.severity === 'critical');
  return [
    ...(p.withdrawn
      ? [
          {
            tone: 'danger' as const,
            text: t('The catalog withdrew it, and advises you to remove it.'),
          },
        ]
      : []),
    ...serious.slice(0, SHOWN).map((f) => ({
      tone: 'danger' as const,
      text: f.message,
      detail: f.line ? t('{0}, line {1}', [f.path, f.line]) : f.path,
      code: true,
    })),
    ...(p.missing.length > 0
      ? [
          {
            tone: 'warning' as const,
            text: t('Files are missing: it may no longer work.'),
            detail: firstOf(p.missing),
            code: true,
          },
        ]
      : []),
    ...(p.edited.length > 0
      ? [
          {
            tone: 'info' as const,
            text: t('Changed since it was installed. If it was not you, remove it and install it again.'),
            detail: firstOf(p.edited),
            code: true,
          },
        ]
      : []),
  ];
}

/** What looking again at the installed extensions found, the dangerous ones first. */
export function checkView(
  data: AuditData & { unread?: boolean },
  catalog: SearchResultData[] = [],
): CheckView {
  const titleOf = titlesOf(catalog);
  const dangerous = (p: AuditedPackageData): boolean => p.blocked || p.withdrawn !== undefined;
  const bad = data.packages.filter(dangerous);
  const said = [...bad, ...data.packages.filter((p) => !dangerous(p))]
    .map((p) => ({ p, lines: checkLines(p) }))
    .filter(({ lines }) => lines.length > 0);
  return {
    summary: [
      bad.length > 0
        ? {
            tone: 'danger',
            text: plural(
              bad.length,
              '{0} extension has a serious problem: remove it.|{0} extensions have a serious problem: remove them.',
            ),
          }
        : {
            tone: 'ok',
            text: plural(
              data.packages.length,
              '{0} extension checked: no known problem.|{0} extensions checked: no known problem.',
            ),
            detail: t('This check recognises known traps. It does not prove that an extension is safe.'),
          },
      ...(data.unread
        ? [
            {
              tone: 'warning' as const,
              text: t(
                'The list of the extensions withdrawn from the catalog could not be read: check again later.',
              ),
            },
          ]
        : []),
    ],
    items: said.map(({ p, lines }) => ({
      ref: p.identity.replace(/^local:/, ''),
      name: p.name,
      ...titled(titleOf(p.identity)),
      lines: [
        ...lines,
        ...(!p.direct && dangerous(p)
          ? [
              {
                tone: 'info' as const,
                text: t('It was installed along with another extension: remove that one.'),
              },
            ]
          : []),
      ],
      removable: p.direct && dangerous(p),
      repairable: p.direct && p.missing.length > 0 && !dangerous(p),
    })),
  };
}

/** What to say of a check that nobody asked for: only a danger. */
export const alertOf = (check: CheckView): string | undefined =>
  check.summary.find((l) => l.tone === 'danger')?.text;

/**
 * The extensions of the public catalog, those that `names` lists first and in its order. The others
 * follow as they were; those of a private space or of another catalog do not move.
 */
export function putFirst(found: SearchResultData[], names: string[]): SearchResultData[] {
  const open = (r: SearchResultData) => r.registry === 'agenteca' && !r.space;
  const rank = (r: SearchResultData) => (names.includes(r.name) ? names.indexOf(r.name) : names.length);
  const sorted = found.filter(open).sort((a, b) => rank(a) - rank(b));
  return found.map((r) => (open(r) ? sorted.shift()! : r));
}

/** The packs of the catalogs, as lines of the list. */
export function packCards(packs: PackData[]): PackCard[] {
  return packs.map((p) => ({
    ref: `${p.name}@${p.registry}`,
    name: p.name,
    title: p.title,
    description: p.description ?? '',
    meta: plural(p.count + (p.offeredCount ?? 0), '{0} extension|{0} extensions'),
  }));
}

/** All a pack offers: the tasks, then the software to connect to; in each, first what it ticks by itself. */
export function packChoices(pack: PackData): SearchResultData[] {
  const all = [...(pack.packages ?? []), ...(pack.offered ?? [])];
  const isApp = (r: SearchResultData) => r.choice?.kind === 'app';
  return [...all.filter((r) => !isApp(r)), ...all.filter(isApp)];
}

/** How a pack names one of its extensions: the task it does, or the software it connects to. */
function choiceText(card: Card, choice: PackChoiceData): Partial<SelectionView['items'][number]> {
  if (choice.kind === 'app')
    return { group: 'app', title: choice.brand ?? card.title ?? card.name, description: choice.label ?? '' };
  if (!choice.label) return { group: 'task' };
  const title = card.title ?? card.name;
  // The pack often names the task as the catalog does: its description then says more than its title again.
  return title === choice.label
    ? { group: 'task', title }
    : { group: 'task', title: choice.label, description: title };
}

/**
 * The extensions of a link or of a pack: all ticked, except those a pack only offers, those already
 * installed and those unknown to the catalog.
 */
export function selectionView(
  refs: string[],
  catalog: SearchResultData[],
  installed: InstalledPackageData[],
  /** Choices already made by the user, by reference. */
  ticked: ReadonlyMap<string, boolean> = new Map(),
): SelectionView {
  const cards = new Map(catalogCards(catalog, installed).map((c) => [c.ref, c]));
  const choices = new Map(catalog.map((r) => [catalogRef(r), r.choice]));
  return {
    mode: 'install',
    items: refs.map((ref) => {
      const card = cards.get(ref);
      if (!card)
        return {
          ref,
          name: ref.replace(/@[^@]*$/, ''),
          description: '',
          checked: false,
          note: t('Not in your catalogs'),
        };
      const there = card.action === 'installed';
      const choice = choices.get(ref);
      return {
        ref,
        name: card.name,
        ...titled(card.title),
        description: card.description,
        ...(choice ? choiceText(card, choice) : {}),
        checked: !there && (ticked.get(ref) ?? choice?.selected ?? true),
        ...(there ? { note: t('Already installed') } : {}),
      };
    }),
  };
}

/** The skills of a tool, and which of them the other tools miss. */
export function copyView(
  data: SkillsData,
  choice: { from?: ToolId; to?: ToolId[]; unticked: ReadonlySet<string> },
): CopyView | undefined {
  const having = new Set(data.skills.flatMap((s) => asTools(s.tools)));
  const detected = asTools(data.detected);
  const rank = (x: ToolId) => (detected.includes(x) ? 0 : 1);
  const sources = [...having].sort((a, b) => rank(a) - rank(b) || order(a) - order(b));
  const from = choice.from && sources.includes(choice.from) ? choice.from : sources[0];
  if (!from) return undefined;
  const skills = data.skills.filter((s) => s.tools.includes(from));
  // At first, the other tools of this computer that miss something.
  const to = (choice.to ?? detected.filter((x) => skills.some((s) => !s.tools.includes(x)))).filter(
    (x) => x !== from,
  );
  return {
    sources,
    from,
    to,
    items: skills.map((s) => {
      const present = to.length > 0 && to.every((x) => s.tools.includes(x));
      return {
        name: s.name,
        description: s.description ?? '',
        own: !s.copies.some((c) => c.package),
        checked: !present && !choice.unticked.has(s.name),
        present,
      };
    }),
  };
}

export function updateCards(packages: OutdatedPackageData[], catalog: SearchResultData[] = []): Card[] {
  const titleOf = titlesOf(catalog);
  return packages
    .filter((p) => p.outdated)
    .map((p) => ({
      ref: p.identity,
      name: p.name,
      ...titled(titleOf(p.identity)),
      description: t('Latest version: {0}', [p.latest]),
      meta: `${p.current} → ${p.wanted}`,
      tools: [],
      action: 'update' as const,
    }));
}

/** Version shown in the list: the name of a branch ("main") says nothing there. */
const listedVersion = (version: string | undefined): string => (version && /\d/.test(version) ? version : '');

/** Catalog results; a package already installed (same source) is marked as such. */
export function catalogCards(results: SearchResultData[], installed: InstalledPackageData[]): Card[] {
  return results.map((r) => ({
    ref: catalogRef(r),
    name: r.name,
    ...titled(r.title),
    description: r.description ?? t('No description.'),
    meta: listedVersion(r.version),
    tools: asTools(r.tools),
    ...(r.webUrl ? { webUrl: r.webUrl } : {}),
    ...(r.stars ? { stars: r.stars } : {}),
    ...(r.rating ? { rating: r.rating } : {}),
    ...(r.installs ? { installs: r.installs } : {}),
    ...(r.space ? { space: r.space.name } : {}),
    action: installedAs(installed, catalogIdentity(r.source)) ? ('installed' as const) : ('install' as const),
  }));
}

/** No catalog answered, so the list is empty for that reason alone: said plainly, the technical reason below. */
export function unreachable(found?: {
  results: unknown[];
  failures: { registry: string; message: string }[];
}): SidebarState['unreachable'] {
  if (!found || found.results.length > 0 || found.failures.length === 0) return undefined;
  return {
    text: t('The catalog cannot be read right now. Check your internet connection, then try again.'),
    note: t('What you already installed keeps working.'),
    detail: found.failures.map((f) => f.message).join('\n'),
    again: t('Try again'),
  };
}

/** What the private spaces of the user let them install, and how many results are left out for that. */
export function limitLines(limits: SpaceLimitData[] = [], hidden = 0): string[] {
  const count =
    hidden > 0 ? ` ${plural(hidden, '{0} extension is not shown.|{0} extensions are not shown.')}` : '';
  return limits.map((l, i) =>
    l.rule === 'nothing'
      ? t('Your private space “{0}” only lets you install its own extensions.', [l.name])
      : t('Your private space “{0}” only lets you install the extensions it has accepted.', [l.name]) +
        (i === 0 ? count : ''),
  );
}

const refusedText = (l: SpaceLimitData): string =>
  l.rule === 'nothing'
    ? t('Your private space “{0}” only lets you install its own extensions: you cannot install this one.', [
        l.name,
      ])
    : t(
        'Your private space “{0}” has not accepted this extension: you cannot install it. An administrator of the space can accept it.',
        [l.name],
      );

const ruleText = (rule: SpaceData['publicCatalog']): string =>
  rule === 'everything'
    ? t('You can also install everything in the public catalog.')
    : rule === 'accepted'
      ? t('From the public catalog, you can install what the space has accepted.')
      : t('You can only install the extensions of the space.');

/** Where a code is entered, in words: GitHub, or the address of the site of a company. */
export function codePlace(url: string): string {
  const host = URL.canParse(url) ? new URL(url).host : url;
  return host === 'github.com' ? 'GitHub' : host;
}

/** The account of the user: the official server first, then the others with their address. */
export function accountView({
  accounts,
  spaces,
  unread = [],
}: SpacesData & { unread?: string[] }): AccountView {
  const official = (a: SpacesData['accounts'][number]) => a.registry === 'agenteca';
  return {
    signedIn: accounts.some(official),
    ...(unread.length > 0 ? { problem: unread.join(' ') } : {}),
    accounts: [...accounts]
      .sort((a, b) => Number(official(b)) - Number(official(a)))
      .map((a) => ({
        login: a.login,
        url: a.url,
        ...(a.registry ? { registry: a.registry } : {}),
        ...(a.expired ? { expired: true } : {}),
        ...(official(a) ? {} : { where: a.url.replace(/^https?:\/\//, '') }),
      })),
    spaces: spaces.map((s) => ({
      name: s.name,
      role: s.role === 'admin' ? t('Administrator') : t('Member'),
      rule: ruleText(s.publicCatalog),
      ...(s.webUrl ? { webUrl: s.webUrl } : {}),
    })),
  };
}

const GRAVITY = { critical: 0, warning: 1, info: 2 };

/** The most serious first: it is the reason when the installation is refused. */
const scanView = (scan: InfoData['scan']): PackageView['scan'] => ({
  blocked: scan.blocked,
  critical: scan.summary.critical,
  warning: scan.summary.warning,
  findings: [...scan.findings]
    .sort((a, b) => GRAVITY[a.severity] - GRAVITY[b.severity])
    .map((f) => ({
      severity: f.severity,
      where: `${f.path}:${f.line}`,
      message: f.message,
    })),
});

const mcpRuns = (info: InfoData): Run[] =>
  info.mcpServers.map((m) => ({
    kind: 'mcp' as const,
    name: m.name,
    detail: m.command ? [m.command, ...(m.args ?? [])].join(' ') : (m.url ?? ''),
  }));

export function packageView(info: InfoData, ref: string, installed: boolean, webUrl?: string): PackageView {
  const services = info.mcpServers.filter((m) => !m.command && m.url).length;
  const content: Content = {
    ...info.contents,
    scripts: info.contents.scripts ?? [],
    programs: info.contents.hooks.length + info.mcpServers.filter((m) => m.command).length,
    services,
  };
  return {
    ref,
    name: info.name,
    ...titled(info.title),
    ...(info.version ? { version: info.version } : {}),
    ...(info.description ? { description: info.description } : {}),
    ...(info.license ? { license: info.license } : {}),
    source: info.dep,
    ...(info.commit ? { commit: info.commit } : {}),
    ...((webUrl ?? info.webUrl) ? { webUrl: (webUrl ?? info.webUrl)! } : {}),
    ...(info.space ? { space: info.space.name } : {}),
    ...(info.refused ? { refused: refusedText(info.refused) } : {}),
    installed,
    examples: info.examples ?? [],
    chatApps: (info.chatApps ?? []).map((c) => c.app),
    adds: whatItAdds(content),
    safety: safetyLines(content, info.scan),
    runs: [
      ...info.contents.hooks.map((h) => ({
        kind: 'hook' as const,
        name: h,
        detail: t('starts by itself at certain moments'),
      })),
      ...mcpRuns(info),
    ],
    scan: scanView(info.scan),
    files: info.files.map((f) => ({
      path: f.path,
      size: f.size,
      ...(f.text !== undefined ? { text: f.text } : {}),
    })),
  };
}

/** What a plan starts or connects to that was not already there, once per command. */
function newRuns(plan: ChangeData): Run[] {
  const runs = new Map<string, { run: Run; tools: string[] }>();
  for (const e of plan.executables) {
    // A server with no command and no address (left empty by its author) starts and reaches nothing.
    if (e.alreadyInstalled || !e.command) continue;
    const key = [e.kind, e.name, e.command].join('\u0000');
    const known = runs.get(key) ?? {
      run: {
        kind: e.kind === 'hook' ? ('hook' as const) : ('mcp' as const),
        name: e.name,
        detail: e.command,
        ...(e.kind === 'mcp' && e.detail !== 'stdio' ? { service: true } : {}),
      },
      tools: [],
    };
    if (!known.tools.includes(toolLabel(e.target))) known.tools.push(toolLabel(e.target));
    runs.set(key, known);
  }
  return [...runs.values()].map(({ run, tools }) => ({ ...run, tools: joinNames(tools) }));
}

export function planView(
  kind: PlanView['kind'],
  plan: ChangeData & { notes?: string[] },
  /** What is installed now, what the user asked for, and the clear names of the catalog. */
  {
    installed = [],
    asked = [],
    titleOf,
  }: { installed?: InstalledPackageData[]; asked?: Asked[]; titleOf?: TitleOf } = {},
): PlanView {
  const runs = newRuns(plan);
  return {
    kind,
    planHash: plan.planHash,
    summary: planSummary(kind, plan, runs, asked, titleOf),
    changes: kind === 'update' ? changesView(plan, installed, titleOf) : [],
    // The tools the change is for; an ahub older than 0.8.2 only gives those of the project.
    targets: plan.appliesTo ?? plan.targets,
    write: plan.files
      .filter((f) => f.action !== 'unchanged')
      .map((f) => ({ path: f.path, action: f.action as 'create' | 'update' | 'conflict' })),
    remove: plan.removals
      .filter((r) => r.action !== 'missing')
      .map((r) => ({ path: r.path, conflict: r.action === 'conflict' })),
    config: plan.configFiles
      .filter((c) => c.action !== 'unchanged')
      .map((c) => ({ path: c.path, changes: c.changes.join(', ') })),
    runs,
    scan: scanView(plan.scan),
    conflicts: plan.conflicts.filter((c) => c.reason !== 'merge').map((c) => c.path),
    empty: !hasChanges(plan),
  };
}

/** Names of the uses of the official catalog; any other tag is shown as written. */
const USAGE_LABELS: Record<string, () => string> = {
  'agent-building': () => t('Agent building'),
  audio: () => t('Audio'),
  business: () => t('Business'),
  ci: () => t('Continuous integration'),
  cloud: () => t('Cloud'),
  'code-review': () => t('Code review'),
  data: () => t('Data'),
  deploy: () => t('Deployment'),
  design: () => t('Design'),
  development: () => t('Development'),
  documents: () => t('Documents'),
  finance: () => t('Finance'),
  git: () => t('Git'),
  legal: () => t('Legal'),
  marketing: () => t('Marketing'),
  mcp: () => t('MCP servers'),
  mobile: () => t('Mobile apps'),
  'open-source': () => t('Open source'),
  productivity: () => t('Productivity'),
  refactoring: () => t('Refactoring'),
  security: () => t('Security'),
  testing: () => t('Testing'),
  web: () => t('Web browsing and search'),
};

export function usageLabel(tag: string): string {
  const known = USAGE_LABELS[tag];
  if (known) return known();
  const words = tag.replace(/[-_]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The uses of the results, most frequent first (then by name), at most `limit`. */
export function usages(results: Array<{ tags?: string[] }>, limit = 8): Usage[] {
  const counts = new Map<string, number>();
  for (const r of results)
    for (const tag of new Set(r.tags ?? [])) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts]
    .map(([tag, count]) => ({ tag, label: usageLabel(tag), count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit);
}

/** Texts of the window, in the language of the system. */
export function webviewStrings() {
  return {
    installFor: t('Install for'),
    scopeUser: t('Me, in every project'),
    recentProjects: t('Projects'),
    chooseProject: t('Choose a project folder…'),
    welcomeTitle: t('Choose an extension'),
    welcomeText: t(
      'Pick an extension in the list to see what it does. Nothing is installed without your agreement: you first see everything that will change.',
    ),
    welcomeUser: t(
      'Extensions are installed for you, in every project, for the tools found on this computer.',
    ),
    welcomeProject: t('Extensions are installed in the folder {0}.'),
    gitMissing: t(
      'Installing extensions needs Git, which was not found on this computer. Searching and reading work without it.',
    ),
    getGit: t('Get Git'),
    nothingInstalledUser: t('Nothing installed for you yet.'),
    back: t('Close'),
    settings: t('Settings'),
    account: t('Account'),
    accountText: t(
      'Sign in to see and install the extensions of the private space of your company, with the account you use on agenteca.org. The public catalog needs no account.',
    ),
    signIn: t('Sign in'),
    signInPublic: t('Sign in to agenteca.org'),
    signInAgain: t('Sign in again'),
    signInEnded: t('Your sign-in has ended.'),
    workAsk: t('Does your company give you a Google or Microsoft account?'),
    workSignIn: t('Sign in with my work account'),
    company: t('Site of your company'),
    companyText: t(
      'If your company has its own Agenteca site, sign in to it here with your work account. Only enter an address that your company gave you.',
    ),
    companyAsked: t(
      'The extension you asked for is on this site. If it is really the site of your company, sign in to see it.',
    ),
    companyAddress: t('Address of the site'),
    companyExample: t('agenteca.your-company.com'),
    signOut: t('Sign out'),
    signedInAs: t('Signed in as {0}'),
    signedInAt: t('Signed in as {0} on {1}'),
    codeText: t('Enter this code on {0}:'),
    openGitHub: t('Copy the code and open {0}'),
    codeWait: t('This page changes by itself as soon as you have agreed on {0}.'),
    spaces: t('Private spaces'),
    noSpace: t(
      'This account is in no private space. An administrator of the space gives the link to join it.',
    ),
    readSpaces: t('Look again'),
    openSpace: t('Open the space'),
    fromSpace: t('Private space: {0}'),
    search: t('Search the catalog'),
    usagesTitle: t('Explore by use'),
    explore: t('Explore'),
    packsTab: t('Packs'),
    noPack: t('No pack in your catalogs.'),
    packText: t('Choose what you want, then continue.'),
    packTasks: t('What do you want to do?'),
    packApps: t('Which software do you use?'),
    packAppsText: t('Tick only what you already have: you will sign in with your own account.'),
    installedTab: t('My extensions'),
    updatesTab: t('Updates'),
    install: t('Install'),
    installed: t('Installed'),
    update: t('Update'),
    remove: t('Remove'),
    updateAll: t('Update all'),
    loading: t('Loading…'),
    noResult: t('No extension found.'),
    nothingInstalled: t('Nothing installed in this project yet.'),
    upToDate: t('Everything is up to date.'),
    seeOnAgenteca: t('See on Agenteca'),
    addToClaude: t('Add to Claude'),
    addToGemini: t('Add to Gemini'),
    addOneByOne: t('This extension has several skills. Claude takes them one by one:'),
    rated: t('Rated {0} out of 5 ({1})'),
    ghStars: t('{0} stars on GitHub'),
    installCount: t('{0} installs'),
    overview: t('Overview'),
    security: t('Security'),
    technical: t('Technical information'),
    files: t('Files'),
    version: t('Version {0}'),
    chooseFile: t('Choose a file to read it.'),
    notShown: t('not shown'),
    whatRuns: t('Programs and online services'),
    nothingToReport: t('Nothing to report.'),
    blocked: t('We found a serious problem: Agenteca blocks its installation.'),
    source: t('Source'),
    license: t('License'),
    revision: t('Revision'),
    asks: t('What you can ask it'),
    asksHint: t('Once it is installed, ask your assistant in your own words, for example:'),
    copy: t('Copy'),
    copied: t('Copied'),
    adds: t('What it adds to your assistant'),
    addsNothing: t('Nothing your assistant can use was found in it.'),
    safe: t('Is it safe?'),
    seeDetail: t('See the details'),
    beforeInstall: t('Before installing'),
    installNow: t('Install now'),
    beforeUpdate: t('What this update changes'),
    updateNow: t('Update now'),
    beforeRemove: t('Before removing'),
    removeNow: t('Remove now'),
    beforeCopy: t('Before copying'),
    copyNow: t('Copy now'),
    seeDifference: t('See the exact difference'),
    everyFile: t('See every file'),
    share: t('Share my extensions'),
    check: t('Check my extensions'),
    repair: t('Put the files back'),
    shareText: t(
      'Tick what you want to share: the link lists these extensions, and installs them in one go wherever it is opened.',
    ),
    shareNothing: t('None of your extensions is in the catalog: there is nothing to put in a link.'),
    shareLeft: t('Not in the catalog, so not in the link: {0}.'),
    shareLink: t('Link of the selection'),
    copyLink: t('Copy the link'),
    seePage: t('See the page'),
    selectionText: t(
      'This list comes from the link you opened, not from Agenteca. Untick what you do not want, then continue: nothing is installed without your agreement.',
    ),
    copySkills: t('Copy to another tool'),
    copyText: t(
      'Use in one tool the skills you already have in another, whether you wrote them or installed them. The originals stay where they are.',
    ),
    copyFrom: t('From'),
    copyTo: t('To'),
    copyWhich: t('Skills to copy'),
    alreadyThere: t('Already there'),
    planFor: t('Tools:'),
    planToolsHint: t('click one to add or remove it.'),
    planWrite: t('Files added or changed'),
    planRemove: t('Files removed'),
    planConfig: t('Configuration files changed (only these entries)'),
    planRuns: t('Programs and online services'),
    cancel: t('Cancel'),
    conflicts: t('These files were edited by hand and would be overwritten or deleted:'),
    overwrite: t('Overwrite these files'),
    chooseTools: t('Install for which tools?'),
    moreTools: t('More tools'),
    everyTool: t('All {0} tools'),
    fewerTools: t('Fewer tools'),
    noTool: t('No tool detected in this project'),
    noToolUser: t('No tool detected on this computer'),
    continue: t('Continue'),
    nothingToDo: t('Everything is already there: nothing to do.'),
    automation: t('Automation'),
    mcp: t('MCP server'),
    tools: t('Tools'),
  };
}
