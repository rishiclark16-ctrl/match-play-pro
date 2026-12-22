/**
 * @sentry/react-native's config plugin, with source-map and dSYM upload only when
 * SENTRY_AUTH_TOKEN, SENTRY_ORG and SENTRY_PROJECT are all set. Without them a
 * release build would otherwise fail at the upload step.
 */
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');
const { withSentry } = require('@sentry/react-native/expo');

const MARK = '# match-sentry-upload-guard';
// Checked at build time too, in case the variables differ from prebuild time.
const GUARD = `${MARK}
if [ -z "$SENTRY_AUTH_TOKEN" ] || [ -z "$SENTRY_ORG" ] || [ -z "$SENTRY_PROJECT" ]; then
  export SENTRY_DISABLE_AUTO_UPLOAD=true
fi
`;

module.exports = function withMatchSentry(config) {
  const { SENTRY_AUTH_TOKEN, SENTRY_ORG, SENTRY_PROJECT } = process.env;
  const upload = Boolean(SENTRY_AUTH_TOKEN && SENTRY_ORG && SENTRY_PROJECT);
  const next = withSentry(config, {
    ...(SENTRY_ORG && { organization: SENTRY_ORG }),
    ...(SENTRY_PROJECT && { project: SENTRY_PROJECT }),
    disableAutoUpload: !upload,
  });
  return withDangerousMod(next, [
    'ios',
    cfg => {
      const file = path.join(cfg.modRequest.platformProjectRoot, '.xcode.env');
      const now = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
      if (!now.includes(MARK)) fs.writeFileSync(file, `${now}\n${GUARD}`);
      return cfg;
    },
  ]);
};
