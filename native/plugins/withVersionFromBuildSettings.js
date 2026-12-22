/**
 * Expo writes app.json `version` and `ios.buildNumber` (default "1") into Info.plist as
 * literals. fastlane `native_beta` sets the build number on the targets'
 * MARKETING_VERSION / CURRENT_PROJECT_VERSION build settings, so a literal "1" would
 * ship every build as (1) and fail `watch_ipa_check` (the watch reads the build setting).
 * The Capacitor app hit the same bug (CLAUDE.md P3.4). Point Info.plist at the settings.
 */
const { withInfoPlist } = require('expo/config-plugins');

const VERSION_KEYS = {
  CFBundleShortVersionString: '$(MARKETING_VERSION)',
  CFBundleVersion: '$(CURRENT_PROJECT_VERSION)',
};

module.exports = function withVersionFromBuildSettings(config) {
  return withInfoPlist(config, cfg => {
    Object.assign(cfg.modResults, VERSION_KEYS);
    return cfg;
  });
};
module.exports.VERSION_KEYS = VERSION_KEYS;
