// Metro config: the native app reuses the web app's pure TypeScript (money engine,
// types, transformers) straight from ../src, read-only. `@/…` resolves to ../src,
// except modules listed in SHIMS, which pull in web-only code (Sentry, Capacitor,
// import.meta.env) and get a native stand-in from ./src/shims.
const path = require('path');
// Expo's default config plus Sentry's debug ids, so uploaded source maps match.
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

const root = path.resolve(__dirname, '..');
const config = getSentryExpoConfig(__dirname);

const SHIMS = {
  '@/lib/logger': path.resolve(__dirname, 'src/shims/logger.ts'),
  '@/lib/posthog': path.resolve(__dirname, 'src/shims/posthog.ts'),
  // For @/lib/reviewPrompt (imported for its pure policy).
  '@capacitor-community/in-app-review': path.resolve(__dirname, 'src/shims/in-app-review.ts'),
  // For @/lib/watchBridge (Apple Watch pairing logic): see src/watch/shims.
  '@/integrations/supabase/client': path.resolve(__dirname, 'src/watch/shims/supabase-client.ts'),
  '@capacitor/core': path.resolve(__dirname, 'src/watch/shims/capacitor-core.ts'),
};

config.watchFolders = [path.resolve(root, 'src'), path.resolve(root, 'supabase/functions/_shared')];
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')];
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (SHIMS[moduleName]) return { type: 'sourceFile', filePath: SHIMS[moduleName] };
  if (moduleName.startsWith('@/')) {
    return context.resolveRequest(context, path.resolve(root, 'src', moduleName.slice(2)), platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
