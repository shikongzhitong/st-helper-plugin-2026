import { createRuntime } from './src/runtime.js';

/**
 * SillyTavern UI extension entry.
 * onActivate only performs synchronous setup: settings normalization, listener
 * registration, initial variable defaults, and a synchronous DOM mount.
 */
const runtime = createRuntime();

export function onActivate() {
  runtime.onActivate();
}

export function onDisable() {
  runtime.onDisable();
}
