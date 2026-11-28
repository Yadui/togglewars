#!/usr/bin/env node
// Runs the TypeScript CLI directly via tsx, so there's no build step.
// tsx registers its loader with module.register(), which newer Node versions flag as deprecated. Harmless; keep the output clean.
process.noDeprecation = true;
const { register } = await import('tsx/esm/api');
register();
await import('../src/cli.ts');
