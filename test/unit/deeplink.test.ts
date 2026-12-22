import { describe, expect, it } from 'vitest';
import { packagesFromArgs, packagesFromLink } from '../../src/deeplink';

describe('links from the site', () => {
  it('opens the package a link names', () => {
    expect(packagesFromLink('agenteca://open?package=pdf@agenteca')).toEqual(['pdf@agenteca']);
    expect(packagesFromLink('agenteca://open/?package=agent-sdk-dev%40agenteca')).toEqual([
      'agent-sdk-dev@agenteca',
    ]);
    expect(packagesFromLink('agenteca:open?package=docx@agenteca')).toEqual(['docx@agenteca']);
  });

  it('opens every extension of a selection, once each, thirty at most', () => {
    expect(
      packagesFromLink('agenteca://open?package=pdf%40agenteca&package=docx@agenteca&package=pdf@agenteca'),
    ).toEqual(['pdf@agenteca', 'docx@agenteca']);
    expect(packagesFromLink('agenteca://open?package=pdf@agenteca&package=../x')).toEqual(['pdf@agenteca']);
    const many = Array.from({ length: 40 }, (_, i) => `package=p${i}@agenteca`).join('&');
    expect(packagesFromLink(`agenteca://open?${many}`)).toHaveLength(30);
  });

  it('ignores anything else', () => {
    expect(packagesFromLink('agenteca://install?package=pdf@agenteca')).toEqual([]);
    expect(packagesFromLink('agenteca://open?package=../../etc@agenteca')).toEqual([]);
    expect(packagesFromLink('agenteca://open?package=pdf')).toEqual([]);
    expect(packagesFromLink('https://agenteca.org/open?package=pdf@agenteca')).toEqual([]);
    expect(packagesFromLink('not a url')).toEqual([]);
  });

  it('finds the link among the arguments of a second launch', () => {
    expect(
      packagesFromArgs(['/opt/Agenteca/agenteca', '--no-sandbox', 'agenteca://open?package=pdf@agenteca']),
    ).toEqual(['pdf@agenteca']);
    expect(packagesFromArgs(['/opt/Agenteca/agenteca'])).toEqual([]);
  });
});
