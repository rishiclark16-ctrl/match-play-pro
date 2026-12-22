/**
 * Adds the Firebase client file to the Android build only when it exists, so prebuild
 * and CI work without it (Android push then registers no token). The owner downloads
 * google-services.json from the Firebase project into native/ (see docs/native-migration.md).
 * Everything else stays in app.json.
 */
const fs = require('fs');
const path = require('path');

module.exports = ({ config }) => {
  if (!fs.existsSync(path.join(__dirname, 'google-services.json'))) return config;
  return { ...config, android: { ...config.android, googleServicesFile: './google-services.json' } };
};
