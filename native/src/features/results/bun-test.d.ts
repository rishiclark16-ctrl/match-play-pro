// Minimal types for bun's test runner (native/ has no @types/bun).
declare module 'bun:test' {
  export const describe: (name: string, fn: () => void) => void;
  export const test: (name: string, fn: () => void | Promise<void>) => void;
  export const expect: (v: unknown) => any;
  export const mock: { module: (path: string, factory: () => unknown) => void };
}
