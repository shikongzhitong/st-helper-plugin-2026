import { createRuntime } from './src/runtime.js';
const runtime = createRuntime();
export function onActivate() { runtime.onActivate(); }
export function onDisable() { runtime.onDisable(); }
