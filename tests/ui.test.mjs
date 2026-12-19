import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeDocument, changeInput } from './fake-dom.mjs';
import { makeDefaultConfig, makeConfig, normalizeConfig, cloneJson } from '../src/config.js';
import { NAMESPACE, NAME_FIELDS, VALUE_FIELDS } from '../src/constants.js';
import { createSettingsPanel } from '../src/ui.js';
import { runRounds } from './helpers.mjs';
import { buildVariables } from '../src/variables.js';

function setup() {
  const doc = new FakeDocument();
  const host = doc.createElement('div');
  host.setAttribute('id', 'extensions_settings2');
  doc.append(host);
  const context = { document: doc };
  const namespace = { battle_count: 0, config: makeDefaultConfig() };
  let changes = 0;
  const panel = createSettingsPanel({
    context,
    namespace,
    onChange(candidate) {
      changes += 1;
      namespace.config = normalizeConfig(candidate);
      return namespace.config;
    },
  });
  return { doc, host, context, namespace, panel, getChanges: () => changes };
}

test('panel builds all value/name/seed controls natively and mounts once inside the extension settings host', () => {
  const { doc, host, panel } = setup();
  assert.equal(doc.querySelectorAll('#tw-nse-settings').length, 1);
  assert.equal(panel.element.parentElement, host);
  assert.equal(doc.querySelectorAll('[data-field]').length, VALUE_FIELDS.length);
  assert.equal(VALUE_FIELDS.length, 35);
  assert.equal(doc.querySelectorAll('[data-name-field]').length, NAME_FIELDS.length);
  assert.equal(NAME_FIELDS.length, 30);
  assert.equal(doc.getElementById('tw-nse-seed').value, 'tw-nse-2026');
  assert.equal(doc.getElementById('tw-nse-value-thresholdT').value, '6');
  assert.equal(doc.getElementById('tw-nse-value-weakRateSmall').value, '1.5');
  assert.equal(doc.getElementById('tw-nse-value-consecutive3N').value, '2');
  assert.equal(doc.getElementById('tw-nse-value-artifactMultiplier').value, '2');
  assert.equal(doc.getElementById('tw-nse-reset').getAttribute('type'), 'button');
  assert.match(panel.element.textContent, /恢复默认/);
  assert.match(panel.element.textContent, /区间 A/);
  assert.match(panel.element.textContent, /神器/);
});

test('decimal edits save fixed integers, refresh the preview labels, and invalid/cross-invalid edits never save', () => {
  const { doc, namespace, panel, getChanges } = setup();
  const threshold = doc.getElementById('tw-nse-value-thresholdT');
  changeInput(threshold, '0.01');
  assert.equal(namespace.config.values.thresholdT, 1);
  assert.equal(threshold.value, '0.01');
  assert.match(doc.querySelector('.tw-nse-status').textContent, /下一轮起生效/);

  const beforeInvalid = getChanges();
  const snapshotConfig = JSON.stringify(namespace.config);
  const cap = doc.getElementById('tw-nse-value-retentionCap');
  changeInput(cap, '1');
  assert.equal(getChanges(), beforeInvalid, 'invalid candidate must not reach onChange');
  assert.equal(JSON.stringify(namespace.config), snapshotConfig);
  assert.equal(cap.getAttribute('aria-invalid'), 'true');
  assert.match(doc.getElementById('tw-nse-value-retentionCap-error').textContent, /封顶不能小于起点/);

  const badNumber = doc.getElementById('tw-nse-value-weakRateSmall');
  changeInput(badNumber, '1.234');
  assert.equal(getChanges(), beforeInvalid);
  assert.match(doc.getElementById('tw-nse-value-weakRateSmall-error').textContent, /最多 2 位小数/);

  const nameInput = doc.getElementById('tw-nse-name-state2');
  changeInput(nameInput, '  潮起  ');
  assert.equal(namespace.config.names.state2, '潮起');
  assert.equal(nameInput.value, '潮起');
  assert.ok(getChanges() > beforeInvalid);
  const engine = runRounds(['[ROUND: 阿青]\n[ACTION: 阿青 | normal]'], makeConfig({ values: { thresholdT: 1 } }), { speakerName: '阿青' });
  const vars = buildVariables(engine.state, namespace.config, 0);
  panel.refresh({ state: engine.state, config: namespace.config, battleCount: 0 });
  assert.match(doc.querySelector('.tw-nse-preview-meta').textContent, /第 1 轮/);
  assert.equal(doc.querySelector('[data-slot="P1"]').textContent.includes('潮起'), true);
  assert.equal(doc.querySelector('[data-slot="P2"]').textContent.includes('未占用'), true);
  assert.equal(vars.p1_state_label, '潮起');
  assert.equal(vars.p1_state, 2);

  const beforeBadName = getChanges();
  changeInput(nameInput, '   ');
  assert.equal(getChanges(), beforeBadName);
  assert.match(doc.getElementById('tw-nse-name-state2-error').textContent, /不能为空/);
  assert.equal(namespace.config.names.state2, '潮起', 'blank name never overwrites the saved value');
  changeInput(nameInput, '潮起');
  assert.equal(nameInput.getAttribute('aria-invalid'), null, 'correcting the value clears the invalid marker');
});

test('seed edits trim whitespace and reset restores only configuration, not chat state or battle_count', () => {
  const { doc, namespace, panel, getChanges } = setup();
  namespace.battle_count = 7;
  const seed = doc.getElementById('tw-nse-seed');
  changeInput(seed, '  seed-A  ');
  assert.equal(namespace.config.seed, 'seed-A');
  assert.equal(seed.value, 'seed-A');
  assert.match(doc.querySelector('.tw-nse-status').textContent, /随机种子已保存/);

  changeInput(doc.getElementById('tw-nse-name-areaA'), '浅水区');
  changeInput(doc.getElementById('tw-nse-value-actionNormal'), '3.5');
  const before = getChanges();
  doc.getElementById('tw-nse-reset').click();
  assert.equal(getChanges(), before + 1);
  assert.equal(namespace.config.seed, 'tw-nse-2026');
  assert.equal(namespace.config.names.areaA, 'A');
  assert.equal(namespace.config.values.actionNormal, 200);
  assert.equal(namespace.battle_count, 7, 'reset never touches global battle_count');
  assert.equal(doc.getElementById('tw-nse-value-actionNormal').value, '2');
  assert.equal(doc.getElementById('tw-nse-name-areaA').value, 'A');
  assert.equal(seed.value, 'tw-nse-2026');
  assert.match(doc.querySelector('.tw-nse-status').textContent, /战斗计数与当前聊天状态保持不变/);
  for (const error of doc.querySelectorAll('.tw-nse-error')) assert.equal(error.textContent, '');
});

test('empty and frozen state previews are readable, and destroy removes only this panel', () => {
  const { doc, host, namespace, panel } = setup();
  panel.refresh(null);
  assert.equal(doc.querySelector('.tw-nse-preview-meta').textContent, '等待初始化');
  assert.match(doc.querySelector('[data-slot="P1"]').textContent, /等待插件初始化/);
  const state = {
    round: 3,
    lastWarnings: [],
    roster: [{
      name: '阿青', area: 'B', state: 3, value: 540, d: 300, s: 100, k: 100, frozen: true,
      buffs: [{ id: 'buff6', tier: 3 }], skill: { active: false, storedN: 0 }, artifactActive: false,
      lastResult: { gain: 0, output: 3 },
    }],
  };
  panel.refresh({ state, config: namespace.config, battleCount: 2 });
  assert.match(doc.querySelector('.tw-nse-preview-meta').textContent, /第 3 轮 · 战斗计数 2/);
  const card = doc.querySelector('[data-slot="P1"]');
  assert.match(card.textContent, /阿青/);
  assert.match(card.textContent, /冻结/);
  assert.match(card.textContent, /buff6·三档/);
  panel.destroy();
  assert.equal(doc.getElementById('tw-nse-settings'), null);
  assert.equal(host.children.length, 0);
  assert.equal(doc.querySelectorAll('.tw-nse-error').length, 0);
});
