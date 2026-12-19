import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { NAMESPACE, STATE_VAR } from '../src/constants.js';
import { cloneJson } from '../src/config.js';
import { createRuntime } from '../src/runtime.js';

function createHost() {
  const emitter = new EventEmitter();
  const logs = { warn: [], error: [] };
  const context = {
    event_types: {
      APP_READY: 'app_ready',
      MESSAGE_RECEIVED: 'message_received',
      CHAT_CHANGED: 'chat_id_changed',
    },
    eventSource: emitter,
    extensionSettings: {},
    chatMetadata: { variables: { user_owned: 'keep-me' } },
    chat: [],
    saves: 0,
    metadataSaves: 0,
    saveSettingsDebounced() { this.saves += 1; },
    saveMetadataDebounced() { this.metadataSaves += 1; },
  };
  let panel = null;
  const mountCalls = [];
  const runtime = createRuntime({
    getContext: () => context,
    logger: { warn: (...args) => logs.warn.push(args.join(' ')), error: (...args) => logs.error.push(args.join(' ')) },
    mountPanel: (options) => {
      mountCalls.push(options);
      panel = { options, refreshed: [], destroyed: false, refresh(snapshot) { this.refreshed.push(cloneJson(snapshot)); }, destroy() { this.destroyed = true; } };
      return panel;
    },
  });
  return { emitter, logs, context, runtime, mountCalls, getPanel: () => panel };
}

function addAssistant(context, text, name = '阿青', extra = {}) {
  const index = context.chat.length;
  context.chat.push({ is_user: false, name, mes: text, send_date: `d${index}`, ...extra });
  return index;
}

function expandNativeVariables(template, variables) {
  return template
    .replace(/\{\{hasvar::([^}]+)\}\}/g, (_, name) => (Object.hasOwn(variables, name.trim()) ? 'true' : 'false'))
    .replace(/\{\{getvar::([^}]+)\}\}/g, (_, name) => String(variables[name.trim()]));
}

test('activate registers all listeners, synchronously seeds defaults and battle_count, and APP_READY refreshes the panel', () => {
  const host = createHost();
  host.runtime.onActivate();
  assert.equal(host.runtime.isActive(), true);
  assert.equal(host.emitter.listenerCount('message_received'), 1);
  assert.equal(host.emitter.listenerCount('app_ready'), 1);
  assert.equal(host.emitter.listenerCount('chat_id_changed'), 1);
  assert.equal(host.emitter.eventNames().length, 3);

  const vars = host.context.chatMetadata.variables;
  assert.equal(vars.user_owned, 'keep-me', 'unrelated local variables are preserved');
  assert.equal(vars.tw_schema, 1);
  assert.equal(vars.tw_round, 0);
  assert.equal(vars.battle_count, 0);
  assert.equal(vars.tw_last_event, 'init');
  assert.equal(vars.tw_skill_label, '技能');
  assert.equal(vars.tw_artifact_label, '神器');
  for (const prefix of ['p1', 'p2']) {
    for (const suffix of ['present', 'name', 'frozen', 's', 'k', 'value', 'area', 'area_label', 'state', 'state_label', 'phase', 'retention', 'mark1', 'mark2', 'mark3', 'consecutive3', 'egg_pending', 'trigger2', 'trigger3', 'trigger4', 'buff_count', 'buffs', 'buff_tiers', 'buffs_label', 'buff5_mode', 'intensity', 'intensity_label', 'skill_active', 'skill_stored', 'skill_streak3', 'artifact_active', 'last_event', 'last_action', 'last_action_label', 'last_gain', 'last_sequence', 'last_buff_terms', 'last_output']) {
      const key = `${prefix}_${suffix}`;
      assert.equal(Object.hasOwn(vars, key), true, `${key} must exist before the first round`);
      assert.notEqual(vars[key], undefined);
      assert.notEqual(vars[key], '');
      assert.notEqual(vars[key], null);
    }
  }
  assert.equal(typeof vars[STATE_VAR], 'string');
  assert.equal(JSON.parse(vars[STATE_VAR]).roster.length, 0);
  assert.equal(host.context.extensionSettings[NAMESPACE].battle_count, 0);
  assert.equal(host.context.extensionSettings[NAMESPACE].config.values.thresholdT, 600);

  const before = host.context.metadataSaves;
  host.emitter.emit('app_ready');
  assert.equal(host.mountCalls.length, 1);
  assert.ok(host.getPanel().refreshed.length >= 1);
  assert.equal(host.getPanel().refreshed.at(-1).config.values.thresholdT, 600);
  assert.ok(host.context.metadataSaves >= before);
  assert.equal(host.logs.error.length, 0);
});

test('MESSAGE_RECEIVED writes variables in the same synchronous dispatch, before rendering would expand macros', () => {
  const host = createHost();
  host.runtime.onActivate();
  host.context.extensionSettings[NAMESPACE].config.values.thresholdT = 1;
  const text = '[ROUND: 阿青]\n[ACTION: 阿青 | normal]';
  const index = addAssistant(host.context, text);
  const chatLength = host.context.chat.length;
  const returned = host.emitter.emit('message_received', index);
  assert.equal(returned, true);

  const vars = host.context.chatMetadata.variables;
  assert.equal(vars.tw_round, 1);
  assert.equal(vars.p1_name, '阿青');
  assert.equal(vars.p1_state, 2);
  assert.equal(vars.p1_last_output, 2);
  assert.equal(vars.p1_last_action, 'normal');
  assert.equal(vars.p1_phase, 2);
  assert.equal(vars.tw_last_event, 'round');
  assert.ok(vars.p1_value > 0);
  assert.ok(vars.p1_last_gain > 0);
  const macroPreview = expandNativeVariables('{{hasvar::p1_state}}|{{getvar::p1_state}}|{{getvar::p1_last_gain}}|{{getvar::battle_count}}', vars);
  assert.equal(macroPreview, `true|2|${vars.p1_last_gain}|0`);

  assert.equal(host.context.chat.length, chatLength, 'settlement never appends a chat message');
  assert.equal(host.context.chat[index].mes, text, 'settlement never writes state or hidden markers into message text');
  assert.equal(JSON.stringify(host.context.chat).includes('tw_nse_state_v1'), false);
  assert.equal(host.context.chatMetadata.variables.user_owned, 'keep-me');
  assert.ok(host.context.metadataSaves >= 1);
});

test('an identical repeated message event is deduplicated; a new message settles as the next round', () => {
  const host = createHost();
  host.runtime.onActivate();
  host.context.extensionSettings[NAMESPACE].config.values.thresholdT = 1;
  const firstIndex = addAssistant(host.context, '[ROUND: 阿青]\n[ACTION: 阿青 | normal]');
  host.emitter.emit('message_received', firstIndex);
  const first = cloneJson(host.context.chatMetadata.variables);
  host.emitter.emit('message_received', firstIndex);
  const afterDuplicate = host.context.chatMetadata.variables;
  assert.equal(afterDuplicate.tw_round, first.tw_round);
  assert.equal(afterDuplicate.p1_value, first.p1_value);
  assert.equal(afterDuplicate.p1_last_gain, first.p1_last_gain);
  assert.deepEqual(JSON.parse(afterDuplicate[STATE_VAR]), JSON.parse(first[STATE_VAR]));

  const secondIndex = addAssistant(host.context, '[ROUND: 阿青]\n[ACTION: 阿青 | strong]');
  host.emitter.emit('message_received', secondIndex);
  assert.equal(host.context.chatMetadata.variables.tw_round, 2);
  assert.notEqual(host.context.chatMetadata.variables.p1_value, first.p1_value);
  assert.equal(host.context.chatMetadata.variables.p1_last_action, 'strong');
});

test('user message events are ignored and handler failures never escape into the host', () => {
  const host = createHost();
  host.runtime.onActivate();
  host.context.chat.push({ is_user: true, name: '玩家', mes: '[ROUND: 阿青]\n[ACTION: 阿青 | strong]' });
  host.emitter.emit('message_received', 0);
  assert.equal(host.context.chatMetadata.variables.tw_round, 0);

  host.context.chat = new Proxy([], { get() { throw new Error('boom'); } });
  assert.doesNotThrow(() => host.emitter.emit('message_received', 0));
  assert.ok(host.logs.error.length >= 1);
});

test('disable removes every listener, destroys the panel once, and stops all settlement effects; activate restores it', () => {
  const host = createHost();
  host.runtime.onActivate();
  host.emitter.emit('app_ready');
  host.context.extensionSettings[NAMESPACE].config.values.thresholdT = 1;
  const first = addAssistant(host.context, '[ROUND: 阿青]\n[ACTION: 阿青 | normal]');
  host.emitter.emit('message_received', first);
  const preserved = cloneJson(host.context.chatMetadata.variables);
  const panel = host.getPanel();

  host.runtime.onDisable();
  assert.equal(host.runtime.isActive(), false);
  assert.equal(host.emitter.eventNames().length, 0);
  assert.equal(host.emitter.listenerCount('message_received'), 0);
  assert.equal(host.emitter.listenerCount('app_ready'), 0);
  assert.equal(host.emitter.listenerCount('chat_id_changed'), 0);
  assert.equal(panel.destroyed, true);

  const second = addAssistant(host.context, '[ROUND: 阿青]\n[ACTION: 阿青 | strong]');
  host.emitter.emit('message_received', second);
  host.emitter.emit('chat_id_changed');
  host.emitter.emit('app_ready');
  assert.deepEqual(host.context.chatMetadata.variables, preserved, 'disabled extension performs no work');
  assert.equal(host.mountCalls.length, 1);

  host.runtime.onDisable();
  assert.equal(panel.destroyed, true);
  host.runtime.onActivate();
  assert.equal(host.emitter.listenerCount('message_received'), 1);
  assert.equal(host.emitter.listenerCount('app_ready'), 1);
  assert.equal(host.emitter.listenerCount('chat_id_changed'), 1);
  assert.equal(host.mountCalls.length, 2, 'fresh panel after re-activation');
  assert.equal(host.context.chatMetadata.variables.tw_round, 1, 'round state survives a disable/enable cycle in memory');
  host.runtime.onDisable();
  assert.equal(host.emitter.eventNames().length, 0);
});

test('local chat variables stay isolated per chatMetadata while battle_count is global and mirrored', () => {
  const host = createHost();
  host.runtime.onActivate();
  host.context.extensionSettings[NAMESPACE].config.values.thresholdT = 1;
  host.context.chatMetadata.variables.chat_only = 'A';
  const first = addAssistant(host.context, '[ROUND: 阿青]\n[ACTION: 阿青 | normal]');
  host.emitter.emit('message_received', first);
  const second = addAssistant(host.context, '[BATTLE_END]');
  host.emitter.emit('message_received', second);
  const chatAVars = host.context.chatMetadata.variables;
  const oldA = cloneJson(chatAVars);
  assert.equal(chatAVars.battle_count, 1);
  assert.equal(host.context.extensionSettings[NAMESPACE].battle_count, 1);
  assert.equal(chatAVars.p1_s, 100);
  assert.equal(chatAVars.p1_k, 100);
  assert.equal(chatAVars.tw_last_event, 'battle_end');
  assert.equal(oldA.p1_trigger2, 0);

  const metadataA = host.context.chatMetadata;
  const metadataB = { variables: { chat_only: 'B' } };
  host.context.chatMetadata = metadataB;
  host.context.chat = [];
  host.emitter.emit('chat_id_changed');
  const chatBVars = metadataB.variables;
  assert.equal(chatBVars.chat_only, 'B');
  assert.equal(chatBVars.tw_round, 0);
  assert.equal(chatBVars.p1_present, 0);
  assert.equal(chatBVars.p1_name, '未占用');
  assert.equal(chatBVars.p1_state, 1);
  assert.equal(chatBVars.battle_count, 1, 'new chat mirrors the shared global battle_count');
  assert.deepEqual(metadataA.variables, oldA, 'switching chats never mutates the previous chat state object');

  const bIndex = addAssistant(host.context, '[ROUND: 阿青]\n[ACTION: 阿青 | weak]');
  host.emitter.emit('message_received', bIndex);
  assert.equal(chatBVars.p1_k, 100, 'new character joins at the current global battle level');
  assert.equal(chatBVars.p1_s, 0);
  assert.equal(chatBVars.tw_round, 1);
  assert.equal(metadataA.variables.tw_round, 2);
  assert.equal(metadataA.variables.p1_s, 100);
});

test('corrupt stored state recovers to defaults with a persisted warning and never crashes the callback', () => {
  const host = createHost();
  host.runtime.onActivate();
  host.context.chatMetadata.variables[STATE_VAR] = '{not valid json';
  assert.doesNotThrow(() => host.emitter.emit('chat_id_changed'));
  const vars = host.context.chatMetadata.variables;
  assert.equal(vars.tw_round, 0);
  assert.equal(vars.p1_state, 1);
  assert.equal(vars.p2_present, 0);
  assert.equal(vars.tw_warning_count, 1);
  assert.match(vars.tw_warnings, /STATE_RECOVERED/);
  assert.equal(JSON.parse(vars[STATE_VAR]).roster.length, 0);
  assert.ok(host.logs.warn.some((line) => line.includes('STATE_RECOVERED')));
  assert.equal(host.logs.error.length, 0);

  host.context.extensionSettings[NAMESPACE].config.values.thresholdT = 1;
  const index = addAssistant(host.context, '[ROUND: 阿青]\n[ACTION: 阿青 | normal]');
  assert.doesNotThrow(() => host.emitter.emit('message_received', index));
  assert.equal(vars.tw_round, 1);
  assert.equal(vars.p1_state, 2);
  assert.equal(host.logs.error.length, 0);
});

test('settings callback updates labels and seed without rewriting logical state; unknown settings survive save', () => {
  const host = createHost();
  host.runtime.onActivate();
  host.emitter.emit('app_ready');
  host.context.extensionSettings[NAMESPACE].config.values.thresholdT = 1;
  const index = addAssistant(host.context, '[ROUND: 阿青]\n[ACTION: 阿青 | normal]');
  host.emitter.emit('message_received', index);
  const beforeState = host.context.chatMetadata.variables[STATE_VAR];
  assert.equal(host.context.chatMetadata.variables.p1_state_label, '2');
  const panelOptions = host.getPanel().options;
  const candidate = cloneJson(panelOptions.namespace.config);
  candidate.names.state2 = '潮起';
  candidate.seed = 'a-new-seed';
  candidate.futureFlag = 'keep';
  const saved = panelOptions.onChange(candidate);
  assert.equal(saved.names.state2, '潮起');
  assert.equal(saved.seed, 'a-new-seed');
  assert.equal(host.context.extensionSettings[NAMESPACE].config.futureFlag, 'keep');
  assert.equal(host.context.chatMetadata.variables.p1_state_label, '潮起');
  assert.equal(host.context.chatMetadata.variables.p1_state, 2);
  assert.equal(host.context.chatMetadata.variables.p1_last_gain, JSON.parse(beforeState).roster[0].lastResult.gain);
  assert.deepEqual(JSON.parse(host.context.chatMetadata.variables[STATE_VAR]), JSON.parse(beforeState));
  assert.equal(host.getPanel().refreshed.at(-1).config.names.state2, '潮起');
});

test('activation is fail-safe when getContext or eventSource is unavailable, with no leaked partial listeners', () => {
  const host = createHost();
  host.context.eventSource = { on() { throw new Error('no emitter'); } };
  assert.doesNotThrow(() => host.runtime.onActivate());
  assert.equal(host.runtime.isActive(), false);
  assert.ok(host.logs.error.length >= 1);

  const broken = createRuntime({
    getContext: () => { throw new Error('SillyTavern unavailable'); },
    mountPanel: () => null,
    logger: { warn() {}, error() {} },
  });
  assert.doesNotThrow(() => broken.onActivate());
  assert.equal(broken.isActive(), false);
  assert.doesNotThrow(() => broken.onDisable());
});
