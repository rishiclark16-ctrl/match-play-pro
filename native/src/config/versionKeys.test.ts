import { describe, expect, it } from 'bun:test';
import { versionKeyProblems } from './iosConfigParity';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { VERSION_KEYS } = require('../../plugins/withVersionFromBuildSettings.js');

describe('Info.plist version keys', () => {
  it('accepts what the plugin writes', () => expect(versionKeyProblems(VERSION_KEYS)).toEqual([]));
  it('flags Expo literals (every build would ship as 1)', () => {
    const p = versionKeyProblems({ CFBundleShortVersionString: '3.7', CFBundleVersion: '1' });
    expect(p).toHaveLength(2);
    expect(p[1]).toContain('CFBundleVersion');
  });
});
