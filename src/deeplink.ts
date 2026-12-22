/**
 * Links from the catalog site to the app: `agenteca://open?package=pdf@agenteca` opens the page of
 * that extension in the app, and several `package=` open them as a selection to install at once.
 * Nothing more: the link never installs anything, the user still sees the plan and agrees. Anything
 * else, or a reference of an unexpected shape, is ignored.
 */
export const LINK_SCHEME = 'agenteca';

const REF = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}@[a-z0-9][a-z0-9-]{0,62}$/;

/** As many as a selection of the site holds. */
const MAX_PACKAGES = 30;

/** The extensions a link asks to open; none if the link is not one the app understands. */
export function packagesFromLink(link: string): string[] {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return [];
  }
  if (url.protocol !== `${LINK_SCHEME}:`) return [];
  // `agenteca://open?…` (host "open") and `agenteca:open?…` are both accepted.
  const action = url.hostname || url.pathname.replace(/^\/+/, '');
  if (action !== 'open') return [];
  const refs = url.searchParams.getAll('package').filter((ref) => REF.test(ref));
  return [...new Set(refs)].slice(0, MAX_PACKAGES);
}

/** The first link of a command line (Windows and Linux pass the link as an argument). */
export function packagesFromArgs(args: readonly string[]): string[] {
  for (const a of args) {
    if (!a.startsWith(`${LINK_SCHEME}:`)) continue;
    const refs = packagesFromLink(a);
    if (refs.length > 0) return refs;
  }
  return [];
}
