/**
 * Links from the catalog site to the app: `agenteca://open?package=pdf@agenteca` opens the page of
 * that package in the app. Nothing more: the link never installs anything, the user still sees the
 * plan and agrees. Anything else, or a reference of an unexpected shape, is ignored.
 */
export const LINK_SCHEME = 'agenteca';

const REF = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}@[a-z0-9][a-z0-9-]{0,62}$/;

/** The package a link asks to open, if the link is one the app understands. */
export function packageFromLink(link: string): string | undefined {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return undefined;
  }
  if (url.protocol !== `${LINK_SCHEME}:`) return undefined;
  // `agenteca://open?…` (host "open") and `agenteca:open?…` are both accepted.
  const action = url.hostname || url.pathname.replace(/^\/+/, '');
  if (action !== 'open') return undefined;
  const ref = url.searchParams.get('package') ?? '';
  return REF.test(ref) ? ref : undefined;
}

/** The first link of a command line (Windows and Linux pass the link as an argument). */
export function packageFromArgs(args: readonly string[]): string | undefined {
  for (const a of args) {
    if (!a.startsWith(`${LINK_SCHEME}:`)) continue;
    const ref = packageFromLink(a);
    if (ref) return ref;
  }
  return undefined;
}
