import type {
  ChangeData,
  InfoData,
  InstalledPackageData,
  PlannedPackage,
  SearchResultData,
  SkillsData,
} from '@agenteca/cli/client';
import { describe, expect, it } from 'vitest';
import {
  accountView,
  catalogCards,
  catalogIdentity,
  copyView,
  installedAs,
  installedCards,
  limitLines,
  packageView,
  planView,
  putFirst,
  selectionView,
  shareView,
  titlesOf,
  unreachable,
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
    const catalog = [
      {
        name: 'demo',
        title: 'Try things out',
        registry: 'agenteca',
        source: 'Acme/demo#v1.0.0',
        description: 'A demo',
      },
    ];
    expect(installedCards(installed, catalog as SearchResultData[])[0]).toMatchObject({
      name: 'demo',
      title: 'Try things out',
      description: 'A demo',
    });
    expect(installedCards(installed)).toEqual([
      {
        ref: 'github.com/acme/demo',
        name: 'demo',
        description: '3 files',
        meta: 'v1.0.0',
        tools: ['claude'],
        action: 'remove',
      },
      {
        ref: './pkg',
        name: 'local',
        description: '0 files',
        meta: '',
        tools: ['cursor'],
        action: 'remove',
      },
    ]);
  });

  it('knows an installed extension by its source, not by its name', () => {
    const entry = (name: string, source: string) => ({ name, source, registry: 'agenteca' });
    const cards = catalogCards(
      [
        entry('acme-demo', 'Acme/demo#v1.0.0'),
        entry('demo', 'other/demo'),
        entry('here', './pkg'),
        entry('url', 'https://github.com/acme/demo.git'),
      ] as SearchResultData[],
      installed,
    );
    expect(cards.map((c) => c.action)).toEqual(['installed', 'install', 'installed', 'installed']);
    expect(installedAs(installed, 'github.com/acme/dep')).toBeUndefined();
    expect(installedAs(installed, 'local:/abs/pkg', './pkg')?.name).toBe('local');
  });

  it('names an extension of a private space as ahub takes it, and knows it once installed', () => {
    const invoices = {
      name: 'invoices',
      registry: 'acme-1a2b3c4d',
      source: 'space:https://agenteca.org/acme-1a2b3c4d/12',
      space: { slug: 'acme-1a2b3c4d', name: 'Acme' },
      reference: 'space:acme-1a2b3c4d/12',
    };
    for (const source of ['space:agenteca.org/acme-1a2b3c4d/12', 'space:http://127.0.0.1:18082/acme/12']) {
      const there = [{ ...installed[0]!, name: 'invoices', identity: source, source: 'space' as const }];
      expect(catalogCards([{ ...invoices, source }], there)).toEqual([
        expect.objectContaining({ ref: 'space:acme-1a2b3c4d/12', space: 'Acme', action: 'installed' }),
      ]);
      // It has no number in the public catalog: it stays out of a link to share.
      expect(
        shareView(there, [{ ...invoices, source, webUrl: 'https://x/spaces/a/extensions/12' }], new Set()),
      ).toEqual({ mode: 'share', items: [], left: ['invoices'] });
    }
    expect(catalogCards([invoices], [])[0]!.action).toBe('install');
  });

  it('says what the private spaces let the user install, and who can change it', () => {
    const acme = { space: 'acme-1a2b3c4d', name: 'Acme', rule: 'accepted' as const };
    expect(limitLines()).toEqual([]);
    expect(limitLines([acme], 390)).toEqual([
      'Your private space “Acme” only lets you install the extensions it has accepted. 390 extensions are not shown.',
    ]);
    expect(limitLines([{ ...acme, rule: 'nothing' }])[0]).toContain('only lets you install its own');
    const view = accountView({
      accounts: [
        { url: 'https://git.example', login: 'bob', registry: 'git-example', expired: true },
        { url: 'https://agenteca.org', login: 'bob', registry: 'agenteca' },
      ],
      spaces: [
        { slug: 's', name: 'Acme', role: 'member', url: 'https://agenteca.org', publicCatalog: 'nothing' },
      ],
      unread: ['Down.'],
    });
    expect(view).toEqual({
      signedIn: true,
      problem: 'Down.',
      accounts: [
        { login: 'bob', url: 'https://agenteca.org', registry: 'agenteca' },
        {
          login: 'bob',
          url: 'https://git.example',
          registry: 'git-example',
          expired: true,
          where: 'git.example',
        },
      ],
      spaces: [{ name: 'Acme', role: 'Member', rule: 'You can only install the extensions of the space.' }],
    });
    expect(accountView({ accounts: [], spaces: [] }).signedIn).toBe(false);
  });

  it('marks catalog packages already installed and keeps their web page', () => {
    const results = [
      {
        name: 'demo',
        title: 'Try things out',
        registry: 'agenteca',
        source: 'acme/demo',
        version: '1.1.0',
        tools: ['claude'],
        webUrl: 'https://agenteca.example/packages/1',
        stars: 42,
        rating: { average: 4.5, count: 12 },
        installs: 99,
      },
      {
        name: 'new',
        registry: 'team',
        source: 'acme/new',
        version: 'main',
        description: 'New one',
        stars: 0,
      },
    ] as SearchResultData[];
    expect(catalogCards(results, installed)).toEqual([
      {
        ref: 'demo@agenteca',
        name: 'demo',
        title: 'Try things out',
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

  it('says in plain words what the extension brings and runs, and gives its check', () => {
    const view = packageView(info, 'demo@agenteca', false, 'https://agenteca.example/packages/1');
    expect(view.adds.map((a) => [a.title, a.names, a.runs])).toEqual([
      ['1 skill', ['review'], false],
      ['1 automation', ['notify'], true],
      ['1 MCP server', ['tracker'], true],
    ]);
    expect(view.safety.map((l) => [l.tone, l.text])).toEqual([
      ['danger', 'We found a serious problem: Agenteca blocks its installation.'],
      ['warning', 'It can start 2 programs on your computer.'],
    ]);
    expect(view.examples).toEqual([]);
    expect(view.runs).toEqual([
      { kind: 'hook', name: 'notify', detail: 'starts by itself at certain moments' },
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

  it('gives the serious reason of a refusal first, and nothing that reassures', () => {
    const finding = (severity: string, message: string) => ({
      severity,
      ruleId: 'X',
      path: 'a.md',
      line: 1,
      column: 1,
      message,
    });
    const view = packageView(
      {
        ...info,
        contents: { ...info.contents, hooks: [], mcpServers: [] },
        mcpServers: [],
        scan: {
          blocked: true,
          summary: { critical: 1, warning: 1, info: 1 },
          findings: [
            finding('info', 'small'),
            finding('warning', 'odd'),
            finding('critical', 'sends your keys'),
          ],
        },
      } as unknown as InfoData,
      'demo@agenteca',
      false,
    );
    expect(view.scan.findings.map((f) => f.message)).toEqual(['sends your keys', 'odd', 'small']);
    expect(view.safety.map((l) => l.text)).toEqual([
      'We found a serious problem: Agenteca blocks its installation.',
    ]);
  });

  it('says which private space it comes from, or which one refuses it', () => {
    const base = {
      name: 'x',
      dep: 'acme/x',
      contents: { skills: [], agents: [], commands: [], instructions: [], hooks: [], mcpServers: [] },
      mcpServers: [],
      scan: { blocked: false, summary: { critical: 0, warning: 0, info: 0 }, findings: [] },
      files: [],
    } as unknown as InfoData;
    const space = { slug: 'acme-1a2b3c4d', name: 'Acme' };
    expect(packageView({ ...base, space }, 'x', false)).toMatchObject({ space: 'Acme' });
    const refused = { space: space.slug, name: 'Acme', rule: 'accepted' as const };
    expect(packageView({ ...base, refused }, 'x', false).refused).toContain('An administrator of the space');
    expect(packageView(base, 'x', false)).not.toHaveProperty('refused');
  });

  it('never says that nothing runs when there are scripts or a service', () => {
    const says = (contents: object, mcpServers: object[] = []) =>
      packageView(
        {
          ...info,
          contents: { ...info.contents, hooks: [], mcpServers: mcpServers.map(() => 'm'), ...contents },
          mcpServers,
          scan: { blocked: false, summary: { critical: 0, warning: 0, info: 0 }, findings: [] },
        } as unknown as InfoData,
        'demo@agenteca',
        false,
      )
        .safety.slice(1, -1)
        .map((l) => l.text);
    expect(says({})).toEqual(['It is only text: it starts nothing on your computer.']);
    expect(says({ scripts: ['scripts/a.py'] })).toEqual(['It contains small programs.']);
    expect(says({}, [{ name: 'm', url: 'https://mcp.example/' }])).toEqual([
      'It starts nothing on your computer.',
      'It connects your assistant to 1 online service.',
    ]);
    expect(says({ scripts: ['a.sh'] }, [{ name: 'm', command: 'npx' }])).toEqual([
      'It can start 1 program on your computer.',
    ]);
  });

  it('turns a plan into what is written, removed and run, with its conflicts', () => {
    const plan = {
      planHash: 'f'.repeat(64),
      targets: ['claude'],
      packages: [
        {
          identity: 'github.com/acme/demo',
          name: 'demo',
          change: 'added',
          direct: true,
          contents: { scripts: [] },
        },
        {
          identity: 'github.com/acme/helper',
          name: 'helper',
          change: 'added',
          direct: false,
          contents: { scripts: ['x.py'] },
        },
      ],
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
        { kind: 'mcp', name: 'tracker', target: 'codex', detail: 'stdio', command: 'npx -y @acme/tracker' },
        {
          kind: 'mcp',
          name: 'old',
          target: 'claude',
          detail: 'stdio',
          command: 'old',
          alreadyInstalled: true,
        },
      ],
      scan: { blocked: false, summary: { critical: 0, warning: 0, info: 0 }, findings: [] },
      conflicts: [
        { path: 'c', reason: 'modified' },
        { path: '.mcp.json', reason: 'merge' },
      ],
    } as unknown as ChangeData;
    // An online service whose address is in a variable, written in two ways: one service, and no program.
    const service = (target: string, command: string) =>
      ({ kind: 'mcp', name: 'jfrog', target, detail: 'http', command }) as never;
    const online = [
      service('claude', '${JFROG_URL:-https://a.test}/mcp'),
      service('cursor', 'https://a.test/mcp'),
    ];
    const says = planView('add', { ...plan, executables: online }, { asked: [{ name: 'demo' }] }).summary;
    expect(says.map((l) => l.text)).toContain('It connects your assistant to 1 online service.');
    expect(says.map((l) => l.text).join()).not.toContain('It can start');
    const view = planView('add', plan, { asked: [{ name: 'demo' }] });
    expect(view.summary.map((l) => l.detail ?? l.text)).toEqual([
      'With what it needs to work: helper.',
      'Adds or changes 3 files in the folders of these tools.',
      'It can start 1 program on your computer.',
      'It looks for known traps: hidden text, dangerous commands, attempts to deceive your assistant.',
    ]);
    expect(view.summary[0]!.text).toBe('Adds demo to Claude Code.');
    // For Claude Code alone, in a project that also has Codex and Cursor.
    const several = { ...plan, targets: ['claude', 'codex', 'cursor'], appliesTo: ['claude'] } as ChangeData;
    const one = planView('add', several, { asked: [{ name: 'demo' }] });
    expect(one.targets).toEqual(['claude']);
    expect(one.summary[0]!.text).toBe('Adds demo to Claude Code.');
    // The clear names of the catalog, when it has some.
    const clear = planView('add', plan, {
      asked: [{ name: 'demo', title: 'Try things out' }],
      titleOf: titlesOf([
        { name: 'helper', title: 'Help others', registry: 'agenteca', source: 'acme/helper#v1' },
      ]),
    });
    expect(clear.summary[0]).toMatchObject({
      text: 'Adds “Try things out” to Claude Code.',
      detail: 'With what it needs to work: “Help others”.',
    });
    expect(view).toMatchObject({
      write: [
        { path: 'a', action: 'create' },
        { path: 'c', action: 'conflict' },
      ],
      remove: [],
      config: [{ path: '.mcp.json', changes: '+ tracker' }],
      runs: [
        { kind: 'mcp', name: 'tracker', detail: 'npx -y @acme/tracker', tools: 'Claude Code and Codex' },
      ],
      conflicts: ['c'],
      empty: false,
    });
  });

  it('says what an update changes, what runs or connects first', () => {
    const update = (changes: PlannedPackage['changes'], extra: object = {}) =>
      planView(
        'update',
        {
          planHash: 'a'.repeat(64),
          targets: ['claude'],
          packages: [
            {
              identity: 'github.com/acme/demo',
              name: 'demo',
              resolvedTag: 'v1.1.0',
              change: 'updated',
              changes,
              ...extra,
            },
            { identity: 'github.com/acme/same', name: 'same', change: 'unchanged' },
          ],
          removedPackages: [],
          files: [],
          removals: [],
          configFiles: [],
          executables: [],
          scan: { blocked: false, summary: { critical: 0, warning: 0, info: 0 }, findings: [] },
          conflicts: [],
        } as unknown as ChangeData,
        { installed },
      ).changes;
    const files = { added: [], changed: ['SKILL.md'], removed: [] };
    const [demo, ...others] = update({
      items: [
        { kind: 'script', name: 'run.py', change: 'added' },
        { kind: 'hook', name: 'notify', change: 'added', detail: 'notify.sh' },
        { kind: 'mcp', name: 'cloud', change: 'added', detail: 'https://mcp.acme.dev', online: true },
        { kind: 'mcp', name: 'local', change: 'changed', detail: 'npx b', previousDetail: 'npx a' },
        { kind: 'skill', name: 'review', change: 'changed' },
        { kind: 'command', name: 'old', change: 'removed' },
      ],
      files,
      compareUrl: 'https://github.com/acme/demo/compare/a...b',
    });
    expect(others).toEqual([]);
    expect(demo).toEqual({
      name: 'demo',
      versions: 'v1.0.0 → v1.1.0',
      url: 'https://github.com/acme/demo/compare/a...b',
      lines: [
        { tone: 'warning', text: 'Adds 1 script your assistant can run.', detail: 'run.py', code: true },
        {
          tone: 'warning',
          text: 'Adds an automation, a command that runs by itself: notify.',
          detail: 'notify.sh',
          code: true,
        },
        {
          tone: 'warning',
          text: 'Connects to a new online service: cloud.',
          detail: 'https://mcp.acme.dev',
          code: true,
        },
        { tone: 'warning', text: 'local now runs another command.', detail: 'npx a → npx b', code: true },
        { tone: 'info', text: 'Changes what your assistant reads: review.' },
        { tone: 'info', text: 'Removes: old.' },
      ],
    });
    expect(
      update({ items: [{ kind: 'skill', name: 'review', change: 'changed' }], files })[0]!.lines.at(-1),
    ).toEqual({ tone: 'ok', text: 'No new script, no new program and no new online service.' });
    expect(
      update({ items: [], files: { added: [], changed: [], removed: [] } })[0]!.lines.map((l) => l.text),
    ).toEqual(['Nothing changes in this extension.']);
    expect(update({ items: [], files })[0]!.lines[0]!.detail).toBe('SKILL.md');
    expect(update(undefined)[0]!.lines[0]!.text).toMatch(/could not be read again/);
  });

  it('gives the webview every text it shows', () => {
    const strings = webviewStrings();
    expect(Object.values(strings).every((v) => v.trim().length > 0)).toBe(true);
  });
});

describe('several extensions at once', () => {
  const page = 'https://agenteca.org/packages/';
  const catalog = [
    {
      name: 'demo',
      registry: 'agenteca',
      source: 'acme/demo#v1.0.0',
      description: 'A demo',
      webUrl: `${page}5`,
    },
    {
      name: 'pdf',
      title: 'Read and fill PDF files',
      registry: 'agenteca',
      source: 'a/skills/pdf',
      description: 'PDF files',
      webUrl: `${page}7`,
    },
    { name: 'team', registry: 'team', source: 'acme/team', webUrl: 'https://team.example/packages/1' },
  ] as unknown as SearchResultData[];

  it('finds the identity of a catalog entry once installed', () => {
    expect(catalogIdentity('Acme/demo/skills/pdf#v1')).toBe('github.com/acme/demo/skills/pdf');
    expect(catalogIdentity('gitlab.com/acme/demo')).toBe('gitlab.com/acme/demo');
    for (const source of [
      'git.example.com/acme/team/tools.git/skills/pdf#v1',
      'https://git.example.com:8443/acme/team/tools.git/skills/pdf',
      'ssh://git@git.example.com:7999/acme/team/tools.git/skills/pdf',
    ])
      expect(catalogIdentity(source)).toBe('git.example.com/acme/team/tools/skills/pdf');
  });

  it('ticks the extensions of a link, except those installed or unknown', () => {
    const view = selectionView(['demo@agenteca', 'pdf@agenteca', 'gone@agenteca'], catalog, installed);
    expect(view.items).toEqual([
      {
        ref: 'demo@agenteca',
        name: 'demo',
        description: 'A demo',
        checked: false,
        note: 'Already installed',
      },
      {
        ref: 'pdf@agenteca',
        name: 'pdf',
        title: 'Read and fill PDF files',
        description: 'PDF files',
        checked: true,
      },
      { ref: 'gone@agenteca', name: 'gone', description: '', checked: false, note: 'Not in your catalogs' },
    ]);
    const unticked = selectionView(['pdf@agenteca'], catalog, [], new Map([['pdf@agenteca', false]]));
    expect(unticked.items[0]!.checked).toBe(false);
  });

  it('makes a link of the installed extensions the catalog lists, and names the others', () => {
    const mine = [
      ...installed,
      { ...installed[0]!, identity: 'github.com/a/skills/pdf', name: 'pdf' },
      { ...installed[0]!, identity: 'github.com/acme/team', name: 'team' },
    ];
    const view = shareView(mine, catalog, new Set());
    expect(view.url).toBe('https://agenteca.org/selection?p=5-7');
    expect(view.items.map((i) => i.name)).toEqual(['demo', 'pdf']);
    // A folder of this computer, and an extension of another catalog: the link cannot hold them.
    expect(view.left).toEqual(['local', 'team']);
    expect(shareView(mine, catalog, new Set(['github.com/acme/demo'])).url).toBe(
      'https://agenteca.org/selection?p=7',
    );
    expect(shareView([], catalog, new Set())).toEqual({ mode: 'share', items: [] });
  });

  it('offers to copy the skills a tool has to those that miss them', () => {
    const skills = {
      scope: 'user',
      detected: ['codex', 'claude', 'cursor'],
      skills: [
        {
          name: 'notes',
          description: 'My notes',
          tools: ['claude', 'cursor'],
          copies: [{ path: 'x', tools: [] }],
        },
        {
          name: 'pdf',
          tools: ['claude', 'codex', 'cursor'],
          copies: [{ path: 'y', tools: [], package: 'github.com/a/skills/pdf' }],
        },
      ],
    } as unknown as SkillsData;
    const view = copyView(skills, { unticked: new Set() })!;
    expect(view.sources).toEqual(['claude', 'codex', 'cursor']);
    expect([view.from, view.to]).toEqual(['claude', ['codex']]);
    expect(view.items).toEqual([
      { name: 'notes', description: 'My notes', own: true, checked: true, present: false },
      { name: 'pdf', description: '', own: false, checked: false, present: true },
    ]);
    const chosen = copyView(skills, { from: 'claude', to: ['gemini'], unticked: new Set(['notes']) })!;
    expect(chosen.items.map((i) => i.checked)).toEqual([false, true]);
    expect(copyView({ ...skills, skills: [] }, { unticked: new Set() })).toBeUndefined();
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

describe('without the catalog', () => {
  const failures = [{ registry: 'agenteca', message: 'registry "agenteca" unreachable: fetch failed' }];
  it('says it plainly, with a way to try again and the technical reason apart', () => {
    const u = unreachable({ results: [], failures });
    expect(u?.text).toMatch(/Check your internet connection/);
    expect(u?.text).not.toMatch(/registry|unreachable|fetch/);
    expect(u?.again).toBe('Try again');
    expect(u?.detail).toBe(failures[0]!.message);
  });
  it('says nothing for an empty search, nor when another catalog answered', () => {
    expect(unreachable({ results: [], failures: [] })).toBeUndefined();
    expect(unreachable({ results: [{}], failures })).toBeUndefined();
    expect(unreachable(undefined)).toBeUndefined();
  });
});

describe('what the catalog shows first', () => {
  it('is what everybody has to do; the rest keeps its order, and a private space its place', () => {
    const r = (name: string, more: object = {}) =>
      ({ name, registry: 'agenteca', source: `a/${name}`, ...more }) as SearchResultData;
    const found = [
      r('ours', { space: { name: 'Acme' } }),
      r('docx'),
      r('travel', { registry: 'acme' }),
      r('pdf'),
      r('travel'),
      r('email'),
    ];
    const order = (names: string[]) => putFirst(found, names).map((x) => found.indexOf(x));
    expect(order(['email', 'not-listed', 'travel'])).toEqual([0, 5, 2, 4, 1, 3]);
    expect(order([])).toEqual([0, 1, 2, 3, 4, 5]);
  });
});
