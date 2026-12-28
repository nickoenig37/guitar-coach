// Lets Node run the app's TypeScript directly (its imports leave off ".ts"). Use: node --import ./bench/hooks.mjs file.ts
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, next) { try { return next(s, c); } catch (e) { if (s.startsWith('.') && !/\.[a-z]+$/.test(s)) return next(s + '.ts', c); throw e; } } });
