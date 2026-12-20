import type {
  ChangeData,
  InfoData,
  InstalledPackageData,
  OutdatedPackageData,
  SearchResultData,
} from '@agenteca/cli/client';
import type { Card, PackageView, PlanView, ToolId, Usage } from './protocol';
import { t } from './l10n';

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

const TOOL_IDS: ToolId[] = [
  'claude',
  'codex',
  'copilot',
  'cursor',
  'opencode',
  'antigravity',
  'codebuddy',
  'deepseek',
  'gemini',
  'junie',
  'kimi',
  'mistral',
  'qoder',
  'qwen',
  'trae',
  'zcode',
];
const asTools = (list: string[] | undefined): ToolId[] =>
  (list ?? []).filter((x): x is ToolId => (TOOL_IDS as string[]).includes(x));

const installedRef = (p: InstalledPackageData) =>
  p.source === 'local' ? p.identity.replace(/^local:/, '') : p.identity;

export function installedCards(packages: InstalledPackageData[]): Card[] {
  return packages
    .filter((p) => p.direct)
    .map((p) => ({
      ref: installedRef(p),
      name: p.name,
      description: t('{0} managed file(s)', [p.files.length + p.mergedFiles.length]),
      meta: p.resolvedTag ?? p.version ?? (p.commit ? p.commit.slice(0, 7) : ''),
      tools: asTools(p.targets),
      action: 'remove' as const,
    }));
}

export function updateCards(packages: OutdatedPackageData[]): Card[] {
  return packages
    .filter((p) => p.outdated)
    .map((p) => ({
      ref: p.identity,
      name: p.name,
      description: t('Latest version: {0}', [p.latest]),
      meta: `${p.current} → ${p.wanted}`,
      tools: [],
      action: 'update' as const,
    }));
}

/** Catalog results; a package already installed (same name) is marked as such. */
export function catalogCards(results: SearchResultData[], installed: InstalledPackageData[]): Card[] {
  const names = new Set(installed.filter((p) => p.direct).map((p) => p.name));
  return results.map((r) => ({
    ref: `${r.name}@${r.registry}`,
    name: r.name,
    description: r.description ?? t('No description.'),
    meta: r.version ?? '',
    tools: asTools(r.tools),
    ...(r.webUrl ? { webUrl: r.webUrl } : {}),
    ...(r.stars ? { stars: r.stars } : {}),
    ...(r.rating ? { rating: r.rating } : {}),
    ...(r.installs ? { installs: r.installs } : {}),
    action: names.has(r.name) ? ('installed' as const) : ('install' as const),
  }));
}

const scanView = (scan: InfoData['scan']): PackageView['scan'] => ({
  blocked: scan.blocked,
  critical: scan.summary.critical,
  warning: scan.summary.warning,
  findings: scan.findings.map((f) => ({
    severity: f.severity,
    where: `${f.path}:${f.line}`,
    message: f.message,
  })),
});

export function packageView(info: InfoData, ref: string, installed: boolean, webUrl?: string): PackageView {
  const c = info.contents;
  const contents = [
    { label: t('Skills'), items: c.skills },
    { label: t('Agents'), items: c.agents },
    { label: t('Commands'), items: c.commands },
    { label: t('Instructions'), items: c.instructions },
    { label: t('Hooks (commands run automatically)'), items: c.hooks },
    { label: t('MCP servers'), items: c.mcpServers },
  ].filter((s) => s.items.length > 0);
  return {
    ref,
    name: info.name,
    ...(info.version ? { version: info.version } : {}),
    ...(info.description ? { description: info.description } : {}),
    ...(info.license ? { license: info.license } : {}),
    source: info.dep,
    ...(info.commit ? { commit: info.commit } : {}),
    ...((webUrl ?? info.webUrl) ? { webUrl: (webUrl ?? info.webUrl)! } : {}),
    installed,
    contents,
    runs: [
      ...c.hooks.map((h) => ({
        kind: 'hook' as const,
        name: h,
        detail: t('run by your tool at certain moments'),
      })),
      ...info.mcpServers.map((m) => ({
        kind: 'mcp' as const,
        name: m.name,
        detail: m.command ? [m.command, ...(m.args ?? [])].join(' ') : (m.url ?? ''),
      })),
    ],
    scan: scanView(info.scan),
    files: info.files.map((f) => ({
      path: f.path,
      size: f.size,
      ...(f.text !== undefined ? { text: f.text } : {}),
    })),
  };
}

export function planView(kind: PlanView['kind'], plan: ChangeData): PlanView {
  return {
    kind,
    planHash: plan.planHash,
    targets: plan.targets,
    write: plan.files
      .filter((f) => f.action !== 'unchanged')
      .map((f) => ({ path: f.path, action: f.action as 'create' | 'update' | 'conflict' })),
    remove: plan.removals
      .filter((r) => r.action !== 'missing')
      .map((r) => ({ path: r.path, conflict: r.action === 'conflict' })),
    config: plan.configFiles
      .filter((c) => c.action !== 'unchanged')
      .map((c) => ({ path: c.path, changes: c.changes.join(', ') })),
    runs: plan.executables.map((e) => ({
      kind: e.kind === 'hook' ? ('hook' as const) : ('mcp' as const),
      name: e.name,
      detail: `${e.command} (${e.target}, ${e.detail})`,
    })),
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
    welcomeTitle: t('Choose a package'),
    welcomeText: t(
      'Pick a package in the list to read what it contains. Nothing is installed without your agreement: you first see the plan of every file written.',
    ),
    welcomeUser: t('Packages are installed for you, in every project, for the tools found on this computer.'),
    welcomeProject: t('Packages are installed in the folder {0}.'),
    gitMissing: t(
      'Installing packages needs Git, which was not found on this computer. Searching and reading work without it.',
    ),
    getGit: t('Get Git'),
    nothingInstalledUser: t('Nothing installed for you yet.'),
    back: t('Close'),
    search: t('Search the catalog'),
    usagesTitle: t('Explore by use'),
    explore: t('Explore'),
    installedTab: t('Installed'),
    updatesTab: t('Updates'),
    install: t('Install'),
    installed: t('Installed'),
    update: t('Update'),
    remove: t('Remove'),
    updateAll: t('Update all'),
    refresh: t('Refresh'),
    loading: t('Loading…'),
    noResult: t('Agenteca: no package found.'),
    nothingInstalled: t('Nothing installed in this project yet.'),
    upToDate: t('Everything is up to date.'),
    seeOnAgenteca: t('See on Agenteca'),
    rated: t('Rated {0} out of 5 ({1})'),
    ghStars: t('{0} stars on GitHub'),
    installCount: t('{0} installs'),
    overview: t('Overview'),
    contents: t('Contents'),
    security: t('Security check'),
    chooseFile: t('Choose a file to read it.'),
    notShown: t('not shown'),
    whatItInstalls: t('What this package installs'),
    whatRuns: t('What can run on this machine'),
    nothingRuns: t('No hook and no MCP server: this package starts no program.'),
    nothingToReport: t('Nothing to report.'),
    critical: t('critical'),
    warnings: t('warning(s)'),
    blocked: t('The security check blocks this package: installation is refused.'),
    source: t('Source'),
    license: t('License'),
    revision: t('Revision'),
    planTitle: t('Plan'),
    planFor: t('Tools:'),
    planToolsHint: t('click a tool to add or remove it; the plan is computed again.'),
    planWrite: t('Files written or changed'),
    planRemove: t('Files removed'),
    planConfig: t('Configuration files changed (only these entries)'),
    planRuns: t('What can run'),
    noScript: t('No script runs during the installation.'),
    apply: t('Apply this plan'),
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
    nothingToDo: t('Agenteca: everything is up to date, nothing to do.'),
    hook: t('Hook'),
    mcp: t('MCP server'),
    tools: t('Tools'),
    allTools: t('All tools'),
  };
}
