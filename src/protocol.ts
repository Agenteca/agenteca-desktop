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
  | 'zcode'
  | 'agent-skills';

export interface Card {
  /** Reference passed to ahub (identity, name@registry…). */
  ref: string;
  name: string;
  /** What it does in a few words, from its catalog: shown first, `name` stays in small print. */
  title?: string;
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
  /** Name of the private space it comes from. */
  space?: string;
  action: 'install' | 'installed' | 'update' | 'remove';
}

/** A use (tag of the catalog) and how many of the results have it. */
export interface Usage {
  tag: string;
  label: string;
  count: number;
}

/** A ready-made set of extensions for a job, from a catalog. */
export interface PackCard {
  /** `name@registry`. */
  ref: string;
  name: string;
  title: string;
  description: string;
  /** "7 extensions". */
  meta: string;
}

export interface SidebarState {
  tab: 'catalog' | 'packs' | 'installed' | 'updates';
  query: string;
  tools: ToolId[];
  /** Uses found in the results, most frequent first, to explore the catalog. */
  usages: Usage[];
  /** Use that filters the results, if one is chosen. */
  usage?: string;
  loading: boolean;
  error?: string;
  catalog: Card[];
  packs: PackCard[];
  installed: Card[];
  updates: Card[];
  /** No catalog answered: why the list is empty, and a way to try again. `detail` is the technical reason. */
  unreachable?: { text: string; note: string; detail: string; again: string };
  /** Registries that could not be read, as short messages. */
  warnings: string[];
  /** What the private spaces of the user let them install from the public catalog. */
  limits: string[];
  /** Something installed is dangerous, or was withdrawn for that: said without being asked. */
  alert?: string;
}

/** A plain sentence with its tone, and more detail below when there is some. */
export interface Line {
  tone: 'ok' | 'info' | 'warning' | 'danger';
  text: string;
  detail?: string;
  /** `detail` is a command or an address, to read exactly as written. */
  code?: boolean;
}

/** Something an extension runs or connects to. */
export interface Run {
  kind: 'hook' | 'mcp';
  name: string;
  /** Exact command, or address of an online service. */
  detail: string;
  /** An online service: nothing starts on the computer. Its address may be in a variable. */
  service?: boolean;
  /** Tools that start it, in a plan. */
  tools?: string;
}

export type ChatApp = 'claude-app' | 'gemini-app';

export interface PackageView {
  ref: string;
  name: string;
  /** What it does in a few words, from its catalog: shown first, `name` stays in small print. */
  title?: string;
  version?: string;
  description?: string;
  license?: string;
  source: string;
  commit?: string;
  webUrl?: string;
  /** Name of the private space it comes from. */
  space?: string;
  /** Why a private space of the user does not let them install it. */
  refused?: string;
  installed: boolean;
  /** Examples of requests it answers, from its catalog. */
  examples: string[];
  /** Applications that take its skills as files: no assistant on the computer is needed. */
  chatApps: ChatApp[];
  /** What it brings to the assistant, kind by kind, in everyday words. */
  adds: Array<{ title: string; text: string; names: string[]; runs: boolean }>;
  /** Whether it is safe, in a few plain answers. */
  safety: Line[];
  runs: Run[];
  scan: {
    blocked: boolean;
    critical: number;
    warning: number;
    findings: Array<{ severity: string; where: string; message: string }>;
  };
  files: Array<{ path: string; size: number; text?: string }>;
}

/** What an update changes in an extension, in plain sentences. */
export interface ChangeView {
  name: string;
  title?: string;
  /** "v1.0.0 → v1.1.0", when both versions have a name. */
  versions?: string;
  lines: Line[];
  /** Page of the code host showing the difference. */
  url?: string;
}

export interface PlanView {
  kind: 'add' | 'update' | 'remove' | 'copy';
  planHash: string;
  /** What will happen, in a few plain sentences. */
  summary: Line[];
  /** What the update changes, extension by extension. */
  changes: ChangeView[];
  targets: string[];
  write: Array<{ path: string; action: 'create' | 'update' | 'conflict' }>;
  remove: Array<{ path: string; conflict: boolean }>;
  config: Array<{ path: string; changes: string }>;
  /** Only what is new: what an installed extension already runs is not listed again. */
  runs: Run[];
  scan: {
    blocked: boolean;
    critical: number;
    warning: number;
    findings: Array<{ severity: string; where: string; message: string }>;
  };
  conflicts: string[];
  empty: boolean;
}

/** Several extensions at once: those of a pack or of a link to install, or the installed ones to share. */
export interface SelectionView {
  mode: 'pack' | 'install' | 'share';
  /** What the pack is for. */
  description?: string;
  /** Page of the pack on the catalog site. */
  webUrl?: string;
  items: Array<{
    ref: string;
    name: string;
    title?: string;
    description: string;
    checked: boolean;
    /** Why it cannot be ticked: already installed, not in the catalog. */
    note?: string;
    /** In a pack: something to have done, or a software to connect to. */
    group?: 'task' | 'app';
  }>;
  /** Address of the selection on the catalog site (to share). */
  url?: string;
  /** Installed extensions that no catalog lists: they cannot be shared by a link. */
  left?: string[];
}

/** Skills to copy from one tool to others. */
export interface CopyView {
  /** Tools that have skills, those found on the computer first. */
  sources: ToolId[];
  from: ToolId;
  to: ToolId[];
  items: Array<{
    name: string;
    description: string;
    /** Written by the user, not installed by Agenteca. */
    own: boolean;
    checked: boolean;
    /** Every chosen tool already has it. */
    present: boolean;
  }>;
}

/** What looking again at the installed extensions found. */
export interface CheckView {
  /** The answer for all of them, and what could not be looked at. */
  summary: Line[];
  /** The extensions there is something to say about, the dangerous ones first. */
  items: Array<{
    ref: string;
    name: string;
    title?: string;
    lines: Line[];
    /** It is dangerous, and was installed for itself, not along with another one. */
    removable: boolean;
    /** Some of its files are gone: an update puts them back. */
    repairable: boolean;
  }>;
}

/** Who is signed in, and what their private spaces let them do. */
export interface AccountView {
  /**
   * `registry`: what to sign out of. `where`: the server, when it is not the official one. `expired`: the
   * user has to sign in again there.
   */
  accounts: Array<{ login: string; url: string; registry?: string; where?: string; expired?: boolean }>;
  /** Signed in to the official catalog, or to what replaces it. */
  signedIn: boolean;
  /** Why the spaces could not be read. */
  problem?: string;
  spaces: Array<{ name: string; role: string; rule: string; webUrl?: string }>;
  /** What the user enters to sign in, on GitHub or on the site of their company, while the app waits for it. */
  /** `workToo`: the server also signs in with a work account, Google or Microsoft. */
  code?: { text: string; url: string; place: string; workToo?: true };
  /** The site of a company to sign in to: what the user typed, or, with `asked`, what a link gave. */
  server?: string;
  asked?: boolean;
}

export interface PanelState {
  title: string;
  account?: AccountView;
  /** What is asked for is in a private space, and nobody is signed in. */
  signIn?: boolean;
  selection?: SelectionView;
  copy?: CopyView;
  check?: CheckView;
  pkg?: PackageView;
  plan?: PlanView;
  /** Tools must be chosen: none was detected in the project. */
  chooseTools?: boolean;
  /** Skills to hand over to the Claude app, one by one. */
  chat?: Array<{ name: string; opened: boolean }>;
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
  | { type: 'openPack'; ref: string }
  | { type: 'act'; ref: string; action: 'install' | 'update' | 'remove' }
  | { type: 'updateAll' }
  | { type: 'refresh' }
  | { type: 'openWeb'; url: string }
  /** To an application that takes files. `skill`: one of several. */
  | { type: 'addToChat'; app: ChatApp; skill?: string }
  | { type: 'toggle'; ref: string }
  | { type: 'share' }
  | { type: 'check' }
  | { type: 'copyLink' }
  | { type: 'copyExample'; index: number }
  | { type: 'copySkills' }
  | { type: 'copyTools'; from: ToolId; to: ToolId[] }
  | { type: 'plan'; action: 'install' | 'update' | 'remove' | 'copy'; tools?: ToolId[] }
  | { type: 'apply'; planHash: string }
  | { type: 'settings' }
  | { type: 'signIn'; server?: string }
  /** Instead of the code shown: with the work account of the user. */
  | { type: 'workSignIn' }
  | { type: 'cancelSignIn' }
  | { type: 'openGitHub' }
  | { type: 'signOut'; registry?: string }
  | { type: 'readSpaces' }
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
