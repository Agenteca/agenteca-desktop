import { describe, expect, it } from 'vitest';
import { linkFromArgs, readLink } from '../../src/deeplink';

const packagesOf = (link: string) => readLink(link).packages;

describe('links from the site', () => {
  it('opens the package a link names', () => {
    expect(packagesOf('agenteca://open?package=pdf@agenteca')).toEqual(['pdf@agenteca']);
    expect(packagesOf('agenteca://open/?package=agent-sdk-dev%40agenteca')).toEqual([
      'agent-sdk-dev@agenteca',
    ]);
    expect(packagesOf('agenteca:open?package=docx@agenteca')).toEqual(['docx@agenteca']);
  });

  it('opens every extension of a selection, once each, thirty at most', () => {
    expect(
      packagesOf('agenteca://open?package=pdf%40agenteca&package=docx@agenteca&package=pdf@agenteca'),
    ).toEqual(['pdf@agenteca', 'docx@agenteca']);
    expect(packagesOf('agenteca://open?package=pdf@agenteca&package=../x')).toEqual(['pdf@agenteca']);
    const many = Array.from({ length: 40 }, (_, i) => `package=p${i}@agenteca`).join('&');
    expect(packagesOf(`agenteca://open?${many}`)).toHaveLength(30);
  });

  it('says which pack the extensions were chosen in', () => {
    expect(readLink('agenteca://open?package=pdf%40agenteca&package=docx@agenteca&pack=legal')).toEqual({
      packages: ['pdf@agenteca', 'docx@agenteca'],
      pack: 'legal@agenteca',
    });
    expect(readLink('agenteca://open?package=pdf@agenteca&pack=../x')).toEqual({
      packages: ['pdf@agenteca'],
    });
    expect(readLink('agenteca://open?pack=legal')).toEqual({ packages: [] });
  });

  it('opens an extension of a private space, by its name or its number', () => {
    expect(packagesOf('agenteca://open?package=invoices%40acme-1a2b3c4d')).toEqual([
      'invoices@acme-1a2b3c4d',
    ]);
    expect(packagesOf('agenteca://open?package=space%3Aacme-1a2b3c4d%2F12')).toEqual([
      'space:acme-1a2b3c4d/12',
    ]);
    // Never of a server that the link names.
    for (const ref of ['space:evil.example/acme-1a2b3c4d/12', 'space:acme/../12', 'space:acme/12/files'])
      expect(packagesOf(`agenteca://open?package=${encodeURIComponent(ref)}`), ref).toEqual([]);
  });

  it('says on which site of a company the extension is', () => {
    const at = (server: string) =>
      readLink(`agenteca://open?${new URLSearchParams({ package: 'space:acme-1a2b3c4d/12', server })}`)
        .server;
    expect(at('https://agenteca.acme.example/')).toBe('https://agenteca.acme.example');
    expect(at('https://agenteca.acme.example:8443')).toBe('https://agenteca.acme.example:8443');
    // Neither what the user could not recognise, nor the public site, where they sign in as before.
    for (const server of [
      'https://agenteca.org',
      'http://agenteca.acme.example',
      'https://agenteca.org@evil.example',
      'https://evil.example/?agenteca.acme.example',
      'javascript:alert(1)',
      'agenteca.acme.example',
      `https://${'a'.repeat(300)}.example`,
    ])
      expect(at(server), server).toBeUndefined();
  });

  it('ignores anything else', () => {
    expect(packagesOf('agenteca://install?package=pdf@agenteca')).toEqual([]);
    expect(packagesOf('agenteca://open?package=../../etc@agenteca')).toEqual([]);
    expect(packagesOf('agenteca://open?package=pdf')).toEqual([]);
    expect(packagesOf('https://agenteca.org/open?package=pdf@agenteca')).toEqual([]);
    expect(packagesOf('not a url')).toEqual([]);
  });

  it('finds the link among the arguments of a second launch', () => {
    expect(
      linkFromArgs(['/opt/Agenteca/agenteca', '--no-sandbox', 'agenteca://open?package=pdf@agenteca']),
    ).toEqual({ packages: ['pdf@agenteca'] });
    expect(linkFromArgs(['/opt/Agenteca/agenteca'])).toEqual({ packages: [] });
  });
});
