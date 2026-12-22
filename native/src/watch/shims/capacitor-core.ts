/**
 * Stand-in for `@capacitor/core` when the native app imports the web app's pure
 * pairing logic (`@/lib/watchBridge`). That module registers a Capacitor plugin at load
 * time; here there is no Capacitor, so the plugin is inert and `watchBridgeAvailable()`
 * from it is always false. The React Native app uses ./watchBridge.ts instead, which
 * drives the Expo module. Map it in metro.config.js SHIMS and tsconfig paths.
 */
export interface PluginListenerHandle {
  remove: () => Promise<void>;
}

export const Capacitor = {
  isNativePlatform: () => false,
  getPlatform: () => 'web',
  isPluginAvailable: (_name: string) => false,
};

export function registerPlugin<T>(_name: string): T {
  return new Proxy({}, {
    get: () => () => Promise.reject(new Error('Capacitor is not available in the React Native app')),
  }) as T;
}
