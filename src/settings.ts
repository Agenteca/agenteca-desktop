import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** What the app remembers between two launches. Nothing else is written. */
export interface SettingsData {
  /** `user`: packages for the user, in every project. `project`: in the folder `project`. */
  scope: 'user' | 'project';
  project?: string;
  /** Project folders chosen before, most recent first. */
  recents: string[];
  /** A new version the user chose to skip: the app does not offer it again. */
  skippedVersion?: string;
  /** Version of the AppImage that last offered to be added to the applications. */
  menuAskedVersion?: string;
}

const MAX_RECENTS = 8;
const DEFAULTS: SettingsData = { scope: 'user', recents: [] };

function valid(raw: unknown): SettingsData {
  if (typeof raw !== 'object' || raw === null) return { ...DEFAULTS };
  const r = raw as Record<string, unknown>;
  const recents = Array.isArray(r.recents)
    ? r.recents.filter((x): x is string => typeof x === 'string' && path.isAbsolute(x)).slice(0, MAX_RECENTS)
    : [];
  const project = typeof r.project === 'string' && path.isAbsolute(r.project) ? r.project : undefined;
  const scope = r.scope === 'project' && project ? 'project' : 'user';
  const version = (x: unknown) => (typeof x === 'string' && /^\d+\.\d+\.\d+$/.test(x) ? x : undefined);
  const skippedVersion = version(r.skippedVersion);
  const menuAskedVersion = version(r.menuAskedVersion);
  return {
    scope,
    ...(project ? { project } : {}),
    recents,
    ...(skippedVersion ? { skippedVersion } : {}),
    ...(menuAskedVersion ? { menuAskedVersion } : {}),
  };
}

/** Settings kept in a JSON file of the app's own folder (`settings.json`). */
export class Settings {
  private data: SettingsData;

  constructor(private readonly file: string) {
    let raw: unknown;
    try {
      raw = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      raw = undefined;
    }
    this.data = valid(raw);
  }

  get(): SettingsData {
    return { ...this.data, recents: [...this.data.recents] };
  }

  update(changes: Partial<SettingsData>): void {
    this.data = valid({ ...this.data, ...changes });
    this.save();
  }

  /** Installs go to `folder` from now on; it moves to the top of the recent projects. */
  useProject(folder: string): void {
    const recents = [folder, ...this.data.recents.filter((x) => x !== folder)].slice(0, MAX_RECENTS);
    this.update({ scope: 'project', project: folder, recents });
  }

  private save(): void {
    mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(this.data, null, 2)}\n`);
    renameSync(tmp, this.file);
  }
}
