/**
 * Texts of the app are written in English. The bundles in `l10n/bundle.l10n.<language>.json` map
 * each English text to its translation (the same format as the VS Code extension); the app picks
 * the one matching the language of the system at start.
 */
import es from '../l10n/bundle.l10n.es.json';
import fr from '../l10n/bundle.l10n.fr.json';
import hi from '../l10n/bundle.l10n.hi.json';
import zhCn from '../l10n/bundle.l10n.zh-cn.json';

export type Translate = (message: string, args: (string | number | boolean)[]) => string;

const BUNDLES: Record<string, Record<string, string>> = { es, fr, hi, 'zh-cn': zhCn };

function fillIn(message: string, args: readonly unknown[]): string {
  return message.replace(/\{(\d+)\}/g, (placeholder, index: string) => {
    const i = Number(index);
    return i < args.length ? String(args[i]) : placeholder;
  });
}

let translate: Translate = fillIn;
let current = 'en';

/** Called with a custom translator in tests; without one, texts stay in English. */
export function setTranslator(fn: Translate | undefined): void {
  translate = fn ?? fillIn;
}

/** Language of the system ("fr-FR", "zh-CN", "pt-BR"…) → bundle used, or English. */
export function bundleLanguage(locale: string): string {
  const lower = locale.toLowerCase().replace('_', '-');
  if (lower.startsWith('zh')) return 'zh-cn';
  const base = lower.split('-')[0] ?? 'en';
  return base in BUNDLES ? base : 'en';
}

/** Chooses the language of every text, from the locale of the system. Returns the language used. */
export function useLanguage(locale: string): string {
  current = bundleLanguage(locale);
  const bundle = BUNDLES[current];
  setTranslator(bundle ? (message, args) => fillIn(bundle[message] ?? message, args) : undefined);
  return current;
}

/** Language in use: "en", "fr", "es", "zh-cn" or "hi". */
export function language(): string {
  return current;
}

/** Translate `message` (a literal: it is the key in the bundles), replacing `{0}`, `{1}`… with `args`. */
export function t(message: string, args: readonly (string | number | boolean)[] = []): string {
  return translate(message, [...args]);
}

/**
 * Translate a text that depends on a count. `forms` is "singular|plural" (a literal: it is the key in
 * the bundles); `{0}` is the count, further values start at `{1}`. A language with one form gives one.
 */
export function plural(
  count: number,
  forms: string,
  args: readonly (string | number | boolean)[] = [],
): string {
  const variants = translate(forms, []).split('|');
  const one = new Intl.PluralRules(current).select(count) === 'one';
  return fillIn(variants[one ? 0 : variants.length - 1] ?? '', [
    new Intl.NumberFormat(current).format(count),
    ...args,
  ]);
}

/** Language of the app → value for AHUB_LANG, so that ahub answers in the same language. */
export function ahubLanguage(lang: string): string {
  return lang.toLowerCase().split('-')[0] ?? 'en';
}
