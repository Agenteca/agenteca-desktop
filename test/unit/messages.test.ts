import { describe, expect, it } from 'vitest';
import { isMessage } from '../../src/messages';

describe('messages of the window', () => {
  it('accepts the known messages', () => {
    for (const m of [
      { type: 'ready' },
      { type: 'useUser' },
      { type: 'useProject', path: '/home/me/app' },
      { type: 'search', query: 'pdf', tools: ['claude', 'codex'] },
      { type: 'tab', tab: 'updates' },
      { type: 'usage' },
      { type: 'usage', tag: 'documents' },
      { type: 'act', ref: 'pdf@agenteca', action: 'remove' },
      { type: 'plan', action: 'install', tools: ['cursor'] },
      { type: 'apply', planHash: 'a'.repeat(64) },
      { type: 'openWeb', url: 'https://agenteca.org' },
    ])
      expect(isMessage(m), JSON.stringify(m)).toBe(true);
  });

  it('ignores anything else', () => {
    for (const m of [
      null,
      'ready',
      { type: 'run', command: 'rm -rf /' },
      { type: 'search', query: 'x', tools: ['emacs'] },
      { type: 'search', query: 'x'.repeat(501), tools: [] },
      { type: 'act', ref: 'pdf', action: 'format' },
      { type: 'tab', tab: 'settings' },
      { type: 'useProject', path: 42 },
      { type: 'apply' },
    ])
      expect(isMessage(m), JSON.stringify(m)).toBe(false);
  });
});
