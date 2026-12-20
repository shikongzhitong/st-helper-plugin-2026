import test from 'node:test';
import assert from 'node:assert/strict';
import { createRuntime } from '../src/runtime.js';
import { ensureNamespace, normalizeConfig, validateSetting } from '../src/config.js';

const directive = (text) => `<正文>剧情</正文><数值指令>${text}</数值指令>`;
function harness() {
  const handlers = {};
  const saved = { meta: 0, settings: 0 };
  const ctx = {
    extensionSettings: {},
    chatMetadata: { variables: {} },
    event_types: { APP_READY: 'ready', MESSAGE_RECEIVED: 'message', CHAT_CHANGED: 'chat' },
    eventSource: {
      on(name, fn) { handlers[name] = fn; },
      removeListener(name, fn) { if (handlers[name] === fn) delete handlers[name]; },
    },
    saveMetadataDebounced() { saved.meta++; },
    saveSettingsDebounced() { saved.settings++; },
    chat: [],
  };
  const runtime = createRuntime({
    getContext: () => ctx,
    logger: { warn() {}, error() { throw new Error('host error'); } },
    mountPanel: () => ({ refresh() {}, destroy() {} }),
  });
  return { ctx, handlers, saved, runtime };
}

test('v1-style lifecycle registers three listeners, seeds variables and cleans up', () => {
  const { ctx, handlers, runtime } = harness();
  runtime.onActivate(); assert.equal(runtime.isActive(), true);
  assert.deepEqual(Object.keys(handlers).sort(), ['chat', 'message', 'ready']);
  assert.equal(ctx.chatMetadata.variables.p1_state, 'calm'); assert.equal(ctx.chatMetadata.variables.tw_round, 0);
  runtime.onDisable(); assert.equal(runtime.isActive(), false); assert.deepEqual(Object.keys(handlers), []);
});

test('synchronous message settlement, duplicate suppression and battle end persistence', () => {
  const { ctx, handlers, saved, runtime } = harness();
  runtime.onActivate();
  ctx.chat.push({ is_user: false, name: '甲', mes: directive('[ROUND:甲]\n[ACTION:甲|normal]'), swipe_id: 0, send_date: 't1' });
  handlers.message(0);
  const before = ctx.chatMetadata.variables.p1_progress;
  assert.equal(ctx.chatMetadata.variables.tw_round, 1); assert.ok(before > 0); assert.ok(saved.meta >= 2);
  handlers.message(0); assert.equal(ctx.chatMetadata.variables.p1_progress, before); assert.equal(ctx.chatMetadata.variables.tw_round, 1);
  ctx.chat.push({ is_user: true, mes: directive('[ROUND:甲]\n[ACTION:甲|strong]') }); handlers.message(1);
  assert.equal(ctx.chatMetadata.variables.tw_round, 1);
  ctx.chat.push({ is_user: false, name: '甲', mes: directive('[BATTLE_END]'), send_date: 'end' });
  handlers.message(ctx.chat.length - 1);
  assert.equal(ctx.extensionSettings['tw-desire-state-engine'].battle_count, 1);
  assert.equal(ctx.chatMetadata.variables.battle_count, 1);
  assert.equal(ctx.chatMetadata.variables.p1_state, 'calm');
  runtime.onDisable();
});

test('corrupt state recovers with a warning; config is normalized and validated', () => {
  const { ctx, runtime } = harness();
  ctx.chatMetadata.variables.tw_dse_state_v1 = '{bad';
  runtime.onActivate();
  assert.equal(ctx.chatMetadata.variables.p1_state, 'calm');
  assert.ok(ctx.chatMetadata.variables.tw_warnings.includes('STATE_RECOVERED'));
  runtime.onDisable();
  const ns = ensureNamespace({ extensionSettings: { 'tw-desire-state-engine': { config: { threshold: 777 }, battle_count: 2, custom: 'keep' } } }).namespace;
  assert.equal(ns.config.threshold, 777); assert.equal(ns.custom, 'keep');
  assert.equal(normalizeConfig({ threshold: -1 }).threshold, 600);
  assert.equal(validateSetting('threshold', '600').ok, true); assert.equal(validateSetting('threshold', '1.5').ok, false);
});
