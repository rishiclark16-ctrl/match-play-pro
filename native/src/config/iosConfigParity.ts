/**
 * iOS config parity between the shipped Capacitor app (ios/App/App/Info.plist +
 * App.entitlements) and the native app (app.json + config plugins). Pure: the caller
 * loads the plists. Used by scripts/check-ios-config.ts and the native TestFlight gate.
 */
export type Plist = Record<string, unknown>;

export interface IosConfig {
  infoPlist: Plist;
  entitlements: Plist;
  revenueCatKey?: string;
}

export const SCHEME = 'matchgolf';
/** Background modes the native app may add beyond the Capacitor app's (push). */
export const ALLOWED_EXTRA_BACKGROUND_MODES = ['remote-notification'];

const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const strings = (v: unknown) => asArray(v).filter((x): x is string => typeof x === 'string');

export function urlSchemes(plist: Plist): string[] {
  return asArray(plist.CFBundleURLTypes).flatMap(t => strings((t as Plist)?.CFBundleURLSchemes));
}

/** Returns the problems (empty = in parity). */
export function compareIosConfig(ref: IosConfig, native: IosConfig): string[] {
  const p: string[] = [];
  const ni = native.infoPlist;
  const ri = ref.infoPlist;

  if (!urlSchemes(ni).includes(SCHEME)) p.push(`URL scheme "${SCHEME}" is not registered (CFBundleURLTypes)`);
  for (const s of urlSchemes(ri)) if (!urlSchemes(ni).includes(s)) p.push(`URL scheme "${s}" from the Capacitor app is missing`);

  for (const key of Object.keys(ri).filter(k => /^NS\w+UsageDescription$/.test(k))) {
    const v = ni[key];
    if (typeof v !== 'string' || !v.trim()) p.push(`${key} is missing (the Capacitor app has it)`);
  }

  if (ni.ITSAppUsesNonExemptEncryption !== false) p.push('ITSAppUsesNonExemptEncryption must be false (export compliance)');

  const disp = ri.CFBundleDisplayName;
  if (typeof disp === 'string' && ni.CFBundleDisplayName !== disp) {
    p.push(`CFBundleDisplayName is ${JSON.stringify(ni.CFBundleDisplayName)}, the shipped app's is ${JSON.stringify(disp)}`);
  }

  const ats = ni.NSAppTransportSecurity as Plist | undefined;
  if (ats?.NSAllowsArbitraryLoads === true) p.push('NSAppTransportSecurity allows arbitrary loads (plain http to any host)');

  const refModes = strings(ri.UIBackgroundModes);
  const natModes = strings(ni.UIBackgroundModes);
  for (const m of refModes) if (!natModes.includes(m)) p.push(`background mode "${m}" is missing`);
  for (const m of natModes) {
    if (!refModes.includes(m) && !ALLOWED_EXTRA_BACKGROUND_MODES.includes(m)) {
      p.push(`background mode "${m}" is not in the shipped app (App Review 2.5.4 rejects unused modes)`);
    }
  }

  const re = ref.entitlements;
  const ne = native.entitlements;
  for (const [key, want] of Object.entries(re)) {
    const got = ne[key];
    if (Array.isArray(want)) {
      const missing = strings(want).filter(x => !strings(got).includes(x));
      if (missing.length) p.push(`entitlement ${key} lacks ${missing.join(', ')}`);
    } else if (got !== want) {
      p.push(`entitlement ${key} is ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
    }
  }

  if (ref.revenueCatKey && native.revenueCatKey !== ref.revenueCatKey) {
    p.push(`RevenueCat key differs from the Capacitor app's build setting (${native.revenueCatKey ?? 'none'})`);
  }
  return p;
}

/**
 * A prebuilt app Info.plist must take its version and build from the build settings
 * (fastlane `native_beta` sets them; plugins/withVersionFromBuildSettings.js writes these).
 */
export function versionKeyProblems(plist: Plist): string[] {
  const want: Record<string, string> = {
    CFBundleShortVersionString: '$(MARKETING_VERSION)',
    CFBundleVersion: '$(CURRENT_PROJECT_VERSION)',
  };
  return Object.entries(want)
    .filter(([k, v]) => plist[k] !== v)
    .map(([k, v]) => `Info.plist ${k} is ${JSON.stringify(plist[k])}, expected ${v} (fastlane sets the build setting)`);
}
