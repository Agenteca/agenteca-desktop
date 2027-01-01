import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { ChangeData, InfoData, SearchResultData } from '@agenteca/cli/client';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { Controller, type DesktopUi } from '../../src/controller';
import type { PanelState, SidebarState, ToWebview } from '../../src/protocol';
import { type AhubService, UserError } from '../../src/service';
import { Settings } from '../../src/settings';

const dirs: string[] = [];
afterAll(async () => {
  await Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true })));
});

const results = [
  {
    name: 'pdf',
    registry: 'agenteca',
    source: 'git',
    version: '1.0.0',
    tools: ['claude', 'codex'],
    tags: ['documents'],
  },
  {
    name: 'review',
    registry: 'agenteca',
    source: 'git',
    version: '2.0.0',
    tools: ['codex'],
    tags: ['code-review'],
  },
] as unknown as SearchResultData[];

const PACK = {
  name: 'writing',
  title: 'Écriture',
  description: 'Écrire mieux.',
  registry: 'agenteca',
  count: 2,
  webUrl: 'https://agenteca.org/collections/writing',
};

const info = {
  name: 'pdf',
  identity: 'github.com/anthropics/skills/skills/pdf',
  version: '1.0.0',
  dep: 'anthropics/skills/skills/pdf',
  contents: { skills: ['pdf'], agents: [], commands: [], instructions: [], hooks: [], mcpServers: [] },
  mcpServers: [],
  dependencies: [],
  scan: { blocked: false, summary: { critical: 0, warning: 0, info: 0 }, findings: [] },
  files: [{ path: 'SKILL.md', size: 10, text: 'hello' }],
} as unknown as InfoData;

const plan = {
  planHash: 'a'.repeat(64),
  scope: 'user',
  targets: ['claude'],
  packages: [{ name: 'pdf', identity: 'x', change: 'added', direct: true, contents: { scripts: [] } }],
  removedPackages: [],
  files: [{ path: '.claude/skills/pdf/SKILL.md', action: 'create', targets: ['claude'] }],
  removals: [],
  configFiles: [],
  executables: [],
  conflicts: [],
  scan: { blocked: false, summary: { critical: 0, warning: 0, info: 0 }, findings: [] },
} as unknown as ChangeData;

async function setup(overrides: Partial<Record<keyof AhubService, unknown>> = {}) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'agenteca-desktop-ctl-'));
  dirs.push(dir);
  const service = {
    lockFile: vi.fn(() => undefined),
    installed: vi.fn(async () => []),
    outdated: vi.fn(async () => []),
    search: vi.fn(async () => ({ results, failures: [] })),
    packs: vi.fn(async () => [PACK]),
    check: vi.fn(async () => ({
      scope: 'user',
      problems: false,
      filesChecked: 0,
      packages: [],
      unread: false,
    })),
    pack: vi.fn(async () => ({ ...PACK, packages: results })),
    info: vi.fn(async () => info),
    plan: vi.fn(async () => plan),
    apply: vi.fn(async () => ({
      ...plan,
      applied: true,
      result: { written: ['a'], removed: [] },
      notices: [],
    })),
    setInstallCount: vi.fn(async () => undefined),
    skills: vi.fn(async () => ({
      scope: 'user',
      detected: ['claude', 'codex'],
      skills: [
        { name: 'notes', tools: ['claude'], copies: [{ path: '.claude/skills/notes', tools: ['claude'] }] },
        { name: 'audit', tools: ['claude'], copies: [{ path: '.claude/skills/audit', tools: ['claude'] }] },
      ],
    })),
    planCopy: vi.fn(async () => ({ ...plan, notes: [] })),
    applyCopy: vi.fn(async () => ({ ...plan, applied: true, notices: [] })),
    ...overrides,
  } as unknown as AhubService;
  const ui: DesktopUi = {
    openExternal: vi.fn(),
    chooseFolder: vi.fn(async () => path.join(dir, 'my-project')),
    notify: vi.fn(async () => 1),
    hasGit: vi.fn(async () => false),
    copyText: vi.fn(),
    hasClaude: vi.fn(() => true),
    openInClaude: vi.fn(async () => undefined),
  };
  const settings = new Settings(path.join(dir, 'settings.json'));
  const sent: ToWebview[] = [];
  const controller = new Controller(service, settings, ui, (m) => sent.push(m));
  const last = <T extends ToWebview['type']>(type: T) =>
    sent.filter((m) => m.type === type).at(-1)?.state as T extends 'sidebar'
      ? SidebarState
      : T extends 'panel'
        ? PanelState | null
        : Extract<ToWebview, { type: 'context' }>['state'];
  return { controller, service, ui, settings, sent, last, dir };
}

const FILES = { direct: true, files: [], mergedFiles: [], targets: ['claude'], source: 'git' };

describe('controller of the window', () => {
  it('starts for the user, in every project, and lists the catalog', async () => {
    const { controller, last } = await setup();
    await controller.checkGit();
    await controller.receive({ type: 'ready' });
    expect(last('context')).toEqual({ scope: 'user', recents: [], gitMissing: true });
    expect(last('panel')).toBeNull();
    const sidebar = last('sidebar');
    expect(sidebar.loading).toBe(false);
    expect(sidebar.catalog.map((c) => c.ref)).toEqual(['pdf@agenteca', 'review@agenteca']);
    expect(sidebar.usages.map((u) => u.tag)).toEqual(['code-review', 'documents']);
  });

  it('filters by tool and by use without asking ahub again', async () => {
    const { controller, service, last } = await setup();
    await controller.receive({ type: 'ready' });
    await controller.receive({ type: 'usage', tag: 'documents' });
    expect(last('sidebar').catalog.map((c) => c.name)).toEqual(['pdf']);
    expect(service.search).toHaveBeenCalledTimes(1);
    await controller.receive({ type: 'search', query: '', tools: ['codex'] });
    expect(last('sidebar').catalog.map((c) => c.name)).toEqual(['pdf']);
    await controller.receive({ type: 'usage' });
    expect(last('sidebar').catalog.map((c) => c.name)).toEqual(['pdf', 'review']);
  });

  it('shows a package, then applies only the plan the user approved', async () => {
    const { controller, service, ui, last } = await setup();
    await controller.receive({ type: 'ready' });
    await controller.receive({ type: 'act', ref: 'pdf@agenteca', action: 'install' });
    const panel = last('panel')!;
    expect(panel.pkg?.name).toBe('pdf');
    expect(panel.plan?.write).toEqual([{ path: '.claude/skills/pdf/SKILL.md', action: 'create' }]);
    expect(service.plan).toHaveBeenCalledWith('add', ['pdf@agenteca'], undefined, [], undefined);

    await controller.receive({ type: 'apply', planHash: 'b'.repeat(64) });
    expect(service.apply).not.toHaveBeenCalled();
    await controller.receive({ type: 'apply', planHash: plan.planHash });
    expect(service.apply).toHaveBeenCalledWith(
      'add',
      ['pdf@agenteca'],
      plan.planHash,
      undefined,
      [],
      undefined,
    );
    expect(last('panel')).toMatchObject({
      done: 'pdf is installed. Open a new conversation with your assistant to use it.',
      pkg: { installed: true },
    });
    expect(ui.notify).not.toHaveBeenCalled();
  });

  it('shows an installed extension as the catalog presents it, and acts on what is installed', async () => {
    const { controller, service, last } = await setup({
      search: vi.fn(async () => ({
        results: [{ ...results[0]!, source: 'A/pdf#v1', webUrl: 'https://agenteca.org/packages/5' }],
        failures: [],
      })),
      info: vi.fn(async () => ({ ...info, identity: 'github.com/a/pdf' })),
    });
    await controller.receive({ type: 'ready' });
    await controller.receive({ type: 'act', ref: 'github.com/a/pdf', action: 'remove' });
    expect(service.info).toHaveBeenCalledWith('pdf@agenteca');
    expect(last('panel')!.pkg?.webUrl).toBe('https://agenteca.org/packages/5');
    expect(service.plan).toHaveBeenCalledWith('remove', ['github.com/a/pdf'], undefined, [], undefined);
  });

  it('follows what is installed or removed elsewhere, on the lists and on the page', async () => {
    const pdf = { identity: 'github.com/anthropics/skills/skills/pdf', name: 'pdf', ...FILES };
    let there: unknown[] = [];
    const { controller, service, last } = await setup({ installed: vi.fn(async () => there) });
    await controller.receive({ type: 'ready' });
    await controller.receive({ type: 'open', ref: 'pdf@agenteca' });
    expect(last('panel')!.pkg!.installed).toBe(false);

    there = [pdf];
    await controller.changedElsewhere();
    expect(last('panel')!.pkg!.installed).toBe(true);
    expect(last('sidebar').installed.map((c) => c.name)).toEqual(['pdf']);
    // The page itself is not read again: only what is installed changed.
    expect(service.info).toHaveBeenCalledTimes(1);

    // “pdf is installed” goes away with what it said.
    there = [];
    await controller.receive({ type: 'plan', action: 'install' });
    there = [pdf];
    await controller.receive({ type: 'apply', planHash: plan.planHash });
    expect(last('panel')).toMatchObject({ done: expect.any(String), pkg: { installed: true } });
    there = [];
    await controller.changedElsewhere();
    expect(last('panel')!.pkg!.installed).toBe(false);
    expect(last('panel')).not.toHaveProperty('done');

    // A plan the user is reading stays on the screen.
    await controller.receive({ type: 'plan', action: 'install' });
    there = [pdf];
    await controller.changedElsewhere();
    expect(last('panel')!.plan).toBeDefined();
  });

  it('tells the page what the lists were the first to see, once the page is free', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'agenteca-desktop-lock-'));
    dirs.push(dir);
    const file = path.join(dir, 'apm.lock.yaml');
    const pdf = { identity: 'github.com/anthropics/skills/skills/pdf', name: 'pdf', ...FILES };
    let there: unknown[] = [];
    const change = async (now: unknown[]) => {
      there = now;
      await writeFile(file, JSON.stringify(now));
    };
    const { controller, service, last } = await setup({
      installed: vi.fn(async () => there),
      lockFile: vi.fn(() => file),
    });
    try {
      await controller.receive({ type: 'ready' });
      await controller.receive({ type: 'open', ref: 'pdf@agenteca' });
      await change([pdf]);
      await controller.load();
      await vi.waitFor(() => expect(last('panel')!.pkg!.installed).toBe(true));

      // A plan stays on the screen; the page follows when it is closed.
      await controller.receive({ type: 'plan', action: 'remove' });
      await change([]);
      await controller.load();
      expect(last('panel')).toMatchObject({ plan: expect.anything(), pkg: { installed: true } });
      await controller.receive({ type: 'cancel' });
      await vi.waitFor(() => expect(last('panel')!.pkg!.installed).toBe(false));

      // And the lists follow a page that opens before them.
      await change([pdf]);
      vi.mocked(service.outdated).mockClear();
      await controller.receive({ type: 'open', ref: 'pdf@agenteca' });
      expect(last('panel')!.pkg!.installed).toBe(true);
      await vi.waitFor(() => expect(last('sidebar').installed.map((c) => c.name)).toEqual(['pdf']));
      expect(service.outdated).toHaveBeenCalledTimes(1);
    } finally {
      controller.close();
    }
  });

  it('keeps the choices of a pack when something is installed elsewhere', async () => {
    let there: unknown[] = [];
    const { controller, last } = await setup({
      installed: vi.fn(async () => there),
      pack: vi.fn(async () => ({
        ...PACK,
        packages: results.map((r) => ({ ...r, source: `a/${r.name}` })),
      })),
    });
    await controller.receive({ type: 'ready' });
    await controller.receive({ type: 'openPack', ref: 'writing@agenteca' });
    await controller.receive({ type: 'toggle', ref: 'review@agenteca' });
    there = [{ identity: 'github.com/a/pdf', name: 'pdf', ...FILES }];
    await controller.changedElsewhere();
    const items = last('panel')!.selection!.items;
    expect(items.map((i) => [i.ref, i.checked])).toEqual([
      ['pdf@agenteca', false],
      ['review@agenteca', false],
    ]);
    expect(items[0]!.note).toBeTruthy();
  });

  it('does not take its own changes for those of someone else', async () => {
    const { controller, service, last } = await setup();
    await controller.receive({ type: 'ready' });
    await controller.receive({ type: 'act', ref: 'pdf@agenteca', action: 'install' });
    vi.mocked(service.apply).mockImplementationOnce(async () => {
      vi.mocked(service.search).mockClear();
      await controller.changedElsewhere();
      expect(service.search).not.toHaveBeenCalled();
      return { ...plan, applied: true, notices: [] } as never;
    });
    await controller.receive({ type: 'apply', planHash: plan.planHash });
    expect(last('panel')!.done).toContain('pdf is installed.');
    expect(service.search).toHaveBeenCalledTimes(1);
  });

  it('refuses to apply a plan blocked by the security check', async () => {
    const blocked = { ...plan, scan: { ...plan.scan, blocked: true } };
    const { controller, service } = await setup({ plan: vi.fn(async () => blocked) });
    await controller.receive({ type: 'act', ref: 'pdf@agenteca', action: 'install' });
    await controller.receive({ type: 'apply', planHash: plan.planHash });
    expect(service.apply).not.toHaveBeenCalled();
  });

  it('asks for the tools when none is found, then plans for them', async () => {
    const planFn = vi
      .fn()
      .mockRejectedValueOnce(new UserError('no target', 'NO_TARGET'))
      .mockResolvedValueOnce(plan);
    const { controller, service, last } = await setup({ plan: planFn });
    await controller.receive({ type: 'act', ref: 'pdf@agenteca', action: 'install' });
    expect(last('panel')).toMatchObject({ chooseTools: true });
    await controller.receive({ type: 'plan', action: 'install', tools: ['claude'] });
    expect(service.plan).toHaveBeenLastCalledWith('add', ['pdf@agenteca'], ['claude'], [], undefined);
    expect(last('panel')!.plan).toBeDefined();
  });

  it('passes on the notice about install counts, and turns them off on request', async () => {
    const apply = vi.fn(async () => ({
      ...plan,
      result: { written: [], removed: [] },
      notices: ['Counts…'],
    }));
    const { controller, service, ui } = await setup({ apply });
    await controller.receive({ type: 'act', ref: 'pdf@agenteca', action: 'install' });
    await controller.receive({ type: 'apply', planHash: plan.planHash });
    expect(ui.notify).toHaveBeenCalledWith('Counts…', ['OK', 'Turn off']);
    expect(service.setInstallCount).toHaveBeenCalledWith(false);
  });

  it('passes it on when the installation fails too: ahub says it once', async () => {
    const failed = (said: string) =>
      vi.fn().mockRejectedValueOnce(new UserError('No answer', 'RESOLUTION_FAILED', undefined, [said]));
    const { controller, ui, last } = await setup({ plan: failed('Counts, plan…') });
    await controller.receive({ type: 'act', ref: 'pdf@agenteca', action: 'install' });
    expect(last('panel')).toMatchObject({ error: 'No answer' });
    expect(ui.notify).toHaveBeenCalledWith('Counts, plan…', ['OK', 'Turn off']);

    const second = await setup({ apply: failed('Counts, install…') });
    await second.controller.receive({ type: 'act', ref: 'pdf@agenteca', action: 'install' });
    await second.controller.receive({ type: 'apply', planHash: plan.planHash });
    expect(second.last('panel')).toMatchObject({ error: 'No answer' });
    expect(second.ui.notify).toHaveBeenCalledWith('Counts, install…', ['OK', 'Turn off']);
  });

  it('goes on to the plan of an extension whose page cannot be read, except before a sign-in', async () => {
    const unread = (code: string) => vi.fn(async () => Promise.reject(new UserError('no', code)));
    const { controller, service, last } = await setup({ info: unread('GIT_FAILED') });
    await controller.openPackage('pdf@agenteca');
    expect(last('panel')).toMatchObject({ error: 'no' });
    expect(service.plan).not.toHaveBeenCalled();
    await controller.receive({ type: 'act', ref: 'pdf@agenteca', action: 'install' });
    expect(last('panel')!.plan).toBeDefined();
    expect(last('panel')!.error).toBeUndefined();
    await controller.receive({ type: 'apply', planHash: plan.planHash });
    expect(last('panel')!.done).toContain('is installed.');

    const second = await setup({ info: unread('AUTH_REQUIRED') });
    await second.controller.receive({ type: 'act', ref: 'pdf@agenteca', action: 'install' });
    expect(second.service.plan).not.toHaveBeenCalled();
    expect(second.last('panel')).toMatchObject({ signIn: true });
  });

  it('moves to a project folder, remembers it, and back to the user', async () => {
    const { controller, settings, last, dir } = await setup();
    await controller.receive({ type: 'chooseProject' });
    const folder = path.join(dir, 'my-project');
    expect(settings.get()).toEqual({ scope: 'project', project: folder, recents: [folder] });
    expect(last('context')).toMatchObject({
      scope: 'project',
      project: { path: folder, name: 'my-project' },
    });
    await controller.receive({ type: 'useUser' });
    expect(last('context')).toMatchObject({ scope: 'user', recents: [{ path: folder }] });
    await controller.receive({ type: 'useProject', path: folder });
    expect(last('context')).toMatchObject({ scope: 'project' });
    // A folder that was never chosen in the app is ignored.
    await controller.receive({ type: 'useProject', path: '/etc' });
    expect(settings.get().project).toBe(folder);
  });

  it('installs a pack with one plan, for the extensions left ticked', async () => {
    const { controller, service, last } = await setup();
    await controller.receive({ type: 'ready' });
    expect(last('sidebar').packs).toEqual([
      {
        ref: 'writing@agenteca',
        name: 'writing',
        title: 'Écriture',
        description: 'Écrire mieux.',
        meta: '2 extensions',
      },
    ]);
    await controller.receive({ type: 'openPack', ref: 'writing@agenteca' });
    expect(service.pack).toHaveBeenCalledWith('writing@agenteca');
    expect(last('panel')).toMatchObject({
      title: 'Écriture',
      selection: { mode: 'pack', description: 'Écrire mieux.', webUrl: PACK.webUrl },
    });
    expect(last('panel')!.selection!.items.map((i) => [i.ref, i.checked])).toEqual([
      ['pdf@agenteca', true],
      ['review@agenteca', true],
    ]);
    await controller.receive({ type: 'toggle', ref: 'review@agenteca' });
    await controller.receive({ type: 'plan', action: 'install' });
    expect(service.plan).toHaveBeenCalledWith('add', ['pdf@agenteca'], undefined, [], undefined);
  });

  it('tells the tasks of a pack from its software, and asks the pack how to install them', async () => {
    const choice = (kind: 'task' | 'app', label: string, selected: boolean, brand?: string) => ({
      kind,
      label,
      selected,
      connections: kind === 'app',
      ...(brand ? { brand } : {}),
    });
    const marketing = {
      ...PACK,
      packages: [{ ...results[0]!, choice: choice('task', 'Préparer une campagne', true) }],
      offered: [
        { ...results[1]!, name: 'canva', source: 'c', choice: choice('app', 'Visuels', false, 'Canva') },
        { ...results[1]!, choice: choice('task', 'Relire', false) },
      ],
    };
    const { controller, service, last } = await setup({ pack: vi.fn(async () => marketing) });
    await controller.receive({ type: 'ready' });
    await controller.receive({ type: 'openPack', ref: 'writing@agenteca' });
    expect(
      last('panel')!.selection!.items.map((i) => [i.ref, i.group, i.title, i.description, i.checked]),
    ).toEqual([
      ['pdf@agenteca', 'task', 'Préparer une campagne', 'pdf', true],
      ['review@agenteca', 'task', 'Relire', 'review', false],
      ['canva@agenteca', 'app', 'Canva', 'Visuels', false],
    ]);
    // Named as in the catalog: what it does, rather than the same words twice.
    marketing.packages[0]!.choice.label = 'pdf';
    marketing.packages[0]!.description = 'Read PDF files';
    await controller.receive({ type: 'openPack', ref: 'writing@agenteca' });
    expect(last('panel')!.selection!.items[0]).toMatchObject({ title: 'pdf', description: 'Read PDF files' });
    // The link of the site: what was ticked there, in place of what the pack ticks.
    await controller.openLinked({
      packages: ['review@agenteca', 'canva@agenteca'],
      pack: 'writing@agenteca',
    });
    expect(last('panel')!.selection!.items.map((i) => i.checked)).toEqual([false, true, true]);
    await controller.receive({ type: 'plan', action: 'install' });
    const asked = ['review@agenteca', 'canva@agenteca'];
    expect(service.plan).toHaveBeenLastCalledWith('add', asked, undefined, [], 'writing@agenteca');
    await controller.receive({ type: 'apply', planHash: plan.planHash });
    expect(service.apply).toHaveBeenCalledWith(
      'add',
      asked,
      plan.planHash,
      undefined,
      [],
      'writing@agenteca',
    );
    // An extension that left the pack since: a selection like any other.
    await controller.openLinked({ packages: ['pdf@agenteca', 'gone@agenteca'], pack: 'writing@agenteca' });
    expect(last('panel')!.selection).toMatchObject({ mode: 'install' });
    expect(last('panel')!.selection!.items.map((i) => i.checked)).toEqual([true, false]);
  });

  it('works without the packs when an older catalog has none', async () => {
    const { controller, last } = await setup({
      packs: vi.fn(async () => {
        throw new UserError('no packs', 'REGISTRY_FAILED');
      }),
    });
    await controller.receive({ type: 'ready' });
    expect(last('sidebar')).toMatchObject({ packs: [], loading: false });
    expect(last('sidebar').error).toBeUndefined();
    expect(last('sidebar').catalog).toHaveLength(2);
  });

  it('installs the extensions of a link with one plan, for those left ticked', async () => {
    const { controller, service, last } = await setup();
    await controller.receive({ type: 'ready' });
    await controller.openLinked({ packages: ['pdf@agenteca', 'review@agenteca', 'gone@agenteca'] });
    expect(last('panel')!.selection!.items.map((i) => [i.name, i.checked])).toEqual([
      ['pdf', true],
      ['review', true],
      ['gone', false],
    ]);
    // What the catalog does not know cannot be ticked.
    await controller.receive({ type: 'toggle', ref: 'gone@agenteca' });
    await controller.receive({ type: 'plan', action: 'install' });
    expect(service.plan).toHaveBeenLastCalledWith(
      'add',
      ['pdf@agenteca', 'review@agenteca'],
      undefined,
      [],
      undefined,
    );
    expect(last('panel')!.plan).toBeDefined();
    // Another choice: the plan shown no longer matches, it cannot be applied.
    await controller.receive({ type: 'toggle', ref: 'review@agenteca' });
    expect(last('panel')!.plan).toBeUndefined();
    await controller.receive({ type: 'apply', planHash: plan.planHash });
    expect(service.apply).not.toHaveBeenCalled();
    await controller.receive({ type: 'plan', action: 'install' });
    await controller.receive({ type: 'apply', planHash: plan.planHash });
    expect(service.apply).toHaveBeenCalledWith(
      'add',
      ['pdf@agenteca'],
      plan.planHash,
      undefined,
      [],
      undefined,
    );
    expect(last('panel')!.done).toMatch(/^pdf is installed\./);
  });

  it('opens the page of the extension when the link has only one', async () => {
    const { controller, last } = await setup();
    await controller.openLinked({ packages: [] });
    expect(last('panel')).toBeUndefined();
    await controller.openLinked({ packages: ['pdf@agenteca'] });
    expect(last('panel')!.pkg?.name).toBe('pdf');
  });

  it('updates and removes from its page an extension the catalog calls otherwise', async () => {
    const identity = 'github.com/acme/tools/operations';
    const mine = { identity, name: 'operations', source: 'git', direct: true, targets: [] };
    const { controller, service, last } = await setup({
      installed: vi.fn(async () => [{ ...mine, files: [], mergedFiles: [] }]),
      info: vi.fn(async (ref: string) => ({
        ...info,
        name: 'operations',
        identity: ref === 'finance-operations@agenteca' ? identity : 'github.com/other/operations',
      })),
    });
    await controller.openPackage('finance-operations@agenteca');
    expect(last('panel')!.pkg!.installed).toBe(true);
    for (const action of ['remove', 'update'] as const) {
      await controller.receive({ type: 'plan', action });
      expect(service.plan).toHaveBeenLastCalledWith(action, [identity], undefined, [], undefined);
    }
    await controller.openPackage('operations@agenteca');
    expect(last('panel')!.pkg!.installed).toBe(false);
    await controller.receive({ type: 'plan', action: 'install' });
    expect(service.plan).toHaveBeenLastCalledWith('add', ['operations@agenteca'], undefined, [], undefined);
  });

  it('gives a link to the installed extensions, and copies it', async () => {
    const mine = { identity: 'github.com/a/pdf', name: 'pdf', source: 'git', direct: true, targets: [] };
    const { controller, ui, last } = await setup({
      installed: vi.fn(async () => [{ ...mine, files: [], mergedFiles: [] }]),
      search: vi.fn(async () => ({
        results: [{ ...results[0]!, source: 'a/pdf', webUrl: 'https://agenteca.org/packages/5' }],
        failures: [],
      })),
    });
    await controller.receive({ type: 'share' });
    await controller.receive({ type: 'copyLink' });
    expect(ui.copyText).toHaveBeenCalledWith('https://agenteca.org/selection?p=5');
    await controller.receive({ type: 'toggle', ref: 'github.com/a/pdf' });
    expect(last('panel')!.selection!.url).toBeUndefined();
  });

  it('checks what is installed: the dangerous first, with the way to remove it', async () => {
    const audited = (name: string, more: object) => ({
      identity: `github.com/a/${name}`,
      name,
      direct: true,
      targets: ['claude'],
      filesChecked: 1,
      findings: [],
      blocked: false,
      edited: [],
      missing: [],
      ...more,
    });
    const trap = { severity: 'critical', ruleId: 'AHUB-P001', path: 'SKILL.md', line: 3, message: 'A trap.' };
    const sound = { scope: 'user', problems: false, filesChecked: 1, packages: [audited('pdf', {})] };
    const check = vi.fn(async (): Promise<unknown> => ({ ...sound, unread: false }));
    const { controller, last } = await setup({ check });
    await controller.receive({ type: 'check' });
    expect(last('panel')!.check).toMatchObject({
      summary: [{ tone: 'ok', text: '1 extension checked: no known problem.' }],
      items: [],
    });

    check.mockResolvedValue({
      ...sound,
      problems: true,
      unread: true,
      packages: [
        audited('mine', { edited: ['a', 'b', 'c', 'd'] }),
        audited('torn', { missing: ['x.md'] }),
        audited('bad', { blocked: true, findings: [trap], missing: ['y.md'] }),
        audited('below', { direct: false, withdrawn: { registry: 'agenteca' } }),
      ],
    });
    await controller.receive({ type: 'check' });
    const { summary, items } = last('panel')!.check!;
    expect(summary.map((l) => l.tone)).toEqual(['danger', 'warning']);
    expect(items.map((i) => [i.name, i.removable, i.repairable])).toEqual([
      ['bad', true, false],
      ['below', false, false],
      ['mine', false, false],
      ['torn', false, true],
    ]);
    expect(items[0]!.lines[0]).toMatchObject({ tone: 'danger', text: 'A trap.', detail: 'SKILL.md, line 3' });
    expect(items[1]!.lines.at(-1)!.text).toContain('along with another extension');
    expect(items[2]!.lines[0]!.detail).toBe('a, b, c and 1 more');
  });

  it('says by itself that something installed is dangerous, and nothing less', async () => {
    const pdf = { ...FILES, identity: 'github.com/a/pdf', name: 'pdf', commit: 'c1' };
    const audited = { ...pdf, filesChecked: 1, findings: [], blocked: false, edited: ['a'], missing: ['b'] };
    const answer = (more: object) => ({ scope: 'user', packages: [{ ...audited, ...more }], unread: true });
    const installed = vi.fn(async (): Promise<unknown[]> => []);
    const check = vi.fn(async (): Promise<unknown> => answer({}));
    const { controller, last } = await setup({ installed, check });
    const settled = () => new Promise((r) => setTimeout(r, 5));
    await controller.load();
    await settled();
    expect(check).not.toHaveBeenCalled();

    installed.mockResolvedValue([pdf]);
    await controller.load();
    await settled();
    expect(check).toHaveBeenCalledTimes(1);
    expect(last('sidebar')!.alert).toBeUndefined();
    // Nothing changed: not looked at again for each word typed in the search.
    await controller.receive({ type: 'search', query: 'word', tools: [] });
    await settled();
    expect(check).toHaveBeenCalledTimes(1);

    check.mockResolvedValue(answer({ withdrawn: { registry: 'agenteca' } }));
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 7 * 60 * 60 * 1000 });
    await controller.load();
    vi.useRealTimers();
    await settled();
    expect(last('sidebar')!.alert).toBe('1 extension has a serious problem: remove it.');
    expect(last('panel')).toBeUndefined();

    // Gone as soon as it is removed, here or elsewhere.
    installed.mockResolvedValue([]);
    await controller.load();
    await settled();
    expect(last('sidebar')!.alert).toBeUndefined();
  });

  it('copies skills to another tool, after the plan', async () => {
    const { controller, service, last } = await setup();
    await controller.receive({ type: 'copySkills' });
    expect(last('panel')!.copy).toMatchObject({ from: 'claude', to: ['codex'] });
    await controller.receive({ type: 'toggle', ref: 'audit' });
    await controller.receive({ type: 'copyTools', from: 'claude', to: ['gemini', 'codex'] });
    await controller.receive({ type: 'plan', action: 'copy' });
    const source = { from: 'claude', to: ['gemini', 'codex'], skills: ['notes'] };
    expect(service.planCopy).toHaveBeenCalledWith(source, []);
    await controller.receive({ type: 'apply', planHash: plan.planHash });
    expect(service.applyCopy).toHaveBeenCalledWith(source, plan.planHash, []);
    expect(last('panel')!.done).toMatch(/^1 skill copied\./);
    await controller.receive({ type: 'copyTools', from: 'claude', to: [] });
    await controller.receive({ type: 'plan', action: 'copy' });
    expect(service.planCopy).toHaveBeenCalledTimes(1);
  });

  describe('an extension for the Claude app', () => {
    const page = 'https://agenteca.org/packages/pdf';
    const skill = (name: string) => ({ name, href: `https://agenteca.org/${name}.skill` });
    const served = (...names: string[]) => ({
      info: vi.fn(async () => ({
        ...info,
        webUrl: page,
        chatApps: [
          { app: 'claude-app', skills: names.map(skill) },
          { app: 'gemini-app', skills: names.map(skill) },
        ],
      })),
    });
    const chat = (app: 'claude-app' | 'gemini-app', name?: string) =>
      ({ type: 'addToChat', app, ...(name ? { skill: name } : {}) }) as const;

    it('opens its file with Claude, which asks before it adds it', async () => {
      const { controller, ui, service, last } = await setup(served('pdf'));
      await controller.openPackage('pdf@agenteca');
      expect(last('panel')!.pkg!.chatApps).toEqual(['claude-app', 'gemini-app']);
      await controller.receive(chat('claude-app'));
      expect(ui.openInClaude).toHaveBeenCalledWith('pdf', 'https://agenteca.org/pdf.skill');
      expect(last('panel')!.done).toContain('Claude opens with “pdf”');
      expect(last('panel')!.busy).toBeUndefined();
      // Nothing is written for the assistants of the computer.
      expect(service.plan).not.toHaveBeenCalled();
    });

    it('goes to the page of the site for Gemini, and without Claude on the computer', async () => {
      const { controller, ui } = await setup(served('pdf'));
      await controller.openPackage('pdf@agenteca');
      await controller.receive(chat('gemini-app'));
      expect(ui.openExternal).toHaveBeenLastCalledWith(`${page}#install-gemini-app`);
      vi.mocked(ui.hasClaude).mockReturnValue(false);
      await controller.receive(chat('claude-app'));
      expect(ui.openExternal).toHaveBeenLastCalledWith(`${page}#install-claude-app`);
      expect(ui.openInClaude).not.toHaveBeenCalled();
    });

    it('gives several skills one by one, and only those of the extension', async () => {
      const { controller, ui, last } = await setup(served('one', 'two'));
      await controller.openPackage('pdf@agenteca');
      await controller.receive(chat('claude-app'));
      expect(ui.openInClaude).not.toHaveBeenCalled();
      await controller.receive(chat('claude-app', 'other'));
      expect(ui.openInClaude).not.toHaveBeenCalled();
      await controller.receive(chat('claude-app', 'two'));
      expect(ui.openInClaude).toHaveBeenCalledTimes(1);
      expect(last('panel')!.chat).toEqual([
        { name: 'one', opened: false },
        { name: 'two', opened: true },
      ]);
    });

    it('says when Claude did not open', async () => {
      const { controller, ui, last } = await setup(served('pdf'));
      vi.mocked(ui.openInClaude).mockRejectedValue(new Error('HTTP 500'));
      await controller.openPackage('pdf@agenteca');
      await controller.receive(chat('claude-app'));
      expect(last('panel')!.error).toContain('could not be opened with Claude');
      expect(last('panel')!.done).toBeUndefined();
    });
  });

  it('opens only https links', async () => {
    const { controller, ui } = await setup();
    await controller.receive({ type: 'openWeb', url: 'file:///etc/passwd' });
    await controller.receive({ type: 'openWeb', url: 'https://agenteca.org/packages/pdf' });
    await controller.receive({ type: 'getGit' });
    expect(ui.openExternal).toHaveBeenCalledTimes(2);
    expect(ui.openExternal).toHaveBeenCalledWith('https://agenteca.org/packages/pdf');
  });

  it('closes the package, and drops the answer of a package closed meanwhile', async () => {
    let release!: () => void;
    const slow = vi.fn(() => new Promise<InfoData>((resolve) => (release = () => resolve(info))));
    const { controller, last } = await setup({ info: slow });
    const opening = controller.receive({ type: 'open', ref: 'pdf@agenteca' });
    await controller.receive({ type: 'close' });
    release();
    await opening;
    expect(last('panel')).toBeNull();
  });

  const code = { userCode: 'ABCD-1234', verificationUri: 'https://github.com/login/device', expiresAt: '' };
  const spaces = vi.fn(async () => ({
    accounts: [{ registry: 'agenteca', url: 'https://agenteca.org', login: 'bob' }],
    spaces: [],
    unread: [],
  }));
  const later = <T>() => {
    let done!: (value: T) => void;
    let fail!: (e: unknown) => void;
    const promise = new Promise<T>((resolve, reject) => ((done = resolve), (fail = reject)));
    return { promise, done, fail };
  };

  it('signs in when an extension of a private space asks for it, then shows that extension', async () => {
    const agreed = later<unknown>();
    const read = vi
      .fn()
      .mockRejectedValueOnce(new UserError('sign in first ("ahub login")', 'AUTH_REQUIRED'))
      .mockResolvedValue({ ...info, name: 'invoices', space: { slug: 'acme-1a2b3c4d', name: 'Acme' } });
    const nobody = vi.fn(async () => ({ accounts: [], spaces: [], unread: [] }));
    const { controller, ui, last, service } = await setup({
      info: read,
      spaces: nobody,
      beginLogin: vi.fn(async () => code),
      finishLogin: vi.fn(() => agreed.promise),
    });
    await controller.openLinked({ packages: ['invoices@acme-1a2b3c4d'] });
    expect(last('panel')).toMatchObject({ signIn: true });
    expect(last('panel')!.error).not.toContain('ahub login');
    const signing = controller.receive({ type: 'signIn' });
    await vi.waitFor(() => expect(last('panel')!.account?.code?.text).toBe('ABCD-1234'));
    await controller.receive({ type: 'openGitHub' });
    expect(ui.copyText).toHaveBeenCalledWith('ABCD-1234');
    expect(ui.openExternal).toHaveBeenCalledWith('https://github.com/login/device');
    agreed.done({});
    await signing;
    expect(service.search).toHaveBeenCalled();
    expect(last('panel')!.pkg).toMatchObject({ name: 'invoices', space: 'Acme' });
    expect(last('panel')).not.toHaveProperty('account');
  });

  it('waits for GitHub whatever the user looks at, and stops when they cancel', async () => {
    const agreed = later<unknown>();
    let signal: AbortSignal | undefined;
    const { controller, last } = await setup({
      spaces,
      beginLogin: vi.fn(async () => code),
      finishLogin: vi.fn((s: AbortSignal) => ((signal = s), agreed.promise)),
    });
    const signing = controller.receive({ type: 'signIn' });
    await vi.waitFor(() => expect(last('panel')!.account?.code).toBeDefined());
    await controller.receive({ type: 'open', ref: 'pdf@agenteca' });
    expect(signal!.aborted).toBe(false);
    await controller.receive({ type: 'settings' });
    expect(last('panel')!.account!.code!.text).toBe('ABCD-1234');
    await controller.receive({ type: 'cancelSignIn' });
    expect(signal!.aborted).toBe(true);
    expect(last('panel')!.account).not.toHaveProperty('code');
    agreed.fail(new Error('aborted'));
    await signing;
    expect(last('panel')).not.toHaveProperty('error');
  });

  const site = 'https://agenteca.acme.example';
  const siteCode = {
    userCode: 'BCDF-GHJK',
    verificationUri: `${site}/activate`,
    expiresAt: '',
    server: site,
  };

  it('signs in to the site of a company from a link, then shows the extension of the link', async () => {
    const agreed = later<unknown>();
    const accounts: unknown[] = [];
    const { controller, ui, last, service } = await setup({
      info: vi.fn(async () => ({ ...info, name: 'invoices' })),
      spaces: vi.fn(async () => ({ accounts, spaces: [], unread: [] })),
      beginLogin: vi.fn(async () => siteCode),
      finishLogin: vi.fn(() => agreed.promise),
    });
    const link = { packages: ['space:acme-1a2b3c4d/12'], server: site };
    await controller.openLinked(link);
    // Nothing is sent to an address that only a link gave.
    expect(last('panel')!.account).toMatchObject({ server: site, asked: true });
    expect(service.beginLogin).not.toHaveBeenCalled();
    const signing = controller.receive({ type: 'signIn', server: site });
    await vi.waitFor(() => expect(last('panel')!.account?.code?.place).toBe('agenteca.acme.example'));
    expect(service.beginLogin).toHaveBeenCalledWith(site, false);
    await controller.receive({ type: 'openGitHub' });
    expect(ui.openExternal).toHaveBeenCalledWith(`${site}/activate`);
    agreed.done({});
    await signing;
    expect(service.finishLogin).toHaveBeenCalledWith(expect.anything(), site);
    expect(last('panel')!.pkg).toMatchObject({ name: 'invoices' });

    // Signed in there: the next link opens at once.
    accounts.push({ url: site, login: 'lea@acme.example', registry: 'acme' });
    await controller.openLinked(link);
    expect(last('panel')!.pkg).toMatchObject({ name: 'invoices' });
    await controller.receive({ type: 'settings' });
    expect(last('panel')!.account).not.toHaveProperty('server');
  });

  it('changes the code for the one of a work account, and still shows what was asked for', async () => {
    const agreed = later<unknown>();
    const signals: AbortSignal[] = [];
    const work = { ...siteCode, server: undefined };
    let known = false;
    const { controller, last, service } = await setup({
      info: vi.fn(async () =>
        known ? { ...info, name: 'invoices' } : Promise.reject(new UserError('sign in', 'AUTH_REQUIRED')),
      ),
      spaces: vi.fn(async () => ({ accounts: [], spaces: [], unread: [] })),
      beginLogin: vi.fn(async (_server?: string, w?: boolean) => (w ? work : { ...code, workToo: true })),
      finishLogin: vi.fn((s: AbortSignal) => (signals.push(s), agreed.promise)),
    });
    await controller.openLinked({ packages: ['invoices@acme-1a2b3c4d'] });
    const github = controller.receive({ type: 'signIn' });
    await vi.waitFor(() => expect(last('panel')!.account?.code).toMatchObject({ workToo: true }));
    const signing = controller.receive({ type: 'workSignIn' });
    await vi.waitFor(() => expect(last('panel')!.account?.code?.text).toBe('BCDF-GHJK'));
    expect(last('panel')!.account!.code).not.toHaveProperty('workToo');
    expect(service.beginLogin).toHaveBeenLastCalledWith(undefined, true);
    expect(signals.map((s) => s.aborted)).toEqual([true, false]);
    known = true;
    agreed.done({});
    await Promise.all([github, signing]);
    expect(last('panel')!.pkg).toMatchObject({ name: 'invoices' });
    // Nothing is waited for any more: there is no code to change.
    await controller.receive({ type: 'workSignIn' });
    expect(service.beginLogin).toHaveBeenCalledTimes(2);
  });

  it('keeps the address typed when there is no site there', async () => {
    const { controller, last } = await setup({
      spaces: vi.fn(async () => ({ accounts: [], spaces: [], unread: [] })),
      beginLogin: vi.fn(async () => Promise.reject(new UserError('no Agenteca server there', 'NOT_FOUND'))),
    });
    await controller.receive({ type: 'signIn', server: ' agenteca.acme.exemple ' });
    expect(last('panel')).toMatchObject({
      error: 'no Agenteca server there',
      account: { server: 'agenteca.acme.exemple' },
    });
    expect(last('panel')).not.toHaveProperty('busy');
  });

  it('goes back to the site where the sign-in has ended', async () => {
    const accounts = [{ url: site, login: 'lea@acme.example', registry: 'acme', expired: true as const }];
    const { controller, last, service } = await setup({
      info: vi.fn(async () => Promise.reject(new UserError('sign in again', 'AUTH_REQUIRED'))),
      spaces: vi.fn(async () => ({ accounts, spaces: [], unread: [] })),
      beginLogin: vi.fn(async () => siteCode),
      finishLogin: vi.fn(async () => ({})),
    });
    await controller.openLinked({ packages: ['invoices@acme-1a2b3c4d'] });
    expect(last('panel')).toMatchObject({ signIn: true });
    await controller.receive({ type: 'signIn' });
    expect(service.beginLogin).toHaveBeenCalledWith(site, false);
  });

  it('says when the sign-in is refused, signs out, and looks for new spaces only when asked', async () => {
    spaces.mockClear();
    const { controller, last, service } = await setup({
      spaces,
      beginLogin: vi.fn(async () => code),
      finishLogin: vi.fn(async () => Promise.reject(new UserError('refused', 'AUTH_REQUIRED'))),
      logout: vi.fn(async () => ({})),
    });
    await controller.receive({ type: 'signIn' });
    expect(last('panel')!.error).toContain('was refused');
    expect(last('panel')!.account).not.toHaveProperty('code');
    await controller.receive({ type: 'signOut', registry: 'agenteca' });
    expect(service.logout).toHaveBeenCalledWith('agenteca');
    // Opened by itself, the app asks no server about someone who had no space there.
    expect(spaces.mock.calls.every(([ask]: unknown[]) => !ask)).toBe(true);
    await controller.receive({ type: 'readSpaces' });
    expect(spaces).toHaveBeenLastCalledWith(true);
  });
});
