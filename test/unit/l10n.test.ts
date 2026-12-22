import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  ahubLanguage,
  bundleLanguage,
  language,
  plural,
  setTranslator,
  t,
  useLanguage,
} from '../../src/l10n';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const LANGUAGES = ['fr', 'es', 'zh-cn', 'hi'];
const json = (file: string): Record<string, string> =>
  JSON.parse(readFileSync(path.join(root, file), 'utf8')) as Record<string, string>;

/** Every text passed as a literal to t() or plural() in the sources. */
function sourceMessages(): Set<string> {
  const found = new Set<string>();
  const call = /(?:\bt\(\s*|\bplural\([^'"`;]*?)('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*")/g;
  for (const name of readdirSync(path.join(root, 'src'))) {
    if (name === 'l10n.ts') continue;
    for (const m of readFileSync(path.join(root, 'src', name), 'utf8').matchAll(call))
      found.add(m[1]!.slice(1, -1).replace(/\\(.)/g, (_, c: string) => (c === 'n' ? '\n' : c)));
  }
  return found;
}

const placeholders = (s: string): string[] =>
  [...new Set([...s.matchAll(/\{\d+\}/g)].map((m) => m[0]))].sort();

describe('translations of the app', () => {
  const messages = sourceMessages();

  it('finds the texts of the sources', () => {
    expect(messages.size).toBeGreaterThan(50);
    expect(t('Update {0}', ['demo'])).toBe('Update demo');
  });

  it.each(LANGUAGES)('bundle %s translates every text of the code, and nothing else', (language) => {
    const bundle = json(`l10n/bundle.l10n.${language}.json`);
    const keys = Object.keys(bundle);
    expect(
      [...messages].filter((m) => !(m in bundle)),
      'texts with no translation',
    ).toEqual([]);
    expect(
      keys.filter((k) => !messages.has(k)),
      'translations of texts that no longer exist',
    ).toEqual([]);
    expect(keys).toEqual([...keys].sort());
    for (const [source, translation] of Object.entries(bundle)) {
      expect(translation.trim(), source).not.toBe('');
      expect(placeholders(translation), source).toEqual(placeholders(source));
      // Singular and plural, or a single form for the languages that have one.
      expect(translation.split('|').length, source).toBeLessThanOrEqual(source.split('|').length);
    }
  });

  it('picks the bundle of the system language, or English', () => {
    expect(bundleLanguage('fr-FR')).toBe('fr');
    expect(bundleLanguage('es-419')).toBe('es');
    expect(bundleLanguage('zh-CN')).toBe('zh-cn');
    expect(bundleLanguage('zh_TW')).toBe('zh-cn');
    expect(bundleLanguage('hi-IN')).toBe('hi');
    expect(bundleLanguage('de-DE')).toBe('en');
    expect(bundleLanguage('')).toBe('en');
  });

  it('translates once a language is chosen, and fills in the placeholders', () => {
    expect(useLanguage('fr-FR')).toBe('fr');
    expect(language()).toBe('fr');
    expect(t('Extensions are installed in the folder {0}.', ['/tmp/x'])).toBe(
      'Les extensions s’installent dans le dossier /tmp/x.',
    );
    expect(plural(1, '{0} extension installed.|{0} extensions installed.')).toBe('1 extension installée.');
    expect(plural(3, '{0} extension installed.|{0} extensions installed.')).toBe('3 extensions installées.');
    expect(t('A text with no translation {0}', ['ok'])).toBe('A text with no translation ok');
    useLanguage('en-US');
    expect(t('Close')).toBe('Close');
    setTranslator(undefined);
  });

  it('tells ahub which language the app uses', () => {
    expect(ahubLanguage('fr')).toBe('fr');
    expect(ahubLanguage('zh-cn')).toBe('zh');
    expect(ahubLanguage('en')).toBe('en');
  });
});
