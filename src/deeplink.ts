/**
 * Links from the catalog site to the app: `agenteca://open?package=pdf@agenteca` opens the page of
 * that extension in the app, and several `package=` open them as a selection to install at once. With
 * `pack=marketing`, they are what the user ticked in that pack. With `server=https://…`, the extension
 * is on the site of a company: the user is first asked to sign in there.
 * Nothing more: the link never installs anything, the user still sees the plan and agrees. Anything
 * else, or a reference of an unexpected shape, is ignored.
 */
export const LINK_SCHEME = 'agenteca';

/** `pdf@agenteca`, or an extension of a private space: `invoices@acme-1a2b3c4d`, `space:acme-1a2b3c4d/12`. */
const REF =
  /^(?:[A-Za-z0-9][A-Za-z0-9._-]{0,99}@[a-z0-9][a-z0-9-]{0,62}|space:[a-z0-9][a-z0-9-]{0,62}\/\d{1,10})$/;

/** As many as a selection of the site holds. */
const MAX_PACKAGES = 30;

const PACK = /^[a-z0-9][a-z0-9-]{0,62}$/;

/** What a link asks to open. */
export interface Link {
  packages: string[];
  /** The pack they were chosen in, `name@registry`. */
  pack?: string;
  /** The site of the company that has them, when it is not the official one. */
  server?: string;
}

const NOTHING: Link = { packages: [] };

/** The address of a site, without its pages; none if the user could not recognise it as it is. */
function readServer(given: string | null): string | undefined {
  if (!given || given.length > 300 || !URL.canParse(given)) return undefined;
  const url = new URL(given);
  const plain = url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash;
  if (!plain || url.hostname === 'agenteca.org') return undefined;
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

/** The extensions a link asks to open; none if the link is not one the app understands. */
export function readLink(link: string): Link {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return NOTHING;
  }
  if (url.protocol !== `${LINK_SCHEME}:`) return NOTHING;
  // `agenteca://open?…` (host "open") and `agenteca:open?…` are both accepted.
  const action = url.hostname || url.pathname.replace(/^\/+/, '');
  if (action !== 'open') return NOTHING;
  const refs = url.searchParams.getAll('package').filter((ref) => REF.test(ref));
  const packages = [...new Set(refs)].slice(0, MAX_PACKAGES);
  const pack = url.searchParams.get('pack');
  const server = readServer(url.searchParams.get('server'));
  if (packages.length === 1 && server) return { packages, server };
  if (packages.length === 0 || !pack || !PACK.test(pack)) return { packages };
  return { packages, pack: `${pack}@${packages[0]!.split('@')[1]}` };
}

/** The first link of a command line (Windows and Linux pass the link as an argument). */
export function linkFromArgs(args: readonly string[]): Link {
  for (const a of args) {
    if (!a.startsWith(`${LINK_SCHEME}:`)) continue;
    const link = readLink(a);
    if (link.packages.length > 0) return link;
  }
  return NOTHING;
}
