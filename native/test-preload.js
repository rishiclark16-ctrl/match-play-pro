// Shared code in ../src/lib imports zod (and a web-only Capacitor module); resolve
// them as Metro does: zod from native/node_modules, Capacitor from its shim.
const { plugin } = require('bun');
const zod = require('zod');

plugin({
  name: 'native-zod',
  setup(build) {
    build.module('zod', () => ({ exports: { ...zod }, loader: 'object' }));
    build.module('@capacitor/core', () => ({ exports: { ...require('./src/watch/shims/capacitor-core.ts') }, loader: 'object' }));
  },
});
