import { readFileSync, unwatchFile, watchFile } from 'node:fs';

/**
 * Follows `apm.lock.yaml`, in which `ahub` writes what is installed, where the window shows it. The user may
 * install or remove extensions elsewhere: with `ahub` in a terminal, an assistant, or another git branch.
 * The file is looked at every two seconds: unlike a watch of the system, this works before the file exists,
 * and on every disk.
 */
export class LockWatch {
  private file: string | undefined;
  private known: string | undefined;

  constructor(
    private readonly changed: () => void,
    private readonly interval = 2000,
  ) {}

  private content(): string | undefined {
    try {
      return this.file && readFileSync(this.file, 'utf8');
    } catch {
      return undefined;
    }
  }

  private readonly look = (): void => {
    const now = this.content();
    if (now === this.known) return;
    this.known = now;
    this.changed();
  };

  /**
   * What is installed is about to be read, as `file` tells it: only what differs from it now is a change.
   * Answers whether it already differed from the last reading, which whoever reads tells the rest of the window.
   */
  reading(file: string | undefined): boolean {
    const same = file === this.file;
    if (!same) {
      this.stop();
      this.file = file;
      if (file) watchFile(file, { interval: this.interval, persistent: false }, this.look);
    }
    const before = this.known;
    this.known = this.content();
    return same && before !== this.known;
  }

  stop(): void {
    if (this.file) unwatchFile(this.file, this.look);
    this.file = undefined;
  }
}
