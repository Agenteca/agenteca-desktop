/**
 * Script of the Agenteca window: the list on the left, the open extension on the right. It receives
 * plain data from the main process and writes it into the page as text: nothing coming from a
 * extension is ever parsed as HTML. The look follows the "Vitrine" style of the catalog site.
 */
import type {
  AccountView,
  Boot,
  Card,
  ContextState,
  CheckView,
  CopyView,
  FromWebview,
  Line,
  PackCard,
  PackageView,
  PanelState,
  PlanView,
  SelectionView,
  SidebarState,
  ToolId,
  ToWebview,
} from '../src/protocol';
import { NAMED_TOOLS, toolLabel, TOOLS } from '../src/tools';
import type { webviewStrings } from '../src/view-model';

/** Given by the preload script: the only door to the app. */
declare global {
  interface Window {
    agenteca: {
      boot(): Promise<Boot>;
      post(message: FromWebview): void;
      onMessage(listener: (message: ToWebview) => void): void;
    };
  }
}
const bridge = window.agenteca;
const vscode = { postMessage: (message: FromWebview) => bridge.post(message) };
let s!: ReturnType<typeof webviewStrings>;
const top = document.getElementById('top')!;
const listEl = document.getElementById('list')!;
const detailEl = document.getElementById('detail')!;
let context: ContextState | undefined;

/** Main tools, always shown; the others appear once chosen, or when the whole list is opened. */
const MAIN_TOOLS: ToolId[] = ['claude', 'codex', 'copilot', 'cursor', 'gemini'];
let allToolsOpen = false;

/** Pills of the tools, with a last pill that opens or closes the whole list. */
function toolPills(
  selected: readonly string[],
  toggle: (id: ToolId) => void,
  redraw: () => void,
  tools: typeof TOOLS = TOOLS,
): HTMLElement {
  const shown = allToolsOpen
    ? tools
    : tools.filter((tool) => MAIN_TOOLS.includes(tool.id) || selected.includes(tool.id));
  const hidden = tools.length - shown.length;
  return h(
    'div',
    { class: 'pills', role: 'group', 'aria-label': s.tools },
    ...shown.map((tool) =>
      h(
        'button',
        { class: 'pill', 'aria-pressed': String(selected.includes(tool.id)), onclick: () => toggle(tool.id) },
        h('span', { class: `dot ${tool.id}` }),
        tool.label,
      ),
    ),
    allToolsOpen || hidden > 0
      ? h(
          'button',
          {
            class: 'pill more',
            'aria-expanded': String(allToolsOpen),
            onclick: () => {
              allToolsOpen = !allToolsOpen;
              redraw();
            },
          },
          allToolsOpen ? s.fewerTools : `${s.moreTools} (${hidden})`,
        )
      : null,
  );
}

type Child = Node | string | null | undefined | false;
/** Builds an element; text children are added as text, never as HTML. */
function h(tag: string, props: Record<string, unknown> = {}, ...children: Child[]): HTMLElement {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false || v === null) continue;
    if (k === 'class') el.className = String(v);
    // Through the CSS object model: a style attribute would be refused by the content policy.
    else if (k === 'style') el.style.cssText = String(v);
    else if (k.startsWith('on') && typeof v === 'function')
      el.addEventListener(k.slice(2), v as EventListener);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

/** Replaces the content of an element, skipping empty children. */
function fill(el: HTMLElement, ...children: Child[]): void {
  el.replaceChildren(
    ...children.filter((c): c is Node | string => c !== null && c !== undefined && c !== false),
  );
}

function hue(name: string): number {
  let n = 0;
  for (const ch of name) n = (n * 31 + ch.codePointAt(0)!) % 360;
  return n;
}
function icon(name: string, large = false): HTMLElement {
  const words = name.split(/[-_.\s]+/).filter((w) => w && w.toLowerCase() !== 'agenteca');
  const letters =
    words
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join('') || name.slice(0, 1).toUpperCase();
  const n = hue(name);
  return h(
    'span',
    {
      class: large ? 'icon large' : 'icon',
      'aria-hidden': 'true',
      style: `background:linear-gradient(135deg,hsl(${n} 70% 48%),hsl(${(n + 40) % 360} 75% 45%))`,
    },
    letters,
  );
}
/** The tools of an extension as coloured dots; one that works with every tool says so in words. */
const dots = (tools: ToolId[]) =>
  NAMED_TOOLS.every((tool) => tools.includes(tool.id))
    ? h(
        'span',
        { class: 'dots all', title: TOOLS.map((tool) => tool.label).join(', ') },
        h('span', { class: 'dot all' }),
        format(s.everyTool, String(NAMED_TOOLS.length)),
      )
    : h(
        'span',
        { class: 'dots' },
        ...tools.map((t) => h('span', { class: `dot ${t}`, title: toolLabel(t) })),
      );

// --- Sidebar -----------------------------------------------------------------

let sidebar: SidebarState | undefined;
let typing: number | undefined;

function actionButton(card: Card): HTMLElement {
  const send = (action: 'install' | 'update' | 'remove') => (e: Event) => {
    e.stopPropagation();
    vscode.postMessage({ type: 'act', ref: card.ref, action });
  };
  if (card.action === 'install')
    return h('button', { class: 'mini accent', onclick: send('install') }, s.install);
  if (card.action === 'update')
    return h('button', { class: 'mini accent', onclick: send('update') }, s.update);
  if (card.action === 'remove') return h('button', { class: 'mini', onclick: send('remove') }, s.remove);
  return h('span', { class: 'mini ok' }, `✓ ${s.installed}`);
}

const format = (message: string, ...args: string[]): string =>
  message.replace(/\{(\d+)\}/g, (_, i: string) => args[Number(i)] ?? '');

/** Rating, GitHub stars and installs of a catalog card, in the language of the editor. */
function popularity(card: Card): HTMLElement[] {
  const lang = document.documentElement.lang || 'en';
  const compact = new Intl.NumberFormat(lang, { notation: 'compact', maximumFractionDigits: 1 });
  const out: HTMLElement[] = [];
  if (card.rating) {
    const avg = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(
      card.rating.average,
    );
    const label = format(s.rated, avg, compact.format(card.rating.count));
    out.push(h('span', { class: 'pop', title: label, 'aria-label': label }, `★ ${avg}`));
  }
  if (card.stars) {
    const label = format(s.ghStars, new Intl.NumberFormat(lang).format(card.stars));
    out.push(
      h('span', { class: 'pop', title: label, 'aria-label': label }, `☆ ${compact.format(card.stars)}`),
    );
  }
  if (card.installs) {
    const label = format(s.installCount, new Intl.NumberFormat(lang).format(card.installs));
    out.push(
      h('span', { class: 'pop', title: label, 'aria-label': label }, `↓ ${compact.format(card.installs)}`),
    );
  }
  return out;
}

function cardItem(card: Card): HTMLElement {
  const open = () => vscode.postMessage({ type: 'open', ref: card.ref });
  return h(
    'li',
    {},
    h(
      'div',
      {
        class: 'item',
        role: 'button',
        tabindex: '0',
        title: card.description,
        onclick: open,
        onkeydown: (e: KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            open();
          }
        },
      },
      icon(card.name),
      h(
        'span',
        { class: 'body' },
        h('b', {}, card.title ?? card.name),
        h('span', { class: 'desc' }, card.description),
        h(
          'span',
          { class: 'meta' },
          card.space && h('span', { class: 'space' }, card.space),
          card.tools.length > 0 && dots(card.tools),
          [card.title && card.name, card.meta].filter(Boolean).join(' · '),
          ...popularity(card),
        ),
      ),
      h('span', { class: 'act' }, actionButton(card)),
    ),
  );
}

/** A pack of the list: it opens its extensions, to install together. */
const packItem = (pack: PackCard): HTMLElement =>
  h(
    'li',
    {},
    h(
      'button',
      {
        class: 'item pack',
        title: pack.description,
        onclick: () => vscode.postMessage({ type: 'openPack', ref: pack.ref }),
      },
      icon(pack.name),
      h(
        'span',
        { class: 'body' },
        h('b', {}, pack.title),
        h('span', { class: 'desc' }, pack.description),
        h('span', { class: 'meta' }, pack.meta),
      ),
    ),
  );

/** Uses of the catalog (its tags), to explore it like the home page of the site. */
function usageChips(state: SidebarState): HTMLElement {
  return h(
    'div',
    { class: 'usages' },
    h('p', { class: 'usages-title' }, s.usagesTitle),
    h(
      'div',
      { class: 'pills', role: 'group', 'aria-label': s.usagesTitle },
      ...(state.usages ?? []).map((u) =>
        h(
          'button',
          {
            class: 'pill',
            'aria-pressed': String(state.usage === u.tag),
            onclick: () =>
              vscode.postMessage({ type: 'usage', tag: state.usage === u.tag ? undefined : u.tag }),
          },
          u.label,
          h('span', { class: 'count' }, String(u.count)),
        ),
      ),
    ),
  );
}

/** No catalog answered: the reason in plain words, a way to try again, the technical reason in small print. */
const unreachableBlock = (u: NonNullable<SidebarState['unreachable']>): HTMLElement =>
  h(
    'div',
    { class: 'pad', role: 'alert' },
    h('p', {}, u.text),
    h('p', { class: 'muted' }, u.note),
    h(
      'div',
      { class: 'actions' },
      h('button', { class: 'btn accent', onclick: () => vscode.postMessage({ type: 'refresh' }) }, u.again),
    ),
    h('p', { class: 'muted small' }, u.detail),
  );

function renderSidebar(state: SidebarState): void {
  sidebar = state;
  const active = document.activeElement?.id;
  const search = h('input', {
    id: 'q',
    type: 'search',
    placeholder: s.search,
    'aria-label': s.search,
    value: state.query,
    oninput: (e: Event) => {
      window.clearTimeout(typing);
      const query = (e.target as HTMLInputElement).value;
      typing = window.setTimeout(
        () => vscode.postMessage({ type: 'search', query, tools: state.tools }),
        300,
      );
    },
  }) as HTMLInputElement;
  const pills = toolPills(
    state.tools,
    (id) => {
      const tools = state.tools.includes(id) ? state.tools.filter((x) => x !== id) : [...state.tools, id];
      vscode.postMessage({ type: 'search', query: search.value, tools });
    },
    () => renderSidebar(state),
  );
  const tab = (id: SidebarState['tab'], label: string, count?: number) =>
    h(
      'button',
      {
        role: 'tab',
        'aria-selected': String(state.tab === id),
        onclick: () => vscode.postMessage({ type: 'tab', tab: id }),
      },
      label,
      count ? h('span', { class: 'count' }, String(count)) : null,
    );
  const list = {
    catalog: () => state.catalog.map(cardItem),
    packs: () => state.packs.map(packItem),
    installed: () => state.installed.map(cardItem),
    updates: () => state.updates.map(cardItem),
  }[state.tab]();
  // What is installed is read on the computer: only the other lists need the catalog.
  // While it is read again, “Loading…” shows that the button did something.
  const offline = state.tab === 'installed' || state.loading ? undefined : state.unreachable;
  const empty = {
    catalog: s.noResult,
    packs: s.noPack,
    installed: context?.scope === 'project' ? s.nothingInstalled : s.nothingInstalledUser,
    updates: s.upToDate,
  }[state.tab];
  fill(
    listEl,
    h(
      'div',
      { class: 'pad' },
      h('div', { class: 'search' }, search),
      state.tab === 'catalog' && pills,
      state.tab === 'catalog' && (state.usages ?? []).length > 1 ? usageChips(state) : null,
      h(
        'div',
        { class: 'tabs', role: 'tablist' },
        tab('catalog', s.explore),
        tab('packs', s.packsTab),
        tab('installed', s.installedTab, state.installed.length),
        tab('updates', s.updatesTab, state.updates.length),
      ),
    ),
    state.error ? h('p', { class: 'notice danger', role: 'alert' }, state.error) : null,
    state.alert
      ? h(
          'div',
          { class: 'notice danger', role: 'status' },
          h('p', {}, state.alert),
          h('button', { class: 'mini', onclick: () => vscode.postMessage({ type: 'check' }) }, s.check),
        )
      : null,
    offline ? unreachableBlock(offline) : null,
    ...state.warnings.map((w) => h('p', { class: 'notice warning' }, w)),
    ...(state.tab === 'catalog' || state.tab === 'packs' ? state.limits : []).map((l) =>
      h('p', { class: 'notice' }, l),
    ),
    state.tab === 'updates' && state.updates.length > 1
      ? h(
          'div',
          { class: 'pad' },
          h(
            'button',
            { class: 'mini accent wide', onclick: () => vscode.postMessage({ type: 'updateAll' }) },
            s.updateAll,
          ),
        )
      : null,
    state.tab === 'installed'
      ? h(
          'div',
          { class: 'pad side-actions' },
          state.installed.length > 0 &&
            h('button', { class: 'mini', onclick: () => vscode.postMessage({ type: 'check' }) }, s.check),
          state.installed.length > 0 &&
            h('button', { class: 'mini', onclick: () => vscode.postMessage({ type: 'share' }) }, s.share),
          h(
            'button',
            { class: 'mini', onclick: () => vscode.postMessage({ type: 'copySkills' }) },
            s.copySkills,
          ),
        )
      : null,
    state.loading && list.length === 0
      ? h('p', { class: 'muted pad' }, s.loading)
      : list.length === 0
        ? // Without the catalog, “No extension found” would read as the reason.
          offline
          ? null
          : h('p', { class: 'muted pad' }, empty)
        : h('ul', { class: 'list' }, ...list),
  );
  if (active === 'q') {
    search.focus();
    search.setSelectionRange(search.value.length, search.value.length);
  }
}

// --- Extension panel ---------------------------------------------------------

let panelTab: 'overview' | 'technical' = 'overview';
let selectedFile: string | undefined;
let lastAction: 'install' | 'update' | 'remove' = 'install';

const SIGNS = { ok: '✓', info: 'i', warning: '!', danger: '!' } as const;

/** Plain sentences, each with a sign for its tone. */
function lineList(lines: Line[]): HTMLElement {
  return h(
    'ul',
    { class: 'lines' },
    ...lines.map((l) =>
      h(
        'li',
        {},
        h('span', { class: `tone ${l.tone}`, 'aria-hidden': 'true' }, SIGNS[l.tone]),
        h('div', {}, h('b', {}, l.text), l.detail ? h(l.code ? 'code' : 'p', {}, l.detail) : null),
      ),
    ),
  );
}

const box = (title: string, ...children: Child[]): HTMLElement =>
  h('section', { class: 'box' }, h('h2', {}, title), ...children);

/** What the check found, line by line; nothing when it found nothing. */
function findingsList(scan: PlanView['scan']): HTMLElement | null {
  return scan.findings.length === 0
    ? null
    : h(
        'ul',
        { class: 'findings' },
        ...scan.findings.map((f) => h('li', {}, f.message, h('code', { class: 'where' }, f.where))),
      );
}

/** Exact commands and addresses, as the tools will use them. */
function runsList(runs: PlanView['runs']): HTMLElement {
  return h(
    'ul',
    { class: 'runs' },
    ...runs.map((r) =>
      h(
        'li',
        {},
        h('span', { class: 'sign' }, r.kind === 'hook' ? '⚡' : '▣'),
        h(
          'div',
          {},
          h('b', {}, `${r.kind === 'hook' ? s.automation : s.mcp} ${r.name}`),
          r.tools ? h('span', { class: 'muted' }, ` — ${r.tools}`) : null,
          h('code', {}, r.detail),
        ),
      ),
    ),
  );
}

/**
 * The tools an installation is for: those found are chosen at first; clicking one adds or removes
 * it, and the plan is computed again for the new choice (never applied without the user's click).
 */
function toolChoice(plan: PlanView, redraw: () => void): HTMLElement {
  return h(
    'div',
    { class: 'tool-choice' },
    h('p', {}, h('b', {}, s.planFor), ' ', h('span', { class: 'muted' }, s.planToolsHint)),
    toolPills(
      plan.targets,
      (id) => {
        const targets = plan.targets as ToolId[];
        const tools = targets.includes(id) ? targets.filter((x) => x !== id) : [...targets, id];
        if (tools.length > 0) vscode.postMessage({ type: 'plan', action: 'install', tools });
      },
      redraw,
    ),
  );
}

const planWords = (kind: PlanView['kind']) =>
  ({
    add: { title: s.beforeInstall, apply: s.installNow },
    update: { title: s.beforeUpdate, apply: s.updateNow },
    remove: { title: s.beforeRemove, apply: s.removeNow },
    copy: { title: s.beforeCopy, apply: s.copyNow },
  })[kind];

/** What an update changes, extension by extension. */
function changesList(changes: PlanView['changes']): HTMLElement[] {
  return changes.map((c) =>
    h(
      'section',
      { class: 'change' },
      h('h3', {}, c.title ?? c.name, c.versions ? h('span', { class: 'muted' }, c.versions) : null),
      lineList(c.lines),
      c.url
        ? h(
            'button',
            { class: 'link', onclick: () => vscode.postMessage({ type: 'openWeb', url: c.url! }) },
            `${s.seeDifference} ↗`,
          )
        : null,
    ),
  );
}

let planRunsOpen = false;
let planFilesOpen = false;

function planBlock(plan: PlanView, redraw: () => void): HTMLElement {
  const section = (title: string, items: HTMLElement[]) =>
    items.length === 0
      ? null
      : h(
          'section',
          {},
          h('h4', {}, `${title} (${items.length})`),
          h('ul', { class: 'files-list' }, ...items),
        );
  const sign = { create: '+', update: '~', conflict: '!' } as const;
  const words = planWords(plan.kind);
  const files = plan.write.length + plan.remove.length + plan.config.length;
  return h(
    'section',
    { class: 'plan' },
    h('header', {}, h('b', {}, words.title)),
    plan.empty
      ? h(
          'div',
          { class: 'pad' },
          plan.kind === 'add' ? toolChoice(plan, redraw) : null,
          h('p', {}, plan.kind === 'update' ? s.upToDate : s.nothingToDo),
          plan.kind === 'copy' ? lineList(plan.summary.filter((l) => l.tone === 'info')) : null,
        )
      : h(
          'div',
          { class: 'pad' },
          plan.kind === 'add' ? toolChoice(plan, redraw) : null,
          ...changesList(plan.changes),
          lineList(plan.summary),
          findingsList(plan.scan),
          plan.runs.length > 0
            ? h(
                'details',
                {
                  class: 'plan-files',
                  open: planRunsOpen,
                  ontoggle: (e: Event) => {
                    planRunsOpen = (e.target as HTMLDetailsElement).open;
                  },
                },
                h('summary', {}, `${s.planRuns} (${plan.runs.length})`),
                runsList(plan.runs),
              )
            : null,
          plan.conflicts.length > 0
            ? h(
                'div',
                { class: 'notice warning' },
                h('p', {}, s.conflicts),
                h('ul', {}, ...plan.conflicts.map((c) => h('li', {}, h('code', {}, c)))),
                h(
                  'button',
                  { class: 'mini', onclick: () => vscode.postMessage({ type: 'overwrite' }) },
                  s.overwrite,
                ),
              )
            : null,
          files > 0
            ? h(
                'details',
                {
                  class: 'plan-files',
                  open: planFilesOpen,
                  ontoggle: (e: Event) => {
                    planFilesOpen = (e.target as HTMLDetailsElement).open;
                  },
                },
                h('summary', {}, `${s.everyFile} (${files})`),
                section(
                  s.planWrite,
                  plan.write.map((f) => h('li', { class: f.action }, `${sign[f.action]} ${f.path}`)),
                ),
                section(
                  s.planRemove,
                  plan.remove.map((f) =>
                    h('li', { class: f.conflict ? 'conflict' : 'remove' }, `- ${f.path}`),
                  ),
                ),
                section(
                  s.planConfig,
                  plan.config.map((c) => h('li', { class: 'update' }, `~ ${c.path} — ${c.changes}`)),
                ),
              )
            : null,
        ),
    h(
      'footer',
      {},
      h('button', { class: 'btn', onclick: () => vscode.postMessage({ type: 'cancel' }) }, s.cancel),
      !plan.empty &&
        h(
          'button',
          {
            class: 'btn accent',
            disabled: plan.scan.blocked || plan.conflicts.length > 0,
            onclick: () => vscode.postMessage({ type: 'apply', planHash: plan.planHash }),
          },
          words.apply,
        ),
    ),
  );
}

/** Lines to tick: extensions of a selection, or skills to copy. */
function tickList(
  items: Array<{
    ref: string;
    name: string;
    title?: string;
    description: string;
    checked: boolean;
    note?: string;
    group?: 'task' | 'app';
  }>,
  /** Number of the first line, when the page has other lists. */
  first = 0,
): HTMLElement {
  return h(
    'ul',
    { class: 'ticks' },
    ...items.map((item, i) =>
      h(
        'li',
        {},
        h('input', {
          type: 'checkbox',
          id: `tick-${first + i}`,
          checked: item.checked,
          disabled: item.note !== undefined && !item.checked,
          onchange: () => vscode.postMessage({ type: 'toggle', ref: item.ref }),
        }),
        h(
          'label',
          { for: `tick-${first + i}` },
          icon(item.group === 'app' ? (item.title ?? item.name) : item.name),
          h(
            'span',
            { class: 'body' },
            h('b', {}, item.title ?? item.name),
            item.description ? h('span', { class: 'desc' }, item.description) : null,
            item.note ? h('span', { class: 'note' }, item.note) : null,
          ),
        ),
      ),
    ),
  );
}

/** A pack that tells tasks from software shows them apart; any other is one list. */
function packLists(items: SelectionView['items']): Array<HTMLElement | null> {
  const apps = items.filter((i) => i.group === 'app');
  const tasks = items.filter((i) => i.group !== 'app');
  if (apps.length === 0) return [tickList(items)];
  return [
    tasks.length > 0 ? h('h3', {}, s.packTasks) : null,
    tasks.length > 0 ? tickList(tasks) : null,
    h('h3', {}, s.packApps),
    h('p', { class: 'muted' }, s.packAppsText),
    tickList(apps, tasks.length),
  ];
}

function selectionBlock(selection: SelectionView): HTMLElement {
  const count = selection.items.filter((i) => i.checked).length;
  if (selection.mode !== 'share')
    return h(
      'div',
      {},
      selection.description ? h('p', { class: 'lead' }, selection.description) : null,
      h(
        'p',
        { class: selection.description ? 'muted' : 'lead' },
        selection.mode === 'pack' ? s.packText : s.selectionText,
      ),
      ...packLists(selection.items),
      h(
        'div',
        { class: 'actions end' },
        h(
          'button',
          {
            class: 'btn accent',
            disabled: count === 0,
            onclick: () => {
              lastAction = 'install';
              vscode.postMessage({ type: 'plan', action: 'install' });
            },
          },
          `${s.continue} (${count})`,
        ),
        selection.webUrl &&
          h(
            'button',
            { class: 'btn', onclick: () => vscode.postMessage({ type: 'openWeb', url: selection.webUrl! }) },
            `${s.seeOnAgenteca} ↗`,
          ),
      ),
    );
  return h(
    'div',
    {},
    h('p', { class: 'lead' }, selection.items.length > 0 ? s.shareText : s.shareNothing),
    selection.items.length > 0 ? tickList(selection.items) : null,
    selection.left ? h('p', { class: 'muted' }, format(s.shareLeft, selection.left.join(', '))) : null,
    selection.url
      ? h(
          'div',
          { class: 'share-link' },
          h('input', {
            type: 'text',
            readonly: true,
            'aria-label': s.shareLink,
            value: selection.url,
            onfocus: (e: Event) => (e.target as HTMLInputElement).select(),
          }),
          h(
            'button',
            { class: 'btn accent', onclick: () => vscode.postMessage({ type: 'copyLink' }) },
            s.copyLink,
          ),
          h(
            'button',
            { class: 'btn', onclick: () => vscode.postMessage({ type: 'openWeb', url: selection.url! }) },
            `${s.seePage} ↗`,
          ),
        )
      : null,
  );
}

/** What looking again at the installed extensions found, with what to do for each. */
function checkBlock(check: CheckView): HTMLElement {
  const act = (ref: string, action: 'update' | 'remove') => () => {
    lastAction = action;
    vscode.postMessage({ type: 'act', ref, action });
  };
  return h(
    'div',
    { class: 'check' },
    lineList(check.summary),
    ...check.items.map((item) =>
      box(
        item.title ?? item.name,
        lineList(item.lines),
        item.removable || item.repairable
          ? h(
              'div',
              { class: 'actions' },
              item.repairable &&
                h('button', { class: 'btn accent', onclick: act(item.ref, 'update') }, s.repair),
              item.removable && h('button', { class: 'btn', onclick: act(item.ref, 'remove') }, s.remove),
            )
          : null,
      ),
    ),
  );
}

function copyBlock(copy: CopyView, redraw: () => void): HTMLElement {
  const count = copy.items.filter((i) => i.checked).length;
  const choose = (from: ToolId, to: ToolId[]) => vscode.postMessage({ type: 'copyTools', from, to });
  return h(
    'div',
    {},
    h('p', { class: 'lead' }, s.copyText),
    h('h3', {}, s.copyFrom),
    h(
      'div',
      { class: 'pills', role: 'radiogroup', 'aria-label': s.copyFrom },
      ...copy.sources.map((id) =>
        h(
          'button',
          {
            class: 'pill',
            role: 'radio',
            'aria-checked': String(id === copy.from),
            'aria-pressed': String(id === copy.from),
            onclick: () =>
              id !== copy.from &&
              choose(
                id,
                copy.to.filter((x) => x !== id),
              ),
          },
          h('span', { class: `dot ${id}` }),
          toolLabel(id),
        ),
      ),
    ),
    h('h3', {}, s.copyTo),
    toolPills(
      copy.to,
      (id) => choose(copy.from, copy.to.includes(id) ? copy.to.filter((x) => x !== id) : [...copy.to, id]),
      redraw,
      TOOLS.filter((tool) => tool.id !== copy.from),
    ),
    h('h3', {}, s.copyWhich),
    tickList(
      copy.items.map((i) => ({
        ref: i.name,
        name: i.name,
        description: i.description,
        checked: i.checked,
        ...(i.present ? { note: s.alreadyThere } : {}),
      })),
    ),
    h(
      'div',
      { class: 'actions end' },
      h(
        'button',
        {
          class: 'btn accent',
          disabled: count === 0 || copy.to.length === 0,
          onclick: () => vscode.postMessage({ type: 'plan', action: 'copy' }),
        },
        `${s.continue} (${count})`,
      ),
    ),
  );
}

/** The account of the user and their private spaces, or the code to enter to sign in. */
function settingsBlock(account: AccountView): HTMLElement {
  const post = (message: FromWebview) => () => vscode.postMessage(message);
  const code = account.code;
  return h(
    'div',
    {},
    box(
      s.account,
      account.accounts.length === 0 && !code ? h('p', {}, s.accountText) : null,
      ...account.accounts.map((a) =>
        h(
          'div',
          { class: 'row' },
          h(
            'div',
            {},
            h('b', {}, a.where ? format(s.signedInAt, a.login, a.where) : format(s.signedInAs, a.login)),
            a.expired ? h('p', {}, s.signInEnded) : null,
          ),
          a.expired && !code
            ? h(
                'button',
                { class: 'btn accent', onclick: post({ type: 'signIn', server: a.url }) },
                s.signInAgain,
              )
            : null,
          h('button', { class: 'btn', onclick: post({ type: 'signOut', registry: a.registry }) }, s.signOut),
        ),
      ),
      account.problem ? h('p', { class: 'notice warning' }, account.problem) : null,
      code
        ? h(
            'div',
            {},
            h('p', {}, format(s.codeText, code.place)),
            h('p', { class: 'code' }, code.text),
            h(
              'div',
              { class: 'actions' },
              h(
                'button',
                { class: 'btn accent', onclick: post({ type: 'openGitHub' }) },
                `${format(s.openGitHub, code.place)} ↗`,
              ),
              h('button', { class: 'btn', onclick: post({ type: 'cancelSignIn' }) }, s.cancel),
            ),
            h('p', { class: 'muted', role: 'status' }, format(s.codeWait, code.place)),
            code.workToo ? h('p', {}, s.workAsk) : null,
            code.workToo
              ? h(
                  'div',
                  { class: 'actions' },
                  h('button', { class: 'btn', onclick: post({ type: 'workSignIn' }) }, s.workSignIn),
                )
              : null,
          )
        : account.signedIn
          ? null
          : h(
              'div',
              { class: 'actions' },
              account.accounts.length > 0
                ? h('button', { class: 'btn', onclick: post({ type: 'signIn' }) }, s.signInPublic)
                : h(
                    'button',
                    { class: account.asked ? 'btn' : 'btn accent', onclick: post({ type: 'signIn' }) },
                    s.signIn,
                  ),
            ),
    ),
    code || (account.server === undefined && account.accounts.some((a) => a.where))
      ? null
      : companyBox(account),
    account.accounts.length > 0
      ? box(
          s.spaces,
          account.spaces.length === 0 ? h('p', {}, s.noSpace) : null,
          ...account.spaces.map((space) =>
            h(
              'div',
              { class: 'row' },
              h(
                'div',
                {},
                h('b', {}, space.name),
                h('p', { class: 'muted' }, `${space.role} · ${space.rule}`),
              ),
              space.webUrl
                ? h(
                    'button',
                    { class: 'btn', onclick: post({ type: 'openWeb', url: space.webUrl }) },
                    `${s.openSpace} ↗`,
                  )
                : null,
            ),
          ),
          h(
            'div',
            { class: 'actions' },
            h('button', { class: 'btn', onclick: post({ type: 'readSpaces' }) }, s.readSpaces),
          ),
        )
      : null,
  );
}

/** Signing in to the site that a company has for itself, by its address. */
function companyBox(account: AccountView): HTMLElement {
  const address = h('input', {
    id: 'company-address',
    required: true,
    maxlength: 500,
    autocomplete: 'off',
    spellcheck: false,
    placeholder: s.companyExample,
    value: account.server ?? '',
  }) as HTMLInputElement;
  return box(
    s.company,
    h('p', {}, account.asked ? s.companyAsked : s.companyText),
    h(
      'form',
      {
        class: 'field',
        onsubmit: (e: Event) => {
          e.preventDefault();
          vscode.postMessage({ type: 'signIn', server: address.value });
        },
      },
      h('label', { for: 'company-address' }, s.companyAddress),
      address,
      h('button', { class: account.server === undefined ? 'btn' : 'btn accent' }, s.signIn),
    ),
  );
}

function chooseToolsBlock(): HTMLElement {
  const boxes = TOOLS.map(
    (tool) => h('input', { type: 'checkbox', value: tool.id, id: `tool-${tool.id}` }) as HTMLInputElement,
  );
  return h(
    'section',
    { class: 'plan' },
    h(
      'header',
      {},
      h('b', {}, s.chooseTools),
      h('span', { class: 'muted' }, context?.scope === 'project' ? s.noTool : s.noToolUser),
    ),
    h(
      'div',
      { class: 'pad tools-choice' },
      ...TOOLS.map((tool, i) => h('label', { for: `tool-${tool.id}` }, boxes[i]!, ` ${tool.label}`)),
    ),
    h(
      'footer',
      {},
      h('button', { class: 'btn', onclick: () => vscode.postMessage({ type: 'cancel' }) }, s.cancel),
      h(
        'button',
        {
          class: 'btn accent',
          onclick: () => {
            const tools = boxes.filter((b) => b.checked).map((b) => b.value as ToolId);
            if (tools.length > 0) vscode.postMessage({ type: 'plan', action: lastAction, tools });
          },
        },
        s.continue,
      ),
    ),
  );
}

/** Requests to try once it is installed; the assistant then uses the extension on its own. */
function examplesBox(pkg: PackageView): HTMLElement | null {
  if (pkg.examples.length === 0) return null;
  return box(
    s.asks,
    h('p', { class: 'muted' }, s.asksHint),
    h(
      'ul',
      { class: 'asks' },
      ...pkg.examples.map((example, index) =>
        h(
          'li',
          {},
          h('span', { class: 'bubble' }, example),
          h(
            'button',
            {
              class: 'mini',
              onclick: (e: Event) => {
                const button = e.currentTarget as HTMLElement;
                vscode.postMessage({ type: 'copyExample', index });
                button.textContent = `✓ ${s.copied}`;
                window.setTimeout(() => (button.textContent = s.copy), 2000);
              },
            },
            s.copy,
          ),
        ),
      ),
    ),
  );
}

function addsBox(pkg: PackageView): HTMLElement {
  return box(
    s.adds,
    pkg.adds.length === 0 ? h('p', { class: 'muted' }, s.addsNothing) : null,
    h(
      'ul',
      { class: 'lines' },
      ...pkg.adds.map((a) =>
        h(
          'li',
          {},
          h(
            'span',
            { class: `tone ${a.runs ? 'warning' : 'info'}`, 'aria-hidden': 'true' },
            a.runs ? '!' : '+',
          ),
          h(
            'div',
            {},
            h('b', {}, a.title),
            h('p', {}, a.text),
            h(
              'p',
              { class: 'names' },
              ...a.names.slice(0, 8).map((n) => h('span', {}, n)),
              a.names.length > 8 ? h('span', {}, `+${a.names.length - 8}`) : null,
            ),
          ),
        ),
      ),
    ),
  );
}

/** For who wants to verify: origin, exact commands, the check line by line, every file. */
function technical(pkg: PackageView, redraw: () => void): HTMLElement {
  const file = pkg.files.find((f) => f.path === selectedFile) ?? pkg.files.find((f) => f.text !== undefined);
  return h(
    'div',
    {},
    h(
      'dl',
      { class: 'facts' },
      h('dt', {}, s.source),
      h('dd', {}, h('code', {}, pkg.source)),
      pkg.commit ? h('dt', {}, s.revision) : null,
      pkg.commit ? h('dd', {}, h('code', {}, pkg.commit.slice(0, 12))) : null,
      pkg.license ? h('dt', {}, s.license) : null,
      pkg.license ? h('dd', {}, pkg.license) : null,
    ),
    h('h3', {}, s.security),
    pkg.scan.blocked ? h('p', { class: 'notice danger' }, s.blocked) : null,
    findingsList(pkg.scan) ?? h('p', { class: 'muted' }, s.nothingToReport),
    pkg.runs.length > 0 ? h('h3', {}, s.whatRuns) : null,
    pkg.runs.length > 0 ? runsList(pkg.runs) : null,
    h('h3', {}, `${s.files} (${pkg.files.length})`),
    h(
      'div',
      { class: 'files' },
      h(
        'ul',
        { class: 'tree' },
        ...pkg.files.map((f) =>
          h(
            'li',
            {},
            h(
              'button',
              {
                'aria-current': String(f.path === file?.path),
                disabled: f.text === undefined,
                onclick: () => {
                  selectedFile = f.path;
                  redraw();
                },
              },
              f.path,
              f.text === undefined ? ` (${s.notShown})` : '',
            ),
          ),
        ),
      ),
      file?.text !== undefined
        ? h('pre', {}, h('code', {}, file.text))
        : h('p', { class: 'muted' }, s.chooseFile),
    ),
  );
}

/** Several skills for the Claude app: a button for each, ticked once Claude was given it. */
function chatBlock(skills: NonNullable<PanelState['chat']>): HTMLElement {
  return h(
    'div',
    { class: 'notice' },
    h('p', {}, s.addOneByOne),
    h(
      'div',
      { class: 'actions' },
      ...skills.map(({ name, opened }) =>
        h(
          'button',
          {
            class: 'btn',
            onclick: () => vscode.postMessage({ type: 'addToChat', app: 'claude-app', skill: name }),
          },
          opened ? `${name} ✓` : name,
        ),
      ),
    ),
  );
}

function renderPanel(state: PanelState): void {
  const pkg = state.pkg;
  const act = (action: 'install' | 'update' | 'remove') => () => {
    lastAction = action;
    vscode.postMessage({ type: 'plan', action });
  };
  const head = pkg
    ? h(
        'header',
        { class: 'head' },
        icon(pkg.name, true),
        h(
          'div',
          {},
          h('h1', {}, pkg.title ?? pkg.name),
          pkg.title || pkg.version
            ? h(
                'p',
                { class: 'muted' },
                [pkg.title && pkg.name, pkg.version && format(s.version, pkg.version)]
                  .filter(Boolean)
                  .join(' · '),
              )
            : null,
          pkg.space ? h('p', { class: 'muted' }, format(s.fromSpace, pkg.space)) : null,
          !state.plan &&
            !state.chooseTools &&
            h(
              'div',
              { class: 'actions' },
              pkg.installed && h('button', { class: 'btn', onclick: act('remove') }, s.remove),
              !pkg.installed &&
                !pkg.refused &&
                h('button', { class: 'btn accent', onclick: act('install') }, s.install),
              pkg.installed &&
                !pkg.refused &&
                h('button', { class: 'btn', onclick: act('update') }, s.update),
              ...pkg.chatApps.map((app) =>
                h(
                  'button',
                  { class: 'btn', onclick: () => vscode.postMessage({ type: 'addToChat', app }) },
                  app === 'claude-app' ? s.addToClaude : `${s.addToGemini} ↗`,
                ),
              ),
              pkg.webUrl &&
                h(
                  'button',
                  { class: 'btn', onclick: () => vscode.postMessage({ type: 'openWeb', url: pkg.webUrl! }) },
                  `${s.seeOnAgenteca} ↗`,
                ),
            ),
        ),
      )
    : h('header', { class: 'head' }, h('h1', {}, state.title));

  const tabs = pkg
    ? h(
        'div',
        { class: 'tabs', role: 'tablist' },
        ...(
          [
            ['overview', s.overview],
            ['technical', s.technical],
          ] as const
        ).map(([id, label]) =>
          h(
            'button',
            {
              role: 'tab',
              'aria-selected': String(panelTab === id),
              onclick: () => {
                panelTab = id;
                renderPanel(state);
              },
            },
            label,
          ),
        ),
      )
    : null;

  const redraw = () => renderPanel(state);
  let body: HTMLElement | null = null;
  if (state.account) body = settingsBlock(state.account);
  else if (state.selection) body = selectionBlock(state.selection);
  else if (state.copy) body = copyBlock(state.copy, redraw);
  else if (state.check) body = checkBlock(state.check);
  else if (pkg && panelTab === 'technical') body = technical(pkg, redraw);
  else if (pkg)
    body = h(
      'div',
      {},
      pkg.description ? h('p', { class: 'lead' }, pkg.description) : null,
      examplesBox(pkg),
      addsBox(pkg),
      box(
        s.safe,
        lineList(pkg.safety),
        h(
          'button',
          {
            class: 'link',
            onclick: () => {
              panelTab = 'technical';
              redraw();
            },
          },
          s.seeDetail,
        ),
      ),
    );

  fill(
    detailEl,
    h(
      'div',
      { class: 'panel' },
      h(
        'button',
        {
          class: 'close',
          title: s.back,
          'aria-label': s.back,
          onclick: () => vscode.postMessage({ type: 'close' }),
        },
        '×',
      ),
      head,
      state.busy ? h('p', { class: 'notice', role: 'status' }, state.busy) : null,
      state.error
        ? h('p', { class: state.signIn ? 'notice' : 'notice danger', role: 'alert' }, state.error)
        : null,
      state.signIn
        ? h(
            'div',
            { class: 'actions' },
            h(
              'button',
              { class: 'btn accent', onclick: () => vscode.postMessage({ type: 'signIn' }) },
              s.signIn,
            ),
          )
        : null,
      pkg?.refused && !state.plan ? h('p', { class: 'notice warning' }, pkg.refused) : null,
      state.done ? h('p', { class: 'notice ok', role: 'status' }, state.done) : null,
      state.chat && !state.plan ? chatBlock(state.chat) : null,
      state.chooseTools ? chooseToolsBlock() : null,
      state.plan ? planBlock(state.plan, redraw) : null,
      !state.plan && !state.chooseTools && tabs,
      !state.plan && !state.chooseTools && body,
    ),
  );
}

// --- Top bar and empty panel -------------------------------------------------

function renderTop(state: ContextState): void {
  context = state;
  const picker = h(
    'select',
    {
      id: 'place',
      'aria-label': s.installFor,
      onchange: (e: Event) => {
        const value = (e.target as HTMLSelectElement).value;
        if (value === '__user') vscode.postMessage({ type: 'useUser' });
        else if (value === '__choose') vscode.postMessage({ type: 'chooseProject' });
        else vscode.postMessage({ type: 'useProject', path: value });
      },
    },
    h('option', { value: '__user', selected: state.scope === 'user' }, s.scopeUser),
    state.recents.length > 0
      ? h(
          'optgroup',
          { label: s.recentProjects },
          ...state.recents.map((p) =>
            h(
              'option',
              {
                value: p.path,
                title: p.path,
                selected: state.scope === 'project' && state.project?.path === p.path,
              },
              p.name,
            ),
          ),
        )
      : null,
    h('option', { value: '__choose' }, s.chooseProject),
  );
  fill(
    top,
    h(
      'div',
      { class: 'bar' },
      h('span', { class: 'brand' }, h('img', { class: 'logo', src: 'icon.svg', alt: '' }), 'Agenteca'),
      h('label', { class: 'place', for: 'place' }, h('span', { class: 'muted' }, s.installFor), picker),
      h('button', { class: 'btn', onclick: () => vscode.postMessage({ type: 'settings' }) }, s.settings),
    ),
    state.gitMissing
      ? h(
          'p',
          { class: 'notice warning git' },
          s.gitMissing,
          ' ',
          h(
            'button',
            { class: 'mini', onclick: () => vscode.postMessage({ type: 'getGit' }) },
            `${s.getGit} ↗`,
          ),
        )
      : null,
  );
}

function renderWelcome(): void {
  const where =
    context?.scope === 'project' && context.project
      ? format(s.welcomeProject, context.project.path)
      : s.welcomeUser;
  fill(
    detailEl,
    h(
      'div',
      { class: 'welcome' },
      h('img', { class: 'logo large', src: 'icon.svg', alt: '' }),
      h('h1', {}, s.welcomeTitle),
      h('p', {}, s.welcomeText),
      h('p', { class: 'muted' }, where),
    ),
  );
}

// --- Start -------------------------------------------------------------------

function followTheme(): void {
  const dark = window.matchMedia('(prefers-color-scheme: dark)');
  const apply = () => {
    document.documentElement.classList.toggle('dark', dark.matches);
    document.body.classList.toggle('vscode-dark', dark.matches);
  };
  apply();
  dark.addEventListener('change', apply);
}

let panelOpen: string | undefined;

function draw(m: ToWebview): void {
  if (m.type === 'context') {
    renderTop(m.state);
    if (!panelOpen) renderWelcome();
    if (sidebar) renderSidebar(sidebar);
  } else if (m.type === 'sidebar') renderSidebar(m.state);
  else if (m.state === null) {
    panelOpen = undefined;
    renderWelcome();
  } else {
    // Another extension: back to its overview, at the top.
    if (panelOpen !== m.state.title) {
      panelTab = 'overview';
      selectedFile = undefined;
      planFilesOpen = false;
      detailEl.scrollTop = 0;
    }
    panelOpen = m.state.title;
    renderPanel(m.state);
  }
}

// A button redrawn between the press and the release of the mouse never gets its click: the window waits
// for the release, a second at most, then draws all that came in the meantime.
let pressed: number | undefined;
let later: ToWebview[] = [];
const released = (): void => {
  window.clearTimeout(pressed);
  pressed = undefined;
  const messages = later;
  later = [];
  for (const m of messages) draw(m);
};
window.addEventListener('pointerdown', (event) => {
  if (!(event.target instanceof Element) || !event.target.closest('button, a, label, .item')) return;
  window.clearTimeout(pressed);
  pressed = window.setTimeout(released, 1000);
});
for (const end of ['pointerup', 'pointercancel'])
  window.addEventListener(end, () => {
    if (pressed === undefined) return;
    window.clearTimeout(pressed);
    // After the click, which comes just behind.
    pressed = window.setTimeout(released, 0);
  });

async function start(): Promise<void> {
  const boot = await bridge.boot();
  s = boot.strings as ReturnType<typeof webviewStrings>;
  document.documentElement.lang = boot.lang;
  followTheme();
  bridge.onMessage((m) => {
    if (pressed === undefined) draw(m);
    else later.push(m);
  });
  fill(listEl, h('p', { class: 'muted pad' }, s.loading));
  vscode.postMessage({ type: 'ready' });
}

void start();
