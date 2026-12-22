import { describe, expect, it } from 'bun:test';
import { compareIosConfig, type IosConfig } from './iosConfigParity';

const ref: IosConfig = {
  infoPlist: {
    CFBundleDisplayName: 'MATCH Golf',
    CFBundleURLTypes: [{ CFBundleURLSchemes: ['matchgolf'] }],
    NSCameraUsageDescription: 'camera',
    NSMicrophoneUsageDescription: 'mic',
    ITSAppUsesNonExemptEncryption: false,
  },
  entitlements: {
    'aps-environment': 'production',
    'com.apple.developer.associated-domains': ['applinks:matchgolf.dev'],
  },
  revenueCatKey: 'appl_x',
};
const good: IosConfig = {
  infoPlist: { ...ref.infoPlist, UIBackgroundModes: ['remote-notification'], CFBundleURLTypes: [{ CFBundleURLSchemes: ['matchgolf', 'dev.matchgolf.app'] }] },
  entitlements: { ...ref.entitlements, 'com.apple.developer.applesignin': ['Default'] },
  revenueCatKey: 'appl_x',
};

describe('compareIosConfig', () => {
  it('passes a matching config (extra push mode and schemes allowed)', () => {
    expect(compareIosConfig(ref, good)).toEqual([]);
  });
  it('names each gap', () => {
    const bad: IosConfig = {
      infoPlist: { CFBundleDisplayName: 'MATCH', NSMicrophoneUsageDescription: ' ', UIBackgroundModes: ['audio'], NSAppTransportSecurity: { NSAllowsArbitraryLoads: true } },
      entitlements: { 'aps-environment': 'development' },
      revenueCatKey: 'appl_y',
    };
    const p = compareIosConfig(ref, bad).join('\n');
    for (const s of ['URL scheme "matchgolf"', 'NSCameraUsageDescription', 'NSMicrophoneUsageDescription', 'ITSAppUsesNonExemptEncryption', 'CFBundleDisplayName', 'arbitrary loads', '"audio"', 'aps-environment', 'associated-domains', 'RevenueCat']) {
      expect(p).toContain(s);
    }
  });
});
