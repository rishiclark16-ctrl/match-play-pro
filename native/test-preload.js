// Shared code in ../src/lib imports zod; resolve it from native/node_modules, as Metro does.
const { plugin } = require('bun');
const zod = require('zod');

plugin({
  name: 'native-zod',
  setup(build) {
    build.module('zod', () => ({ exports: { ...zod }, loader: 'object' }));
  },
});
