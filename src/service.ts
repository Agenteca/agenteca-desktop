import os from 'node:os';
import path from 'node:path';
import { AhubClient, AhubClientError, type ChangeData, type Envelope, type Tool } from '@agenteca/cli/client';
import { t } from './l10n';

export interface ServiceConfig {
  /** Program to run: the Electron binary in Node mode (with `binArgs`), or an `ahub` command. */
  ahubPath: string;
  /** Prefix arguments: the path of the included `ahub.cjs`. */
  binArgs?: string[];
  env?: NodeJS.ProcessEnv;
  tools: Tool[];
  /**
   * Where packages go. `user`: for the user, in every project (`--global`, run from the home
   * folder). `project`: in the folder `cwd`.
   */
  scope: 'user' | 'project';
  cwd?: string;
}

/**
 * How to run the copy of ahub included in the app: on the Node.js inside Electron itself
 * (`ELECTRON_RUN_AS_NODE`), so nothing has to be installed.
 */
export function ahubCommand(included: { script: string; runtime: string }): {
  ahubPath: string;
  binArgs: string[];
  env: NodeJS.ProcessEnv;
} {
  return { ahubPath: included.runtime, binArgs: [included.script], env: { ELECTRON_RUN_AS_NODE: '1' } };
}

/** Error to show as is to the user. */
export class UserError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly plan?: ChangeData,
    /** What ahub had to say to the user besides the error. */
    readonly notices: string[] = [],
  ) {
    super(message);
  }
}

export type ChangeKind = 'add' | 'update' | 'remove';

/** Skills to copy from one tool to others. */
export interface CopySource {
  from: Tool;
  to: Tool[];
  skills: string[];
}

/** Remarks of ahub that say why something the user asked for will not happen. */
const NOTES = new Set([
  'PACKAGE_NOTHING_TO_INSTALL',
  'SKILL_PATH_UNSUPPORTED',
  'SKILL_ALREADY_THERE_NOTICE',
  'RENAMED_NOTICE',
  'PARTS_NOT_INSTALLED_NOTICE',
  'MCP_ADDRESS_MISSING',
  'MCP_VALUE_NEEDED_NOTICE',
  // Held by a private space of the user: not updated, or not for one more tool.
  'UPDATE_NOT_ACCEPTED',
  'TARGET_NOT_ACCEPTED',
]);

/** The messages of ahub meant for the user: the one about what it counts, said once. */
const noticesOf = (env: Envelope<unknown>): string[] =>
  env.warnings.filter((w) => w.code === 'INSTALL_COUNT_NOTICE').map((w) => w.message);

/** Why the private spaces of the user could not be read. */
function unreadSpaces(env: Envelope<unknown>): string[] {
  return env.warnings.flatMap((w) =>
    w.code === 'SIGN_IN_EXPIRED'
      ? [t('Your sign-in is no longer valid: sign in again, in Settings, to use your private space.')]
      : w.code === 'SPACE_NOT_READ'
        ? [t('Your private space cannot be reached: {0}', [w.message])]
        : [],
  );
}

/** Gateway to the CLI: no installation logic here. */
export class AhubService {
  constructor(private readonly config: () => ServiceConfig) {}

  private get global(): boolean {
    return this.config().scope === 'user';
  }

  /** Where ahub writes what is installed; undefined as long as no project folder is chosen. */
  lockFile(): string | undefined {
    const c = this.config();
    const env = c.env ?? process.env;
    const folder =
      c.scope === 'project' ? c.cwd : env.AHUB_USER_DIR || path.join(env.AHUB_HOME || os.homedir(), '.apm');
    return folder && path.join(folder, 'apm.lock.yaml');
  }

  /** Browsing the catalog needs no project folder; installing and listing what is installed do. */
  private client(needsProject: boolean): AhubClient {
    const c = this.config();
    if (needsProject && c.scope === 'project' && !c.cwd)
      throw new UserError(t('Choose a project folder to install extensions in it.'), 'NO_PROJECT');
    return new AhubClient({
      bin: c.ahubPath || 'ahub',
      cwd: c.scope === 'project' && c.cwd ? c.cwd : os.homedir(),
      ...(c.env ? { env: c.env } : {}),
      ...(c.binArgs ? { binArgs: c.binArgs } : {}),
    });
  }

  private async unwrap<T>(
    run: (client: AhubClient) => Promise<Envelope<T>>,
    needsProject = true,
  ): Promise<Envelope<T>> {
    try {
      return await run(this.client(needsProject));
    } catch (e) {
      if (e instanceof AhubClientError)
        throw new UserError(t('Agenteca could not run ahub: {0}', [e.message]), 'AHUB_UNAVAILABLE');
      throw e;
    }
  }

  private data<T>(env: Envelope<T>): T {
    if (!env.ok || env.data === null)
      throw new UserError(
        env.error?.message ?? t('Unknown error'),
        env.error?.code ?? 'INTERNAL',
        undefined,
        noticesOf(env),
      );
    return env.data;
  }

  async version(): Promise<string> {
    return this.data(await this.unwrap((c) => c.version(), false)).version;
  }
  async installed() {
    return this.data(await this.unwrap((c) => c.list({ global: this.global }))).packages;
  }
  async outdated() {
    return this.data(await this.unwrap((c) => c.outdated({ global: this.global }))).packages;
  }
  /** What is installed, looked at again. `unread`: the list of the withdrawn extensions could not be read. */
  async check() {
    const env = await this.unwrap((c) => c.audit({ global: this.global }));
    return { ...this.data(env), unread: env.warnings.some((w) => w.code === 'WITHDRAWN_NOT_READ') };
  }
  /** `unread`: why a private space of the user could not be read. */
  async search(query: string) {
    const env = await this.unwrap((c) => c.search(query), false);
    return { ...this.data(env), unread: unreadSpaces(env) };
  }
  /** The packs of the catalogs: ready-made sets of extensions for a job. */
  async packs() {
    return this.data(await this.unwrap((c) => c.packs(), false)).packs;
  }
  /** One pack, `name@registry`, with its extensions. */
  async pack(ref: string) {
    const [name, registry] = ref.split('@');
    return this.data(await this.unwrap((c) => c.packs(name, registry ? { registry } : {}), false)).packs[0];
  }
  async info(pkg: string) {
    return this.data(await this.unwrap((c) => c.info(pkg, { files: true }), false));
  }

  private options(tools: Tool[] | undefined, overwrite: string[]) {
    const selected = tools ?? this.config().tools;
    return {
      ...(selected.length > 0 ? { tools: selected } : {}),
      ...(overwrite.length > 0 ? { overwrite } : {}),
      ...(this.global ? { global: true } : {}),
    };
  }

  private planned(env: Envelope<ChangeData>): ChangeData & { notes: string[] } {
    const notes = env.warnings.filter((w) => NOTES.has(w.code)).map((w) => w.message);
    return { ...this.data(env), notes };
  }

  /** Extensions chosen in a pack, `name@registry`, are asked to that pack: it says how to install them. */
  private asked(packages: string[], pack: string | undefined): [string[], { only?: string[] }] {
    return pack ? [[`pack:${pack}`], { only: packages.map((p) => p.split('@')[0]!) }] : [packages, {}];
  }

  /** Computes the plan. Nothing is written. */
  async plan(
    kind: ChangeKind,
    packages: string[],
    tools?: Tool[],
    overwrite: string[] = [],
    pack?: string,
  ): Promise<ChangeData & { notes: string[] }> {
    const [refs, only] = this.asked(packages, pack);
    return this.planned(
      await this.unwrap((c) => c.plan(kind, refs, { ...this.options(tools, overwrite), ...only })),
    );
  }

  /** The skills of each tool: installed by Agenteca, or written by the user. */
  async skills() {
    return this.data(await this.unwrap((c) => c.skills({ global: this.global })));
  }

  async planCopy(source: CopySource, overwrite: string[] = []): Promise<ChangeData & { notes: string[] }> {
    return this.planned(await this.unwrap((c) => c.planCopy(source, this.options([], overwrite))));
  }

  async applyCopy(source: CopySource, planHash: string, overwrite: string[] = []) {
    return this.applied(await this.unwrap((c) => c.applyCopy(source, planHash, this.options([], overwrite))));
  }

  /**
   * Applies the exact plan that the user has just approved. `notices` are the messages of ahub
   * meant for the user (the one about what it counts); an error carries them too.
   */
  async apply(
    kind: ChangeKind,
    packages: string[],
    planHash: string,
    tools?: Tool[],
    overwrite: string[] = [],
    pack?: string,
  ): Promise<ChangeData & { notices: string[] }> {
    const [refs, only] = this.asked(packages, pack);
    return this.applied(
      await this.unwrap((c) => c.apply(kind, refs, planHash, { ...this.options(tools, overwrite), ...only })),
    );
  }

  private applied(env: Envelope<ChangeData>): ChangeData & { notices: string[] } {
    if (!env.ok)
      throw new UserError(
        env.error?.message ?? t('Unknown error'),
        env.error?.code ?? 'INTERNAL',
        env.data ?? undefined,
        noticesOf(env),
      );
    return { ...env.data!, notices: noticesOf(env) };
  }

  /** The account and its private spaces. Without `ask`, only the servers where there was one are asked. */
  async spaces(ask = false) {
    const env = await this.unwrap((c) => c.spaces({ known: !ask }), false);
    const data = this.data(env);
    // Said on the line of the account, with a button to sign in again.
    const said = data.accounts.some((a) => a.expired);
    const warnings = env.warnings.filter((w) => !(said && w.code === 'SIGN_IN_EXPIRED'));
    return { ...data, unread: unreadSpaces({ ...env, warnings }) };
  }
  /**
   * A code to enter on GitHub, or on the site of the company at the address `server`; `finishLogin` then
   * waits for the agreement of the user. The address it takes is the one that comes with the code. `work`:
   * with a Google or Microsoft account of their company.
   */
  async beginLogin(server?: string, work = false) {
    const { code, url } = this.data(
      await this.unwrap(
        (c) => c.beginLogin({ ...(server === undefined ? {} : { server }), ...(work ? { work } : {}) }),
        false,
      ),
    );
    if (!code) throw new UserError(t('Unknown error'), 'INTERNAL');
    return { ...code, server: server === undefined ? undefined : url };
  }
  async finishLogin(signal: AbortSignal, server?: string) {
    return this.data(
      await this.unwrap((c) => c.finishLogin({ signal, ...(server === undefined ? {} : { server }) }), false),
    );
  }
  async logout(registry?: string) {
    return this.data(await this.unwrap((c) => c.logout(registry ? { registry } : {}), false));
  }

  /** Turns the anonymous install counts of ahub on or off. */
  async setInstallCount(on: boolean): Promise<void> {
    this.data(await this.unwrap((c) => c.setConfig('install-count', on ? 'on' : 'off'), false));
  }
}
