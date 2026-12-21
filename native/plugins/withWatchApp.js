/**
 * Expo config plugin: adds the MATCH Apple Watch app to the prebuilt iOS project.
 * Port of scripts/ios/add-watch-target.rb (the Capacitor project's version) for
 * `expo prebuild`, which regenerates native/ios from scratch:
 *   - target "MatchWatch": watchOS 10 SwiftUI app (dev.matchgolf.app.watchkitapp),
 *     compiled from ios/App/MatchWatch/App/*.swift + Core/*.swift, with its icon
 *     (Assets.xcassets) and Info.plist (WKApplication). The sources are referenced in
 *     place (group path ../../ios/App/MatchWatch from native/ios), never copied;
 *   - "Embed Watch Content" (products directory, $(CONTENTS_FOLDER_PATH)/Watch) right
 *     after Copy Bundle Resources, ahead of every script phase (CocoaPods' [CP] phases),
 *     plus a target dependency, so every app build carries the watch app;
 *   - MARKETING_VERSION / CURRENT_PROJECT_VERSION on both targets from app.json
 *     (`version`, `ios.buildNumber`): Apple requires the two apps to match.
 * Idempotent: an existing MatchWatch target is brought back in step, not duplicated.
 *
 * CI check of a prebuilt project:  node native/plugins/withWatchApp.js --check native/ios
 */
const fs = require('fs');
const path = require('path');

const TARGET = 'MatchWatch';
const BUNDLE_ID = 'dev.matchgolf.app.watchkitapp';
const COMPANION_ID = 'dev.matchgolf.app';
const TEAM = 'YPMSN56J9D';
const WATCHOS = '10.0';
const EMBED = 'Embed Watch Content';
const WATCH_REL = '../../ios/App/MatchWatch'; // from native/ios (SRCROOT)

const q = s => `"${String(s).replace(/"/g, '\\"')}"`;
const unq = s => (typeof s === 'string' ? s.replace(/^"(.*)"$/, '$1') : s);

function watchSettings(version, build) {
  return {
    PRODUCT_BUNDLE_IDENTIFIER: BUNDLE_ID,
    PRODUCT_NAME: '"$(TARGET_NAME)"',
    INFOPLIST_KEY_CFBundleDisplayName: 'MATCH',
    INFOPLIST_KEY_WKCompanionAppBundleIdentifier: COMPANION_ID,
    INFOPLIST_KEY_WKRunsIndependentlyOfCompanionApp: 'NO',
    INFOPLIST_KEY_UISupportedInterfaceOrientations: '"UIInterfaceOrientationPortrait UIInterfaceOrientationPortraitUpsideDown"',
    GENERATE_INFOPLIST_FILE: 'YES',
    INFOPLIST_FILE: q(`${WATCH_REL}/Info.plist`),
    ASSETCATALOG_COMPILER_APPICON_NAME: 'AppIcon',
    SDKROOT: 'watchos',
    TARGETED_DEVICE_FAMILY: '4',
    WATCHOS_DEPLOYMENT_TARGET: WATCHOS,
    SKIP_INSTALL: 'YES',
    SWIFT_VERSION: '5.0',
    SWIFT_EMIT_LOC_STRINGS: 'YES',
    ENABLE_PREVIEWS: 'YES',
    DEVELOPMENT_TEAM: TEAM,
    CODE_SIGN_STYLE: 'Automatic',
    LD_RUNPATH_SEARCH_PATHS: ['"$(inherited)"', '"@executable_path/Frameworks"'],
    MARKETING_VERSION: q(version),
    CURRENT_PROJECT_VERSION: q(build),
  };
}

function swiftFiles(watchDir, sub) {
  return fs.readdirSync(path.join(watchDir, sub)).filter(f => f.endsWith('.swift')).sort();
}

function section(objects, isa) {
  return (objects[isa] = objects[isa] || {});
}

function entries(objects, isa) {
  return Object.entries(objects[isa] || {}).filter(([k]) => !k.endsWith('_comment'));
}

function put(project, isa, obj, comment) {
  const uuid = project.generateUuid();
  const s = section(project.hash.project.objects, isa);
  s[uuid] = obj;
  if (comment) s[`${uuid}_comment`] = comment;
  return uuid;
}

function findTarget(objects, name) {
  return entries(objects, 'PBXNativeTarget').find(([, t]) => unq(t.name) === name);
}

function appTarget(objects) {
  return entries(objects, 'PBXNativeTarget').find(
    ([, t]) => unq(t.productType) === 'com.apple.product-type.application' && unq(t.name) !== TARGET,
  );
}

function configsOf(objects, listId) {
  const list = objects.XCConfigurationList[listId];
  return list.buildConfigurations.map(c => objects.XCBuildConfiguration[c.value]);
}

function phaseIsa(objects, id) {
  for (const isa of ['PBXSourcesBuildPhase', 'PBXResourcesBuildPhase', 'PBXFrameworksBuildPhase', 'PBXCopyFilesBuildPhase', 'PBXShellScriptBuildPhase', 'PBXHeadersBuildPhase']) {
    if (objects[isa] && objects[isa][id]) return isa;
  }
  return null;
}

/** Puts Embed Watch Content right after Copy Bundle Resources (Xcode: "Cycle inside App" otherwise). */
function orderEmbedPhase(objects, app, embedId) {
  const phases = app.buildPhases;
  const at = phases.findIndex(p => p.value === embedId);
  const [embed] = phases.splice(at, 1);
  const res = phases.findIndex(p => phaseIsa(objects, p.value) === 'PBXResourcesBuildPhase');
  phases.splice(res + 1, 0, embed);
}

function addWatchTarget(project, { watchDir, version, build }) {
  const objects = project.hash.project.objects;
  const [, app] = appTarget(objects) || [];
  if (!app) throw new Error('withWatchApp: iOS app target not found');

  // Both targets carry the same version and build.
  for (const c of configsOf(objects, app.buildConfigurationList)) {
    c.buildSettings.MARKETING_VERSION = q(version);
    c.buildSettings.CURRENT_PROJECT_VERSION = q(build);
  }

  const existing = findTarget(objects, TARGET);
  if (existing) {
    // Already there (prebuild without --clean): refresh settings, sources and phase order.
    const [, watch] = existing;
    for (const c of configsOf(objects, watch.buildConfigurationList)) Object.assign(c.buildSettings, watchSettings(version, build));
    syncSources(project, watch, watchDir);
    const embed = app.buildPhases.find(p => unq(p.comment) === EMBED);
    if (embed) orderEmbedPhase(objects, app, embed.value);
    return project;
  }

  // ── File references (in place, relative to the MatchWatch group) ─────────────
  const ref = (p, type, comment) => put(project, 'PBXFileReference', {
    isa: 'PBXFileReference', lastKnownFileType: type, path: q(p), sourceTree: '"<group>"',
  }, comment || path.basename(p));
  const groupOf = (name, p, children) => put(project, 'PBXGroup', {
    isa: 'PBXGroup', children: children.map(c => ({ value: c.id, comment: c.name })), path: q(p), sourceTree: '"<group>"',
  }, name);

  const appSources = swiftFiles(watchDir, 'App').map(f => ({ id: ref(f, 'sourcecode.swift'), name: f }));
  const coreSources = swiftFiles(watchDir, 'Core').map(f => ({ id: ref(f, 'sourcecode.swift'), name: f }));
  const assets = { id: ref('Assets.xcassets', 'folder.assetcatalog'), name: 'Assets.xcassets' };
  const plist = { id: ref('Info.plist', 'text.plist.xml'), name: 'Info.plist' };
  const appGroup = { id: groupOf('App', 'App', appSources), name: 'App' };
  const coreGroup = { id: groupOf('Core', 'Core', coreSources), name: 'Core' };
  const watchGroup = groupOf(TARGET, WATCH_REL, [appGroup, coreGroup, assets, plist]);

  const product = put(project, 'PBXFileReference', {
    isa: 'PBXFileReference', explicitFileType: 'wrapper.application', includeInIndex: 0,
    path: `${TARGET}.app`, sourceTree: 'BUILT_PRODUCTS_DIR',
  }, `${TARGET}.app`);

  const rootProject = objects.PBXProject[project.hash.project.rootObject];
  const mainGroup = objects.PBXGroup[rootProject.mainGroup];
  mainGroup.children.push({ value: watchGroup, comment: TARGET });
  const productsGroup = entries(objects, 'PBXGroup').find(([, g]) => unq(g.name) === 'Products');
  if (productsGroup) productsGroup[1].children.push({ value: product, comment: `${TARGET}.app` });

  // ── Build phases ────────────────────────────────────────────────────────────
  const buildFile = (fileRef, name, phase, settings) => ({
    value: put(project, 'PBXBuildFile', { isa: 'PBXBuildFile', fileRef, fileRef_comment: name, ...(settings ? { settings } : {}) }, `${name} in ${phase}`),
    comment: `${name} in ${phase}`,
  });
  const sources = put(project, 'PBXSourcesBuildPhase', {
    isa: 'PBXSourcesBuildPhase', buildActionMask: 2147483647,
    files: [...appSources, ...coreSources].map(s => buildFile(s.id, s.name, 'Sources')),
    runOnlyForDeploymentPostprocessing: 0,
  }, 'Sources');
  const resources = put(project, 'PBXResourcesBuildPhase', {
    isa: 'PBXResourcesBuildPhase', buildActionMask: 2147483647,
    files: [buildFile(assets.id, 'Assets.xcassets', 'Resources')], runOnlyForDeploymentPostprocessing: 0,
  }, 'Resources');
  const frameworks = put(project, 'PBXFrameworksBuildPhase', {
    isa: 'PBXFrameworksBuildPhase', buildActionMask: 2147483647, files: [], runOnlyForDeploymentPostprocessing: 0,
  }, 'Frameworks');

  // ── Build configurations ────────────────────────────────────────────────────
  const appConfigs = configsOf(objects, app.buildConfigurationList);
  const configIds = appConfigs.map(c => {
    const name = unq(c.name);
    const id = put(project, 'XCBuildConfiguration', {
      isa: 'XCBuildConfiguration',
      buildSettings: {
        ...watchSettings(version, build),
        ...(name === 'Debug' ? { SWIFT_OPTIMIZATION_LEVEL: '"-Onone"', SWIFT_ACTIVE_COMPILATION_CONDITIONS: '"DEBUG $(inherited)"' } : { SWIFT_COMPILATION_MODE: 'wholemodule' }),
      },
      name,
    }, name);
    return { value: id, comment: name };
  });
  const configList = put(project, 'XCConfigurationList', {
    isa: 'XCConfigurationList', buildConfigurations: configIds,
    defaultConfigurationIsVisible: 0, defaultConfigurationName: 'Release',
  }, `Build configuration list for PBXNativeTarget "${TARGET}"`);

  // ── Target ──────────────────────────────────────────────────────────────────
  const watchId = put(project, 'PBXNativeTarget', {
    isa: 'PBXNativeTarget', buildConfigurationList: configList,
    buildConfigurationList_comment: `Build configuration list for PBXNativeTarget "${TARGET}"`,
    buildPhases: [
      { value: sources, comment: 'Sources' }, { value: frameworks, comment: 'Frameworks' }, { value: resources, comment: 'Resources' },
    ],
    buildRules: [], dependencies: [], name: TARGET, productName: TARGET,
    productReference: product, productReference_comment: `${TARGET}.app`,
    productType: '"com.apple.product-type.application"',
  }, TARGET);
  rootProject.targets.push({ value: watchId, comment: TARGET });
  rootProject.attributes = rootProject.attributes || {};
  rootProject.attributes.TargetAttributes = rootProject.attributes.TargetAttributes || {};
  rootProject.attributes.TargetAttributes[watchId] = {
    CreatedOnToolsVersion: '16.0', DevelopmentTeam: TEAM, ProvisioningStyle: 'Automatic',
  };

  // ── Embed in the iPhone app ─────────────────────────────────────────────────
  const proxy = put(project, 'PBXContainerItemProxy', {
    isa: 'PBXContainerItemProxy', containerPortal: project.hash.project.rootObject,
    containerPortal_comment: 'Project object', proxyType: 1, remoteGlobalIDString: watchId, remoteInfo: TARGET,
  }, 'PBXContainerItemProxy');
  const dependency = put(project, 'PBXTargetDependency', {
    isa: 'PBXTargetDependency', target: watchId, target_comment: TARGET, targetProxy: proxy, targetProxy_comment: 'PBXContainerItemProxy',
  }, 'PBXTargetDependency');
  app.dependencies = app.dependencies || [];
  app.dependencies.push({ value: dependency, comment: 'PBXTargetDependency' });

  const embed = put(project, 'PBXCopyFilesBuildPhase', {
    isa: 'PBXCopyFilesBuildPhase', buildActionMask: 2147483647,
    dstPath: q('$(CONTENTS_FOLDER_PATH)/Watch'), dstSubfolderSpec: 16,
    files: [buildFile(product, `${TARGET}.app`, EMBED, { ATTRIBUTES: ['RemoveHeadersOnCopy'] })],
    name: q(EMBED), runOnlyForDeploymentPostprocessing: 0,
  }, EMBED);
  app.buildPhases.push({ value: embed, comment: EMBED });
  orderEmbedPhase(objects, app, embed);
  return project;
}

/** Adds watch Swift files that appeared on disk since the target was made. */
function syncSources(project, watch, watchDir) {
  const objects = project.hash.project.objects;
  const phaseRef = watch.buildPhases.find(p => phaseIsa(objects, p.value) === 'PBXSourcesBuildPhase');
  if (!phaseRef) return;
  const phase = objects.PBXSourcesBuildPhase[phaseRef.value];
  const compiled = new Set(phase.files.map(f => unq(objects.PBXFileReference[objects.PBXBuildFile[f.value].fileRef]?.path)));
  for (const sub of ['App', 'Core']) {
    const group = entries(objects, 'PBXGroup').find(([, g]) => unq(g.path) === sub && unq(g.name || g.path) === sub);
    for (const f of swiftFiles(watchDir, sub)) {
      if (compiled.has(f) || !group) continue;
      const id = put(project, 'PBXFileReference', { isa: 'PBXFileReference', lastKnownFileType: 'sourcecode.swift', path: q(f), sourceTree: '"<group>"' }, f);
      group[1].children.push({ value: id, comment: f });
      const bf = put(project, 'PBXBuildFile', { isa: 'PBXBuildFile', fileRef: id, fileRef_comment: f }, `${f} in Sources`);
      phase.files.push({ value: bf, comment: `${f} in Sources` });
    }
  }
}

/** Problems with a prebuilt project (empty = in step). Used by --check. */
function checkProject(project, watchDir) {
  const objects = project.hash.project.objects;
  const problems = [];
  const [, app] = appTarget(objects) || [];
  if (!app) return ['no iOS app target'];
  const found = findTarget(objects, TARGET);
  if (!found) return [`no ${TARGET} target`];
  const [watchId, watch] = found;
  const appCfg = configsOf(objects, app.buildConfigurationList);
  for (const c of configsOf(objects, watch.buildConfigurationList)) {
    const s = c.buildSettings;
    const a = appCfg.find(x => unq(x.name) === unq(c.name))?.buildSettings || {};
    if (unq(s.PRODUCT_BUNDLE_IDENTIFIER) !== BUNDLE_ID) problems.push(`${unq(c.name)}: bundle id ${s.PRODUCT_BUNDLE_IDENTIFIER}`);
    if (unq(s.SDKROOT) !== 'watchos') problems.push(`${unq(c.name)}: SDKROOT ${s.SDKROOT}`);
    if (unq(s.WATCHOS_DEPLOYMENT_TARGET) !== WATCHOS) problems.push(`${unq(c.name)}: watchOS ${s.WATCHOS_DEPLOYMENT_TARGET}`);
    for (const k of ['MARKETING_VERSION', 'CURRENT_PROJECT_VERSION']) {
      if (!s[k] || unq(s[k]) !== unq(a[k])) problems.push(`${unq(c.name)}: ${k} watch ${s[k]} != app ${a[k]}`);
    }
  }
  const phaseRef = watch.buildPhases.find(p => phaseIsa(objects, p.value) === 'PBXSourcesBuildPhase');
  const compiled = new Set((phaseRef ? objects.PBXSourcesBuildPhase[phaseRef.value].files : [])
    .map(f => unq(objects.PBXFileReference[objects.PBXBuildFile[f.value].fileRef]?.path)));
  for (const sub of ['App', 'Core']) for (const f of swiftFiles(watchDir, sub)) if (!compiled.has(f)) problems.push(`${sub}/${f} not compiled`);
  if (!(app.dependencies || []).some(d => objects.PBXTargetDependency[d.value]?.target === watchId)) problems.push('app does not depend on MatchWatch');
  const phases = app.buildPhases;
  const embedAt = phases.findIndex(p => unq(objects.PBXCopyFilesBuildPhase?.[p.value]?.name) === EMBED);
  if (embedAt < 0) problems.push(`no ${EMBED} phase`);
  else {
    const embed = objects.PBXCopyFilesBuildPhase[phases[embedAt].value];
    if (String(embed.dstSubfolderSpec) !== '16' || unq(embed.dstPath) !== '$(CONTENTS_FOLDER_PATH)/Watch') problems.push(`${EMBED} has the wrong destination`);
    const product = watch.productReference;
    if (!embed.files.some(f => objects.PBXBuildFile[f.value]?.fileRef === product)) problems.push('watch app not embedded');
    const resAt = phases.findIndex(p => phaseIsa(objects, p.value) === 'PBXResourcesBuildPhase');
    if (embedAt !== resAt + 1) problems.push(`${EMBED} is not right after Copy Bundle Resources`);
  }
  return problems;
}

function withWatchApp(config) {
  const { withXcodeProject } = require('@expo/config-plugins');
  return withXcodeProject(config, cfg => {
    const watchDir = path.resolve(cfg.modRequest.projectRoot, '..', 'ios', 'App', 'MatchWatch');
    if (!fs.existsSync(path.join(watchDir, 'App'))) throw new Error(`withWatchApp: watch sources not found at ${watchDir}`);
    const version = cfg.version || '1.0.0';
    const build = (cfg.ios && cfg.ios.buildNumber) || '1';
    addWatchTarget(cfg.modResults, { watchDir, version, build });
    return cfg;
  });
}

module.exports = withWatchApp;
module.exports.addWatchTarget = addWatchTarget;
module.exports.checkProject = checkProject;

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args[0] !== '--check' || !args[1]) {
    console.error('usage: node native/plugins/withWatchApp.js --check <native/ios>');
    process.exit(2);
  }
  const iosDir = path.resolve(args[1]);
  const proj = fs.readdirSync(iosDir).find(f => f.endsWith('.xcodeproj'));
  const xcode = require('xcode');
  const project = xcode.project(path.join(iosDir, proj, 'project.pbxproj')).parseSync();
  const problems = checkProject(project, path.resolve(iosDir, WATCH_REL));
  if (problems.length) {
    console.error(`${proj} is out of step with the watch app:\n  - ${problems.join('\n  - ')}`);
    process.exit(1);
  }
  console.log(`${TARGET} target is in step (embedded, versions equal, every watch Swift file compiled)`);
}
