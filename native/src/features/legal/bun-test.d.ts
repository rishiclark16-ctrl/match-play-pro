// Minimal types for the drift test (native/ has no @types/node).
declare module 'node:fs' { export const readFileSync: (path: string, encoding: 'utf8') => string; }
declare module 'node:path' { export const join: (...parts: string[]) => string; }
interface ImportMeta { dir: string }
