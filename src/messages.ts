import type { FromWebview } from './protocol';

const TOOLS = new Set([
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
]);
const ACTIONS = new Set(['install', 'update', 'remove']);
const PLANS = new Set([...ACTIONS, 'copy']);
const TABS = new Set(['catalog', 'installed', 'updates']);
const SIMPLE = new Set([
  'ready',
  'useUser',
  'chooseProject',
  'close',
  'getGit',
  'updateAll',
  'refresh',
  'overwrite',
  'cancel',
  'share',
  'copyLink',
  'copySkills',
]);

const text = (v: unknown, max = 2000): v is string => typeof v === 'string' && v.length <= max;
const tools = (v: unknown): boolean =>
  Array.isArray(v) && v.length <= TOOLS.size && v.every((x) => TOOLS.has(x as string));

/**
 * Checks a message of the window before the main process acts on it: a known type, with fields of
 * the expected kind and size. Anything else is ignored.
 */
export function isMessage(raw: unknown): raw is FromWebview {
  if (typeof raw !== 'object' || raw === null) return false;
  const m = raw as Record<string, unknown>;
  if (typeof m.type !== 'string') return false;
  if (SIMPLE.has(m.type)) return true;
  switch (m.type) {
    case 'useProject':
      return text(m.path, 4096);
    case 'usage':
      return m.tag === undefined || text(m.tag, 200);
    case 'search':
      return text(m.query, 500) && tools(m.tools);
    case 'tab':
      return TABS.has(m.tab as string);
    case 'open':
      return text(m.ref, 500);
    case 'act':
      return text(m.ref, 500) && ACTIONS.has(m.action as string);
    case 'toggle':
      return text(m.ref, 500);
    case 'copyExample':
      return Number.isInteger(m.index) && (m.index as number) >= 0;
    case 'copyTools':
      return TOOLS.has(m.from as string) && tools(m.to);
    case 'openWeb':
      return text(m.url, 2000);
    case 'plan':
      return PLANS.has(m.action as string) && (m.tools === undefined || tools(m.tools));
    case 'apply':
      return text(m.planHash, 200);
    default:
      return false;
  }
}
