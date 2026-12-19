import { createRuntime } from '../src/runtime.js';
import { NAMESPACE, STATE_VAR } from '../src/constants.js';

class TinyEmitter {
  constructor() { this.listeners = new Map(); }
  on(name, handler) {
    if (!this.listeners.has(name)) this.listeners.set(name, new Set());
    this.listeners.get(name).add(handler);
  }
  removeListener(name, handler) { this.listeners.get(name)?.delete(handler); }
  emit(name, ...args) { for (const handler of [...(this.listeners.get(name) || [])]) handler(...args); }
  listenerCount(name) { return this.listeners.get(name)?.size || 0; }
}

const results = [];
function check(label, condition, detail = '') {
  results.push({ label, ok: Boolean(condition), detail });
  if (!condition) throw new Error(`${label}${detail ? `: ${detail}` : ''}`);
}
const change = (input, value) => {
  input.value = value;
  input.dispatchEvent(new Event('change', { bubbles: true }));
};

async function main() {
  const emitter = new TinyEmitter();
  const errorLog = [];
  const context = {
    event_types: { APP_READY: 'app_ready', MESSAGE_RECEIVED: 'message_received', CHAT_CHANGED: 'chat_id_changed' },
    eventSource: emitter,
    extensionSettings: {},
    chatMetadata: { variables: { existing: 'preserved' } },
    chat: [],
    saveSettingsDebounced() { this.settingSaves = (this.settingSaves || 0) + 1; },
    saveMetadataDebounced() { this.metadataSaves = (this.metadataSaves || 0) + 1; },
    document,
  };
  const runtime = createRuntime({
    getContext: () => context,
    logger: { warn() {}, error(...args) { errorLog.push(args.join(' ')); } },
  });
  runtime.onActivate();
  emitter.emit('app_ready');
  const panel = document.getElementById('tw-nse-settings');
  check('panel mounted once', Boolean(panel) && document.querySelectorAll('#tw-nse-settings').length === 1);
  check('all 35 numeric inputs rendered', panel.querySelectorAll('[data-field]').length === 35, String(panel.querySelectorAll('[data-field]').length));
  check('all 30 display-name inputs rendered', panel.querySelectorAll('[data-name-field]').length === 30, String(panel.querySelectorAll('[data-name-field]').length));
  check('seed input rendered', Boolean(document.getElementById('tw-nse-seed')));
  check('three listeners registered', emitter.listenerCount('message_received') === 1 && emitter.listenerCount('app_ready') === 1 && emitter.listenerCount('chat_id_changed') === 1);
  check('defaults exist before the first round', context.chatMetadata.variables.p1_state === 1 && Object.hasOwn(context.chatMetadata.variables, STATE_VAR));

  const thresholdInput = document.getElementById('tw-nse-value-thresholdT');
  change(thresholdInput, '0.01');
  check('decimal UI input becomes fixed integer', context.extensionSettings[NAMESPACE].config.values.thresholdT === 1, String(context.extensionSettings[NAMESPACE].config.values.thresholdT));
  check('success status announced', document.querySelector('.tw-nse-status').textContent.includes('下一轮起生效'));

  context.chat.push({ is_user: false, name: '阿青', mes: '[ROUND: 阿青 | 小雪]\n[ACTION: 阿青 | normal]\n[ACTION: 小雪 | strong]', send_date: 'ui-1' });
  emitter.emit('message_received', 0);
  const vars = context.chatMetadata.variables;
  check('settlement writes live macros synchronously', vars.p1_state === 2 && vars.p2_state === 2 && vars.tw_round === 1);
  check('state preview refreshes with active chat', document.querySelector('.tw-nse-preview-meta').textContent.includes('第 1 轮') && document.querySelector('[data-slot="P1"]').textContent.includes('阿青'));
  check('chat text untouched', context.chat[0].mes.startsWith('[ROUND: 阿青') && context.chat.length === 1);

  const stateNameInput = document.getElementById('tw-nse-name-state2');
  change(stateNameInput, '潮起');
  check('rename updates label variables only', vars.p1_state_label === '潮起' && vars.p1_state === 2 && vars.p1_last_output === 2);
  check('rename updates preview', document.querySelector('[data-slot="P1"]').textContent.includes('潮起'));
  check('rename does not mutate defaults', context.extensionSettings[NAMESPACE].config.names.state2 === '潮起');

  const invalidBefore = JSON.stringify(context.extensionSettings[NAMESPACE].config);
  const retentionInput = document.getElementById('tw-nse-value-retentionCap');
  change(retentionInput, '1');
  check('cross-field invalid value is rejected', document.getElementById('tw-nse-value-retentionCap-error').textContent.length > 0);
  check('rejected value does not enter settings', JSON.stringify(context.extensionSettings[NAMESPACE].config) === invalidBefore);

  const reset = document.getElementById('tw-nse-reset');
  reset.click();
  const config = context.extensionSettings[NAMESPACE].config;
  check('reset restores names, numbers, seed', config.names.state2 === '2' && config.values.thresholdT === 600 && config.values.retentionCap === 400 && config.seed === 'tw-nse-2026');
  check('reset updates inputs', thresholdInput.value === '6' && stateNameInput.value === '2');
  check('reset keeps stored chat state and labels refresh', JSON.parse(vars[STATE_VAR]).roster.length === 2 && vars.p1_state_label === '2' && vars.p1_state === 2);
  check('reset status explains preserved state', document.querySelector('.tw-nse-status').textContent.includes('保持不变'));

  const stateBeforeDisable = JSON.stringify(vars);
  runtime.onDisable();
  check('disable removes panel and all listeners', !document.getElementById('tw-nse-settings') && emitter.listenerCount('message_received') === 0 && emitter.listenerCount('app_ready') === 0 && emitter.listenerCount('chat_id_changed') === 0);
  check('disable leaves stored variables intact', JSON.stringify(context.chatMetadata.variables) === stateBeforeDisable);
  check('no runtime errors logged', errorLog.length === 0, errorLog.join(' | '));

  // Leave a fresh panel mounted for the screenshot/visual check.
  runtime.onActivate();
  emitter.emit('app_ready');
  window.__TW_UI_TEST_RESULTS__ = { passed: results.length, failed: 0, results };
  const output = document.getElementById('test-results');
  output.textContent = `PASS ${results.length} / ${results.length}\n` + results.map((entry) => `✓ ${entry.label}${entry.detail ? ` (${entry.detail})` : ''}`).join('\n');
  document.title = `PASS ${results.length}/${results.length} — TW-NSE UI`;
}

main().catch((error) => {
  window.__TW_UI_TEST_RESULTS__ = { passed: results.filter((entry) => entry.ok).length, failed: 1, results, error: String(error?.stack || error) };
  document.getElementById('test-results').textContent = `FAIL\n${error?.stack || error}\n` + results.map((entry) => `${entry.ok ? '✓' : '✗'} ${entry.label}`).join('\n');
  document.title = 'FAIL — TW-NSE UI';
});
