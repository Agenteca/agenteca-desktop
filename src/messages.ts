import type { FromWebview, SidebarState, ToolId } from './protocol';
import { TOOLS as LIST } from './tools';

const TOOLS = new Set<unknown>(LIST.map((tool) => tool.id satisfies ToolId));
const ACTIONS = new Set<unknown>(['install', 'update', 'remove']);
const TABS: Record<SidebarState['tab'], true> = {
  catalog: true,
  packs: true,
  installed: true,
  updates: true,
};

type Fields = Record<string, unknown>;
const text = (v: unknown, max = 2000): v is string => typeof v === 'string' && v.length <= max;
const ref = (m: Fields): boolean => text(m.ref, 500);
const tools = (v: unknown): boolean =>
  Array.isArray(v) && v.length <= TOOLS.size && v.every((x) => TOOLS.has(x));
const alone = (): boolean => true;

/**
 * One check for each message of the protocol. A new message, or a new tab, does not compile until
 * it is listed here: without that it would be ignored, and its button would do nothing.
 */
const CHECKS: Record<FromWebview['type'], (m: Fields) => boolean> = {
  ready: alone,
  useUser: alone,
  chooseProject: alone,
  close: alone,
  getGit: alone,
  updateAll: alone,
  refresh: alone,
  overwrite: alone,
  cancel: alone,
  share: alone,
  check: alone,
  copyLink: alone,
  copySkills: alone,
  settings: alone,
  signIn: (m) => m.server === undefined || text(m.server, 500),
  workSignIn: alone,
  cancelSignIn: alone,
  openGitHub: alone,
  readSpaces: alone,
  signOut: (m) => m.registry === undefined || text(m.registry, 200),
  useProject: (m) => text(m.path, 4096),
  usage: (m) => m.tag === undefined || text(m.tag, 200),
  search: (m) => text(m.query, 500) && tools(m.tools),
  tab: (m) => text(m.tab) && Object.hasOwn(TABS, m.tab),
  open: ref,
  openPack: ref,
  act: (m) => ref(m) && ACTIONS.has(m.action),
  toggle: ref,
  copyExample: (m) => Number.isInteger(m.index) && (m.index as number) >= 0,
  copyTools: (m) => TOOLS.has(m.from) && tools(m.to),
  openWeb: (m) => text(m.url, 2000),
  addToChat: (m) =>
    (m.app === 'claude-app' || m.app === 'gemini-app') && (m.skill === undefined || text(m.skill, 64)),
  plan: (m) => (ACTIONS.has(m.action) || m.action === 'copy') && (m.tools === undefined || tools(m.tools)),
  apply: (m) => text(m.planHash, 200),
};

/**
 * Checks a message of the window before the main process acts on it: a known type, with fields of
 * the expected kind and size. Anything else is ignored.
 */
export function isMessage(raw: unknown): raw is FromWebview {
  if (typeof raw !== 'object' || raw === null) return false;
  const m = raw as Fields;
  return (
    typeof m.type === 'string' && Object.hasOwn(CHECKS, m.type) && CHECKS[m.type as FromWebview['type']](m)
  );
}
