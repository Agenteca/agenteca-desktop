import type { InstalledPackageData } from '@agenteca/cli/client';

/** How long what is installed is taken as still sound: a catalog may withdraw something in the meantime. */
const SOUND_FOR = 6 * 60 * 60 * 1000;

/**
 * Looks again at what is installed without being asked: at the start, when it changes, and from time
 * to time. Only a danger is said; the rest waits for the page of the check.
 */
export class Watch {
  private last: { what: string; at: number } | undefined;
  private alert: string | undefined;

  constructor(
    /** The danger there is in what is installed, in one sentence. */
    private readonly look: () => Promise<string | undefined>,
    private readonly say: (alert: string | undefined) => void,
  ) {}

  /** To call each time the lists are read. `where`: the folder they are about. */
  async follow(where: string | undefined, installed: InstalledPackageData[]): Promise<void> {
    const what = JSON.stringify([where, installed.map((p) => [p.identity, p.commit, p.version])]);
    const now = Date.now();
    if (this.last?.what === what && !this.alert && now - this.last.at < SOUND_FOR) return;
    const mine = (this.last = { what, at: now });
    try {
      const alert = installed.length > 0 ? await this.look() : undefined;
      if (this.last === mine) this.tell(alert);
    } catch {
      // Not looked at: it will be, the next time the lists are read.
      if (this.last === mine) this.last = undefined;
    }
  }

  /** What a check has just found. */
  tell(alert: string | undefined): void {
    if (alert === this.alert) return;
    this.alert = alert;
    this.say(alert);
  }
}
