/**
 * Script of the Agenteca window: the list on the left, the open package on the right. It receives
 * plain data from the main process and writes it into the page as text: nothing coming from a
 * package is ever parsed as HTML. The look follows the "Vitrine" style of the catalog site.
 */
import type {
  Boot,
  Card,
  ContextState,
  FromWebview,
  PanelState,
  PlanView,
  SidebarState,
  ToolId,
  ToWebview,
} from '../src/protocol';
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

const TOOLS: Array<{ id: ToolId; label: string }> = [
  { id: 'claude', label: 'Claude Code' },
  { id: 'codex', label: 'Codex' },
  { id: 'copilot', label: 'Copilot' },
  { id: 'cursor', label: 'Cursor' },
  { id: 'opencode', label: 'OpenCode' },
  { id: 'antigravity', label: 'Antigravity' },
  { id: 'codebuddy', label: 'CodeBuddy' },
  { id: 'deepseek', label: 'DeepSeek Harness' },
  { id: 'gemini', label: 'Gemini CLI' },
  { id: 'junie', label: 'Junie (JetBrains)' },
  { id: 'kimi', label: 'Kimi Code' },
  { id: 'mistral', label: 'Mistral Vibe' },
  { id: 'qoder', label: 'Qoder' },
  { id: 'qwen', label: 'Qwen Code' },
  { id: 'trae', label: 'TRAE' },
  { id: 'zcode', label: 'ZCode' },
];
const toolLabel = (id: ToolId) => TOOLS.find((x) => x.id === id)?.label ?? id;

/** Main tools, always shown; the others appear once chosen, or when the whole list is opened. */
const MAIN_TOOLS: ToolId[] = ['claude', 'codex', 'copilot', 'cursor', 'gemini'];
let allToolsOpen = false;

/** Pills of the tools, with a last pill that opens or closes the whole list. */
function toolPills(
  selected: readonly string[],
  toggle: (id: ToolId) => void,
  redraw: () => void,
): HTMLElement {
  const shown = allToolsOpen
    ? TOOLS
    : TOOLS.filter((tool) => MAIN_TOOLS.includes(tool.id) || selected.includes(tool.id));
  const hidden = TOOLS.length - shown.length;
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
/** The tools of a package as coloured dots; a package that works with every tool says so in words. */
const dots = (tools: ToolId[]) =>
  TOOLS.every((tool) => tools.includes(tool.id))
    ? h(
        'span',
        { class: 'dots all', title: TOOLS.map((tool) => tool.label).join(', ') },
        h('span', { class: 'dot all' }),
        format(s.everyTool, String(TOOLS.length)),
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
        h('b', {}, card.name),
        h('span', { class: 'desc' }, card.description),
        h(
          'span',
          { class: 'meta' },
          card.tools.length > 0 && dots(card.tools),
          card.meta,
          ...popularity(card),
        ),
      ),
      h('span', { class: 'act' }, actionButton(card)),
    ),
  );
}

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
  const list =
    state.tab === 'catalog' ? state.catalog : state.tab === 'installed' ? state.installed : state.updates;
  const empty =
    state.tab === 'catalog'
      ? s.noResult
      : state.tab === 'installed'
        ? context?.scope === 'project'
          ? s.nothingInstalled
          : s.nothingInstalledUser
        : s.upToDate;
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
        tab('installed', s.installedTab, state.installed.length),
        tab('updates', s.updatesTab, state.updates.length),
      ),
    ),
    state.error ? h('p', { class: 'notice danger', role: 'alert' }, state.error) : null,
    ...state.warnings.map((w) => h('p', { class: 'notice warning' }, w)),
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
    state.loading && list.length === 0
      ? h('p', { class: 'muted pad' }, s.loading)
      : list.length === 0
        ? h('p', { class: 'muted pad' }, empty)
        : h('ul', { class: 'list' }, ...list.map(cardItem)),
  );
  if (active === 'q') {
    search.focus();
    search.setSelectionRange(search.value.length, search.value.length);
  }
}

// --- Package panel -----------------------------------------------------------

let panelTab: 'overview' | 'files' | 'security' = 'overview';
let selectedFile: string | undefined;
let lastAction: 'install' | 'update' | 'remove' = 'install';

function scanBlock(scan: PlanView['scan']): HTMLElement {
  const tone = scan.blocked ? 'danger' : scan.critical + scan.warning > 0 ? 'warning' : 'ok';
  return h(
    'div',
    { class: `notice ${tone}` },
    h(
      'p',
      {},
      h('b', {}, s.security),
      ' — ',
      scan.blocked
        ? s.blocked
        : scan.critical + scan.warning === 0
          ? s.nothingToReport
          : `${scan.critical} ${s.critical}, ${scan.warning} ${s.warnings}`,
    ),
    scan.findings.length > 0
      ? h(
          'ul',
          {},
          ...scan.findings.map((f) => h('li', {}, h('code', {}, f.where), ` [${f.severity}] ${f.message}`)),
        )
      : null,
  );
}

function runsList(runs: PlanView['runs']): HTMLElement {
  return runs.length === 0
    ? h('p', { class: 'muted' }, s.nothingRuns)
    : h(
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
              h('b', {}, `${r.kind === 'hook' ? s.hook : s.mcp} ${r.name}`),
              r.kind === 'hook' ? h('span', { class: 'muted' }, r.detail) : h('code', {}, r.detail),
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
  return h(
    'section',
    { class: 'plan' },
    h(
      'header',
      {},
      h('b', {}, s.planTitle),
      h('span', { class: 'muted mono' }, `${plan.planHash.slice(0, 8)}…`),
    ),
    plan.empty
      ? h('p', { class: 'pad' }, s.nothingToDo)
      : h(
          'div',
          { class: 'pad' },
          plan.kind === 'add'
            ? toolChoice(plan, redraw)
            : h(
                'p',
                {},
                h('b', {}, s.planFor),
                ' ',
                plan.targets.map((x) => toolLabel(x as ToolId)).join(', '),
              ),
          section(
            s.planWrite,
            plan.write.map((f) => h('li', { class: f.action }, `${sign[f.action]} ${f.path}`)),
          ),
          section(
            s.planRemove,
            plan.remove.map((f) => h('li', { class: f.conflict ? 'conflict' : 'remove' }, `- ${f.path}`)),
          ),
          section(
            s.planConfig,
            plan.config.map((c) => h('li', { class: 'update' }, `~ ${c.path} — ${c.changes}`)),
          ),
          h('h4', {}, s.planRuns),
          runsList(plan.runs),
          scanBlock(plan.scan),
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
          h('p', { class: 'muted' }, s.noScript),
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
          s.apply,
        ),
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
          h('h1', {}, pkg.name),
          h('p', { class: 'muted' }, [pkg.version, pkg.license].filter(Boolean).join(' · ')),
          !state.plan &&
            !state.chooseTools &&
            h(
              'div',
              { class: 'actions' },
              pkg.installed
                ? h('button', { class: 'btn', onclick: act('remove') }, s.remove)
                : h('button', { class: 'btn accent', onclick: act('install') }, s.install),
              pkg.installed && h('button', { class: 'btn', onclick: act('update') }, s.update),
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
            ['files', `${s.contents} (${pkg.files.length})`],
            ['security', s.security],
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

  let body: HTMLElement | null = null;
  if (pkg && panelTab === 'overview')
    body = h(
      'div',
      {},
      pkg.description ? h('p', { class: 'lead' }, pkg.description) : null,
      h('h3', {}, s.whatItInstalls),
      h('ul', {}, ...pkg.contents.map((c) => h('li', {}, h('b', {}, c.label), ' — ', c.items.join(', ')))),
      h('h3', {}, s.whatRuns),
      runsList(pkg.runs),
      h(
        'dl',
        { class: 'facts' },
        h('dt', {}, s.source),
        h('dd', {}, h('code', {}, pkg.source)),
        pkg.commit ? h('dt', {}, s.revision) : null,
        pkg.commit ? h('dd', {}, h('code', {}, pkg.commit.slice(0, 12))) : null,
      ),
    );
  if (pkg && panelTab === 'files') {
    const file =
      pkg.files.find((f) => f.path === selectedFile) ?? pkg.files.find((f) => f.text !== undefined);
    body = h(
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
                  renderPanel(state);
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
    );
  }
  if (pkg && panelTab === 'security')
    body = h('div', {}, scanBlock(pkg.scan), h('h3', {}, s.whatRuns), runsList(pkg.runs));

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
      state.error ? h('p', { class: 'notice danger', role: 'alert' }, state.error) : null,
      state.done ? h('p', { class: 'notice ok', role: 'status' }, state.done) : null,
      state.chooseTools ? chooseToolsBlock() : null,
      state.plan ? planBlock(state.plan, () => renderPanel(state)) : null,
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

async function start(): Promise<void> {
  const boot = await bridge.boot();
  s = boot.strings as ReturnType<typeof webviewStrings>;
  document.documentElement.lang = boot.lang;
  followTheme();
  bridge.onMessage((m) => {
    if (m.type === 'context') {
      renderTop(m.state);
      if (!panelOpen) renderWelcome();
      if (sidebar) renderSidebar(sidebar);
    } else if (m.type === 'sidebar') renderSidebar(m.state);
    else if (m.state === null) {
      panelOpen = undefined;
      renderWelcome();
    } else {
      // Another package: back to its overview.
      if (panelOpen !== m.state.title) {
        panelTab = 'overview';
        selectedFile = undefined;
      }
      panelOpen = m.state.title;
      renderPanel(m.state);
    }
  });
  fill(listEl, h('p', { class: 'muted pad' }, s.loading));
  vscode.postMessage({ type: 'ready' });
}

void start();
