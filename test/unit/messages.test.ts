import { describe, expect, it } from 'vitest';
import { isMessage } from '../../src/messages';
import { TOOLS } from '../../src/tools';

describe('messages of the window', () => {
  it('accepts the known messages', () => {
    for (const m of [
      { type: 'ready' },
      { type: 'useUser' },
      { type: 'useProject', path: '/home/me/app' },
      { type: 'search', query: 'pdf', tools: ['claude', 'codex'] },
      { type: 'tab', tab: 'updates' },
      { type: 'tab', tab: 'packs' },
      { type: 'openPack', ref: 'marketing@agenteca' },
      { type: 'usage' },
      { type: 'usage', tag: 'documents' },
      { type: 'act', ref: 'pdf@agenteca', action: 'remove' },
      { type: 'plan', action: 'install', tools: ['cursor'] },
      { type: 'apply', planHash: 'a'.repeat(64) },
      { type: 'openWeb', url: 'https://agenteca.org' },
      { type: 'share' },
      { type: 'copyLink' },
      { type: 'copyExample', index: 0 },
      { type: 'copySkills' },
      { type: 'copyTools', from: 'claude', to: ['codex', 'gemini'] },
      { type: 'toggle', ref: 'pdf@agenteca' },
      { type: 'plan', action: 'copy' },
      { type: 'settings' },
      { type: 'signIn' },
      { type: 'signIn', server: 'agenteca.acme.example' },
      { type: 'workSignIn' },
      { type: 'cancelSignIn' },
      { type: 'openGitHub' },
      { type: 'readSpaces' },
      { type: 'signOut' },
      { type: 'signOut', registry: 'agenteca' },
      // Every tool at once: more than the five main ones.
      { type: 'plan', action: 'install', tools: TOOLS.map((x) => x.id) },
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
      { type: 'tab', tab: 'toString' },
      { type: 'openPack' },
      { type: 'constructor' },
      { type: 'useProject', path: 42 },
      { type: 'apply' },
      { type: 'signOut', registry: 7 },
      { type: 'signIn', server: 7 },
      { type: 'act', ref: 'pdf', action: 'copy' },
      { type: 'copyTools', from: 'emacs', to: [] },
      { type: 'copyExample', index: -1 },
    ])
      expect(isMessage(m), JSON.stringify(m)).toBe(false);
  });
});
