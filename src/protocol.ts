/**
 * Messages and data exchanged between the main process and the window (list on the left, package
 * on the right). Only plain data crosses: the window never runs ahub and never receives a function.
 */

export type ToolId =
  | 'claude'
  | 'codex'
  | 'copilot'
  | 'cursor'
  | 'opencode'
  | 'antigravity'
  | 'codebuddy'
  | 'deepseek'
  | 'gemini'
  | 'junie'
  | 'kimi'
  | 'mistral'
  | 'qoder'
  | 'qwen'
  | 'trae'
  | 'zcode';

export interface Card {
  /** Reference passed to ahub (identity, name@registry…). */
  ref: string;
  name: string;
  description: string;
  /** Short line under the name: version, tools or "1.0.0 → 1.1.0". */
  meta: string;
  tools: ToolId[];
  /** Page of the package on the catalog site, when known. */
  webUrl?: string;
  /** Stars of its GitHub repository, given by an Agenteca catalog (only when there are some). */
  stars?: number;
  /** Ratings left on an Agenteca catalog (only when there are some). */
  rating?: { average: number; count: number };
  /** Installs reported to an Agenteca catalog (only when there are some). */
  installs?: number;
  action: 'install' | 'installed' | 'update' | 'remove';
}

/** A use (tag of the catalog) and how many of the results have it. */
export interface Usage {
  tag: string;
  label: string;
  count: number;
}

export interface SidebarState {
  tab: 'catalog' | 'installed' | 'updates';
  query: string;
  tools: ToolId[];
  /** Uses found in the results, most frequent first, to explore the catalog. */
  usages: Usage[];
  /** Use that filters the results, if one is chosen. */
  usage?: string;
  loading: boolean;
  error?: string;
  catalog: Card[];
  installed: Card[];
  updates: Card[];
  /** Registries that could not be read, as short messages. */
  warnings: string[];
}

export interface PackageView {
  ref: string;
  name: string;
  version?: string;
  description?: string;
  license?: string;
  source: string;
  commit?: string;
  webUrl?: string;
  installed: boolean;
  contents: Array<{ label: string; items: string[] }>;
  runs: Array<{ kind: 'hook' | 'mcp'; name: string; detail: string }>;
  scan: {
    blocked: boolean;
    critical: number;
    warning: number;
    findings: Array<{ severity: string; where: string; message: string }>;
  };
  files: Array<{ path: string; size: number; text?: string }>;
}

export interface PlanView {
  kind: 'add' | 'update' | 'remove';
  planHash: string;
  targets: string[];
  write: Array<{ path: string; action: 'create' | 'update' | 'conflict' }>;
  remove: Array<{ path: string; conflict: boolean }>;
  config: Array<{ path: string; changes: string }>;
  runs: Array<{ kind: 'hook' | 'mcp'; name: string; detail: string }>;
  scan: {
    blocked: boolean;
    critical: number;
    warning: number;
    findings: Array<{ severity: string; where: string; message: string }>;
  };
  conflicts: string[];
  empty: boolean;
}

export interface PanelState {
  title: string;
  pkg?: PackageView;
  plan?: PlanView;
  /** Tools must be chosen: none was detected in the project. */
  chooseTools?: boolean;
  busy?: string;
  error?: string;
  done?: string;
}

/** A project folder, as shown in the place picker. */
export interface Place {
  path: string;
  name: string;
}

/** Where packages are installed, and what the window needs to show it. */
export interface ContextState {
  /** `user`: for the user, in every project. `project`: in the folder `project`. */
  scope: 'user' | 'project';
  project?: Place;
  /** Folders chosen before, most recent first. */
  recents: Place[];
  /** Git is needed to install packages; searching and reading work without it. */
  gitMissing: boolean;
}

export type FromWebview =
  | { type: 'useUser' }
  | { type: 'useProject'; path: string }
  | { type: 'chooseProject' }
  | { type: 'close' }
  | { type: 'getGit' }
  | { type: 'usage'; tag?: string }
  | { type: 'ready' }
  | { type: 'search'; query: string; tools: ToolId[] }
  | { type: 'tab'; tab: SidebarState['tab'] }
  | { type: 'open'; ref: string }
  | { type: 'act'; ref: string; action: 'install' | 'update' | 'remove' }
  | { type: 'updateAll' }
  | { type: 'refresh' }
  | { type: 'openWeb'; url: string }
  | { type: 'plan'; action: 'install' | 'update' | 'remove'; tools?: ToolId[] }
  | { type: 'apply'; planHash: string }
  | { type: 'overwrite' }
  | { type: 'cancel' };

/** `panel: null`: no package is open. */
export type ToWebview =
  | { type: 'sidebar'; state: SidebarState }
  | { type: 'panel'; state: PanelState | null }
  | { type: 'context'; state: ContextState };

/** What the window needs at start: its texts, in the language of the system. */
export interface Boot {
  lang: string;
  strings: Record<string, string>;
}
