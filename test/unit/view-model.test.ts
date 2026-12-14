import type { ChangeData, InfoData, InstalledPackageData, SearchResultData } from '@agenteca/cli/client';
import { describe, expect, it } from 'vitest';
import {
  catalogCards,
  installedCards,
  packageView,
  planView,
  updateCards,
  usageLabel,
  usages,
  webviewStrings,
} from '../../src/view-model';

const installed = [
  {
    name: 'demo',
    identity: 'github.com/acme/demo',
    source: 'git',
    direct: true,
    version: '1.0.0',
    resolvedTag: 'v1.0.0',
    targets: ['claude', 'emacs'],
    files: ['a', 'b'],
    mergedFiles: ['c'],
  },
  {
    name: 'dep',
    identity: 'github.com/acme/dep',
    source: 'git',
    direct: false,
    targets: [],
    files: [],
    mergedFiles: [],
  },
  {
    name: 'local',
    identity: 'local:./pkg',
    source: 'local',
    direct: true,
    targets: ['cursor'],
    files: [],
    mergedFiles: [],
  },
] as unknown as InstalledPackageData[];

describe('cards of the sidebar', () => {
  it('shows direct packages only, with a reference ahub understands', () => {
    expect(installedCards(installed)).toEqual([
      {
        ref: 'github.com/acme/demo',
        name: 'demo',
        description: '3 managed file(s)',
        meta: 'v1.0.0',
        tools: ['claude'],
        action: 'remove',
      },
      {
        ref: './pkg',
        name: 'local',
        description: '0 managed file(s)',
        meta: '',
        tools: ['cursor'],
        action: 'remove',
      },
    ]);
  });

  it('marks catalog packages already installed and keeps their web page', () => {
    const results = [
      {
        name: 'demo',
        registry: 'agenteca',
        source: 'acme/demo',
        version: '1.1.0',
        tools: ['claude'],
        webUrl: 'https://agenteca.example/packages/1',
        stars: 42,
        rating: { average: 4.5, count: 12 },
        installs: 99,
      },
      { name: 'new', registry: 'team', source: 'acme/new', description: 'New one', stars: 0 },
    ] as SearchResultData[];
    expect(catalogCards(results, installed)).toEqual([
      {
        ref: 'demo@agenteca',
        name: 'demo',
        description: 'No description.',
        meta: '1.1.0',
        tools: ['claude'],
        webUrl: 'https://agenteca.example/packages/1',
        stars: 42,
        rating: { average: 4.5, count: 12 },
        installs: 99,
        action: 'installed',
      },
      { ref: 'new@team', name: 'new', description: 'New one', meta: '', tools: [], action: 'install' },
    ]);
  });

  it('lists only real updates', () => {
    const cards = updateCards([
      {
        identity: 'github.com/acme/demo',
        name: 'demo',
        current: '1.0.0',
        wanted: '1.1.0',
        latest: '2.0.0',
        outdated: true,
      },
      {
        identity: 'github.com/acme/ok',
        name: 'ok',
        current: '1.0.0',
        wanted: '1.0.0',
        latest: '1.0.0',
        outdated: false,
      },
    ] as never);
    expect(cards).toEqual([
      {
        ref: 'github.com/acme/demo',
        name: 'demo',
        description: 'Latest version: 2.0.0',
        meta: '1.0.0 → 1.1.0',
        tools: [],
        action: 'update',
      },
    ]);
  });
});

describe('package panel', () => {
  const info = {
    name: 'demo',
    version: '1.0.0',
    dep: 'acme/demo#v1.0.0',
    license: 'MIT',
    contents: {
      skills: ['review'],
      agents: [],
      commands: [],
      instructions: [],
      hooks: ['notify'],
      mcpServers: ['tracker'],
    },
    mcpServers: [{ name: 'tracker', command: 'npx', args: ['-y', '@acme/tracker'] }],
    scan: {
      blocked: true,
      summary: { critical: 1, warning: 0, info: 0 },
      findings: [
        { severity: 'critical', ruleId: 'X', path: 'a.md', line: 3, column: 1, message: 'Hidden text' },
      ],
    },
    files: [
      { path: 'a.md', size: 4, text: 'text' },
      { path: 'logo.png', size: 9 },
    ],
  } as unknown as InfoData;

  it('shows what the package installs and runs, and its scan', () => {
    const view = packageView(info, 'demo@agenteca', false, 'https://agenteca.example/packages/1');
    expect(view.contents.map((c) => c.label)).toEqual([
      'Skills',
      'Hooks (commands run automatically)',
      'MCP servers',
    ]);
    expect(view.runs).toEqual([
      { kind: 'hook', name: 'notify', detail: 'run by your tool at certain moments' },
      { kind: 'mcp', name: 'tracker', detail: 'npx -y @acme/tracker' },
    ]);
    expect(view.scan).toEqual({
      blocked: true,
      critical: 1,
      warning: 0,
      findings: [{ severity: 'critical', where: 'a.md:3', message: 'Hidden text' }],
    });
    expect(view.files).toEqual([
      { path: 'a.md', size: 4, text: 'text' },
      { path: 'logo.png', size: 9 },
    ]);
    expect(view.webUrl).toBe('https://agenteca.example/packages/1');
  });

  it('turns a plan into what is written, removed and run, with its conflicts', () => {
    const plan = {
      planHash: 'f'.repeat(64),
      targets: ['claude'],
      packages: [{ change: 'added' }],
      removedPackages: [],
      files: [
        { path: 'a', action: 'create' },
        { path: 'b', action: 'unchanged' },
        { path: 'c', action: 'conflict' },
      ],
      removals: [{ path: 'd', action: 'missing' }],
      configFiles: [{ path: '.mcp.json', action: 'update', changes: ['+ tracker'] }],
      executables: [
        { kind: 'mcp', name: 'tracker', target: 'claude', detail: 'stdio', command: 'npx -y @acme/tracker' },
      ],
      scan: { blocked: false, summary: { critical: 0, warning: 0, info: 0 }, findings: [] },
      conflicts: [
        { path: 'c', reason: 'modified' },
        { path: '.mcp.json', reason: 'merge' },
      ],
    } as unknown as ChangeData;
    expect(planView('add', plan)).toMatchObject({
      write: [
        { path: 'a', action: 'create' },
        { path: 'c', action: 'conflict' },
      ],
      remove: [],
      config: [{ path: '.mcp.json', changes: '+ tracker' }],
      runs: [{ kind: 'mcp', name: 'tracker', detail: 'npx -y @acme/tracker (claude, stdio)' }],
      conflicts: ['c'],
      empty: false,
    });
  });

  it('gives the webview every text it shows', () => {
    const strings = webviewStrings();
    expect(Object.values(strings).every((v) => v.trim().length > 0)).toBe(true);
  });
});

describe('uses of the catalog', () => {
  it('counts the tags of the results, most frequent first, with readable names', () => {
    const found = usages([
      { tags: ['documents', 'data'] },
      { tags: ['documents'] },
      { tags: ['agent-building', 'documents', 'documents'] },
      { tags: ['agent-building'] },
      {},
    ]);
    expect(found).toEqual([
      { tag: 'documents', label: 'Documents', count: 3 },
      { tag: 'agent-building', label: 'Agent building', count: 2 },
      { tag: 'data', label: 'Data', count: 1 },
    ]);
    expect(usageLabel('machine-learning')).toBe('Machine learning');
    expect(usages(Array.from({ length: 12 }, (_, i) => ({ tags: [`tag-${i}`] }))).length).toBe(8);
  });
});
