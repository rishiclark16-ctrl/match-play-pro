// @ts-nocheck -- bun script (node built-ins, untyped plist); logic is typed in src/config/iosConfigParity.ts
/**
 * Checks the native app's iOS config against the shipped Capacitor app:
 * URL scheme, usage strings, export compliance, display name, ATS, background modes,
 * entitlements (Sign in with Apple, associated domains, push) and the RevenueCat key.
 *
 *   bun scripts/check-ios-config.ts                  # app.json + plugins (expo config --type introspect)
 *   bun scripts/check-ios-config.ts --prebuilt ios   # a prebuilt native/ios project
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import plist from 'plist';
import { compareIosConfig, versionKeyProblems, type IosConfig, type Plist } from '../src/config/iosConfigParity';
import { REVENUECAT_IOS_KEY } from '../src/features/subscription/model';

const native = resolve(import.meta.dir, '..');
const capIos = resolve(native, '../ios/App');
const readPlist = (f: string) => plist.parse(readFileSync(f, 'utf8')) as Plist;

const pbx = readFileSync(join(capIos, 'App.xcodeproj/project.pbxproj'), 'utf8');
const ref: IosConfig = {
  infoPlist: readPlist(join(capIos, 'App/Info.plist')),
  entitlements: readPlist(join(capIos, 'App/App.entitlements')),
  revenueCatKey: pbx.match(/REVENUECAT_API_KEY = "?([^";]+)"?;/)?.[1],
};

let mine: IosConfig;
const at = process.argv.indexOf('--prebuilt');
if (at > 0) {
  const dir = resolve(process.argv[at + 1] ?? 'ios');
  const appDir = readdirSync(dir).map(d => join(dir, d)).find(d => existsSync(join(d, 'Info.plist')) && readdirSync(d).some(f => f.endsWith('.entitlements')));
  if (!appDir) throw new Error(`no app folder with Info.plist + .entitlements in ${dir}`);
  const ent = readdirSync(appDir).find(f => f.endsWith('.entitlements'))!;
  mine = { infoPlist: readPlist(join(appDir, 'Info.plist')), entitlements: readPlist(join(appDir, ent)), revenueCatKey: REVENUECAT_IOS_KEY };
} else {
  const out = execFileSync('npx', ['expo', 'config', '--type', 'introspect', '--json'], { cwd: native, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const ios = JSON.parse(out).ios ?? {};
  mine = { infoPlist: ios.infoPlist ?? {}, entitlements: ios.entitlements ?? {}, revenueCatKey: REVENUECAT_IOS_KEY };
}

const problems = compareIosConfig(ref, mine);
if (at > 0) problems.push(...versionKeyProblems(mine.infoPlist));
if (problems.length) {
  console.error(`iOS config differs from the shipped app:\n  - ${problems.join('\n  - ')}`);
  process.exit(1);
}
console.log('iOS config in parity with ios/App/App (scheme, usage strings, encryption, ATS, background modes, entitlements, RevenueCat' + (at > 0 ? ', version keys' : '') + ')');
