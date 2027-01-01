import type {
  ChangeData,
  ContentChangeData,
  InfoData,
  InstalledPackageData,
  PlannedPackage,
} from '@agenteca/cli/client';
import { language, plural, t } from './l10n';
import type { ChangeView, Line, PackageView, PlanView, Run } from './protocol';
import { toolInSentence } from './tools';

/**
 * What an extension brings, whether it is safe and what a plan does, in everyday words. The exact
 * commands, files and findings stay one click away: nothing said here replaces them.
 */

/** "Claude Code, Codex and Cursor", in the language of the app. */
export const joinNames = (names: readonly string[]): string =>
  new Intl.ListFormat(language(), { type: 'conjunction' }).format(names);

/** The first names, then how many more there are. */
function someNames(names: readonly string[], max = 5): string {
  const more = names.length - max;
  return more > 0 ? `${names.slice(0, max).join(', ')} (+${more})` : names.join(', ');
}

/** What the user asked to add, copy or remove, with its clear name when its catalog has one. */
export interface Asked {
  name: string;
  title?: string | undefined;
}

/** The clear name of an installed or planned extension, by its identity. */
export type TitleOf = (identity: string) => string | undefined;

/** How a sentence calls an extension: its clear name in quotation marks, else its technical name. */
export const called = (x: Asked): string => (x.title ? t('“{0}”', [x.title]) : x.name);

/** What an extension contains, with what it starts and connects to already counted. */
export interface Content {
  skills: string[];
  agents: string[];
  commands: string[];
  instructions: string[];
  hooks: string[];
  mcpServers: string[];
  scripts: string[];
  /** Automations and MCP servers started on the computer. */
  programs: number;
  /** MCP servers reached over the network. */
  services: number;
}

export function whatItAdds(c: Content): PackageView['adds'] {
  return [
    {
      title: plural(c.skills.length, '{0} skill|{0} skills'),
      text: t('Skills are instructions your assistant follows on its own when a task calls for them.'),
      names: c.skills,
      runs: false,
    },
    {
      title: plural(c.agents.length, '{0} agent|{0} agents'),
      text: t('Agents are specialised assistants your tool can hand a task to.'),
      names: c.agents,
      runs: false,
    },
    {
      title: plural(c.commands.length, '{0} command|{0} commands'),
      text: t('Commands are shortcuts you type yourself in the conversation, starting with /.'),
      names: c.commands,
      runs: false,
    },
    {
      title: plural(c.instructions.length, '{0} instruction|{0} instructions'),
      text: t('Instructions are rules your assistant keeps in mind in this project.'),
      names: c.instructions,
      runs: false,
    },
    {
      title: plural(c.hooks.length, '{0} automation|{0} automations'),
      text: t('Automations run a command by themselves at given moments, for example after each change.'),
      names: c.hooks,
      runs: true,
    },
    {
      title: plural(c.mcpServers.length, '{0} MCP server|{0} MCP servers'),
      text: t('MCP servers give your assistant new abilities, such as reaching an online service.'),
      names: c.mcpServers,
      runs: c.mcpServers.length > c.services,
    },
    {
      title: plural(c.scripts.length, '{0} script|{0} scripts'),
      text: t('Scripts are small programs your assistant can run during a task you give it.'),
      names: c.scripts.map((path) => path.replace(/^.*\//, '')),
      runs: false,
    },
  ].filter((k) => k.names.length > 0);
}

/** What the automatic check says, in one sentence. */
function scanLine(scan: InfoData['scan']): Line {
  if (scan.blocked)
    return {
      tone: 'danger',
      text: t('We found a serious problem: Agenteca blocks its installation.'),
    };
  const points = scan.summary.critical + scan.summary.warning + scan.summary.info;
  if (points > 0)
    return {
      tone: scan.summary.critical + scan.summary.warning > 0 ? 'warning' : 'ok',
      text: plural(
        points,
        'Our security check noticed {0} unusual thing: have a look before installing.|Our security check noticed {0} unusual things: have a look before installing.',
      ),
    };
  return {
    tone: 'ok',
    text: t('Our security check found nothing suspicious.'),
    detail: t(
      'It looks for known traps: hidden text, dangerous commands, attempts to deceive your assistant.',
    ),
  };
}

/** What runs on the computer: programs by themselves, scripts when asked, or nothing at all. */
function runLines(c: { programs: number; services: number; scripts: number }): Line[] {
  const lines: Line[] = [];
  if (c.programs > 0)
    lines.push({
      tone: 'warning',
      text: plural(
        c.programs,
        'It can start {0} program on your computer.|It can start {0} programs on your computer.',
      ),
    });
  // With programs, they are said above; the scripts are among what the extension adds.
  if (c.scripts > 0 && c.programs === 0)
    lines.push({
      tone: 'ok',
      text: t('It contains small programs.'),
      detail: t('Your assistant may use them to do what you ask. They never start by themselves.'),
    });
  else if (c.programs === 0)
    lines.push({
      tone: 'ok',
      text:
        c.services > 0
          ? t('It starts nothing on your computer.')
          : t('It is only text: it starts nothing on your computer.'),
    });
  if (c.services > 0)
    lines.push({
      tone: 'info',
      text: plural(
        c.services,
        'It connects your assistant to {0} online service.|It connects your assistant to {0} online services.',
      ),
      detail: t('What your assistant sends there follows the rules of each service.'),
    });
  return lines;
}

/** What is refused is not said to be harmless: a text that starts nothing can still give away your keys. */
const notReassuring = (lines: Line[]): Line[] => lines.filter((l) => l.tone !== 'ok');

export function safetyLines(c: Content, scan: InfoData['scan']): Line[] {
  const lines: Line[] = [
    scanLine(scan),
    ...runLines({ ...c, scripts: c.scripts.length }),
    {
      tone: 'ok',
      text: t('You decide.'),
      detail: t('Nothing is installed without your agreement, and you can remove it whenever you like.'),
    },
  ];
  return scan.blocked ? notReassuring(lines) : lines;
}

const written = (plan: ChangeData): number =>
  plan.files.filter((f) => f.action !== 'unchanged').length +
  plan.configFiles.filter((f) => f.action !== 'unchanged').length;

/** What a plan does, in a few sentences: for whom, how much, what runs. */
export function planSummary(
  kind: PlanView['kind'],
  plan: ChangeData & { notes?: string[] },
  runs: readonly Run[],
  /** What the user asked to add, copy or remove. */
  wanted: readonly Asked[],
  titleOf: TitleOf = () => undefined,
): Line[] {
  const names = wanted.map(called);
  const asked = plan.packages.filter(
    (p) => p.change !== 'unchanged' || wanted.some((w) => w.name === p.name),
  );
  const needed = asked
    .filter((p) => !p.direct && p.change === 'added')
    .map((p) => called({ name: p.name, title: titleOf(p.identity) }));
  const lines: Line[] = [];
  if (kind === 'add')
    lines.push({
      tone: 'info',
      text: t('Adds {0} to {1}.', [
        someNames(names),
        joinNames((plan.appliesTo ?? plan.targets).map(toolInSentence)),
      ]),
      ...(needed.length > 0 ? { detail: t('With what it needs to work: {0}.', [someNames(needed)]) } : {}),
    });
  if (kind === 'remove') lines.push({ tone: 'info', text: t('Removes {0}.', [someNames(names)]) });
  if (kind === 'copy') {
    // The tools that gain something: the others keep what they have.
    const gained = [...new Set(plan.files.filter((f) => f.action === 'create').flatMap((f) => f.targets))];
    if (gained.length > 0)
      lines.push({
        tone: 'info',
        text: t('Copies {0} to {1}.', [someNames(names), joinNames(gained.map(toolInSentence))]),
        detail: t(
          'The originals stay where they are. If you change one later, open it in My extensions and choose Update to copy the change.',
        ),
      });
  }
  const files = written(plan);
  if (files > 0)
    lines.push({
      tone: 'info',
      text: plural(
        files,
        'Adds or changes {0} file in the folders of these tools.|Adds or changes {0} files in the folders of these tools.',
      ),
    });
  const removals = plan.removals.filter((r) => r.action !== 'missing').length;
  if (removals > 0)
    lines.push({
      tone: 'info',
      text: plural(
        removals,
        'Deletes {0} file that Agenteca had added.|Deletes {0} files that Agenteca had added.',
      ),
    });
  if ((kind === 'add' || kind === 'copy') && asked.length > 0) {
    const services = runs.filter((r) => r.service);
    lines.push(
      ...runLines({
        programs: runs.length - services.length,
        // The address of a service can be written in two ways, according to the tool.
        services: new Set(services.map((r) => r.name)).size,
        scripts: asked.reduce((n, p) => n + (p.contents.scripts?.length ?? 0), 0),
      }),
    );
  }
  for (const note of plan.notes ?? []) lines.push({ tone: 'info', text: note });
  if (kind !== 'remove') lines.push(scanLine(plan.scan));
  return plan.scan.blocked ? notReassuring(lines) : lines;
}

/** One sentence for each script, automation or service; one for all that is only read. */
function changeLines(changes: NonNullable<PlannedPackage['changes']>): Line[] {
  const { items, files } = changes;
  const lines: Line[] = [];
  const of = (kind: ContentChangeData['kind'], change: ContentChangeData['change']) =>
    items.filter((i) => i.kind === kind && i.change === change);
  const fileNames = (list: ContentChangeData[]) => someNames(list.map((i) => i.name));
  const push = (line: Line | false | undefined) => {
    if (line) lines.push(line);
  };

  const added = of('script', 'added');
  push(
    added.length > 0 && {
      tone: 'warning',
      text: plural(
        added.length,
        'Adds {0} script your assistant can run.|Adds {0} scripts your assistant can run.',
      ),
      detail: fileNames(added),
      code: true,
    },
  );
  for (const h of of('hook', 'added'))
    lines.push({
      tone: 'warning',
      text: t('Adds an automation, a command that runs by itself: {0}.', [h.name]),
      ...(h.detail ? { detail: h.detail, code: true } : {}),
    });
  for (const m of of('mcp', 'added'))
    lines.push({
      tone: 'warning',
      text: m.online
        ? t('Connects to a new online service: {0}.', [m.name])
        : t('Starts a new program on your computer: {0}.', [m.name]),
      ...(m.detail ? { detail: m.detail, code: true } : {}),
    });
  for (const c of [...of('hook', 'changed'), ...of('mcp', 'changed')]) {
    const moved = c.previousDetail !== undefined;
    lines.push({
      tone: moved ? 'warning' : 'info',
      text: !moved
        ? t('Changes the settings of {0}.', [c.name])
        : c.online
          ? t('{0} now connects to another address.', [c.name])
          : t('{0} now runs another command.', [c.name]),
      ...(moved && c.detail ? { detail: `${c.previousDetail} → ${c.detail}`, code: true } : {}),
    });
  }
  const rewritten = of('script', 'changed');
  push(
    rewritten.length > 0 && {
      tone: 'info',
      text: plural(rewritten.length, 'Changes {0} script.|Changes {0} scripts.'),
      detail: fileNames(rewritten),
      code: true,
    },
  );

  const read = items.filter((i) => ['skill', 'agent', 'command', 'instruction'].includes(i.kind));
  const names = (change: ContentChangeData['change']) =>
    someNames(read.filter((i) => i.change === change).map((i) => i.name));
  if (names('added')) lines.push({ tone: 'info', text: t('Adds to your assistant: {0}.', [names('added')]) });
  if (names('changed'))
    lines.push({ tone: 'info', text: t('Changes what your assistant reads: {0}.', [names('changed')]) });
  const dropped = of('script', 'removed');
  push(
    dropped.length > 0 && {
      tone: 'info',
      text: plural(dropped.length, 'Removes {0} script.|Removes {0} scripts.'),
      detail: fileNames(dropped),
      code: true,
    },
  );
  const gone = items.filter((i) => i.change === 'removed' && i.kind !== 'script').map((i) => i.name);
  if (gone.length > 0) lines.push({ tone: 'info', text: t('Removes: {0}.', [someNames(gone)]) });

  const touched = files.added.length + files.changed.length + files.removed.length;
  if (items.length === 0)
    lines.push(
      touched === 0
        ? {
            tone: 'ok',
            text: t('Nothing changes in this extension.'),
            detail: t('Only the rest of its repository has moved on.'),
          }
        : {
            tone: 'ok',
            text: t('Only accompanying files change.'),
            detail: someNames([...files.changed, ...files.added, ...files.removed]),
            code: true,
          },
    );
  else if (!lines.some((l) => l.tone === 'warning'))
    lines.push({ tone: 'ok', text: t('No new script, no new program and no new online service.') });
  return lines;
}

/** What an update changes, extension by extension; what runs or connects comes first. */
export function changesView(
  plan: ChangeData,
  installed: InstalledPackageData[],
  titleOf: TitleOf = () => undefined,
): ChangeView[] {
  const label = (p: { resolvedTag?: string; version?: string; commit?: string }) =>
    p.resolvedTag ?? p.version ?? p.commit?.slice(0, 7);
  return plan.packages
    .filter((p) => p.change === 'updated')
    .map((p) => {
      const before = installed.find((i) => i.identity === p.identity);
      const versions = [before && label(before), label(p)];
      const title = titleOf(p.identity);
      return {
        name: p.name,
        ...(title ? { title } : {}),
        ...(versions[0] && versions[1] && versions[0] !== versions[1]
          ? { versions: versions.join(' → ') }
          : {}),
        lines: p.changes
          ? changeLines(p.changes)
          : [
              {
                tone: 'info' as const,
                text: t(
                  'What changes cannot be said in detail: the version installed could not be read again.',
                ),
              },
            ],
        ...(p.changes?.compareUrl ? { url: p.changes.compareUrl } : {}),
      };
    });
}
