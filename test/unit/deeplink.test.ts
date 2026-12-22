import { describe, expect, it } from 'vitest';
import { packageFromArgs, packageFromLink } from '../../src/deeplink';

describe('links from the site', () => {
  it('opens the package a link names', () => {
    expect(packageFromLink('agenteca://open?package=pdf@agenteca')).toBe('pdf@agenteca');
    expect(packageFromLink('agenteca://open/?package=agent-sdk-dev%40agenteca')).toBe(
      'agent-sdk-dev@agenteca',
    );
    expect(packageFromLink('agenteca:open?package=docx@agenteca')).toBe('docx@agenteca');
  });

  it('ignores anything else', () => {
    expect(packageFromLink('agenteca://install?package=pdf@agenteca')).toBeUndefined();
    expect(packageFromLink('agenteca://open?package=../../etc@agenteca')).toBeUndefined();
    expect(packageFromLink('agenteca://open?package=pdf')).toBeUndefined();
    expect(packageFromLink('https://agenteca.org/open?package=pdf@agenteca')).toBeUndefined();
    expect(packageFromLink('not a url')).toBeUndefined();
  });

  it('finds the link among the arguments of a second launch', () => {
    expect(
      packageFromArgs(['/opt/Agenteca/agenteca', '--no-sandbox', 'agenteca://open?package=pdf@agenteca']),
    ).toBe('pdf@agenteca');
    expect(packageFromArgs(['/opt/Agenteca/agenteca'])).toBeUndefined();
  });
});
