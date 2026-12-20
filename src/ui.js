import { STATE_NAME_FIELDS } from './constants.js';
import { VALUE_FIELDS, defaultConfig, normalizeConfig, validateLabel, validateSeed, validateSetting } from './config.js';

const PANEL_ID = 'tw-desire-state-engine-settings';

function element(doc, tag, attributes = {}, children = []) {
  const node = doc.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (value === null || value === undefined) continue;
    if (key === 'text') node.textContent = String(value);
    else if (key === 'className') node.className = String(value);
    else if (key.startsWith('on') && typeof value === 'function') node[key] = value;
    else node.setAttribute(key, String(value));
  }
  for (const child of Array.isArray(children) ? children : [children]) {
    if (child === null || child === undefined) continue;
    node.append(typeof child === 'string' ? doc.createTextNode(child) : child);
  }
  return node;
}

/**
 * Native-DOM settings panel in the same shape as v1. It mounts synchronously
 * inside SillyTavern's extension settings container, with a body fallback for
 * mobile webviews. Inputs use change events; all user text is assigned via
 * textContent/value, never interpolated into HTML.
 */
export function createSettingsPanel({ context, namespace, onChange }) {
  const doc = context.document || globalThis.document;
  if (!doc || typeof doc.createElement !== 'function' || !doc.body) return null;
  const host = doc.getElementById('extensions_settings2') || doc.getElementById('extensions_settings') || doc.body;
  const previous = doc.getElementById(PANEL_ID);
  if (previous) previous.remove();
  let currentConfig = namespace.config;
  let currentSnapshot = null;
  const inputs = new Map();
  const labels = new Map();
  const previewSlots = [];
  const setStatus = (node, text, kind = 'info') => { node.textContent = text; node.dataset.kind = kind; };

  const root = element(doc, 'details', { id: PANEL_ID, className: 'tw-nse-panel', open: 'open' });
  const summary = element(doc, 'summary', { className: 'tw-nse-summary' }, [
    element(doc, 'span', { className: 'tw-nse-mark', text: '递进' }),
    element(doc, 'span', { className: 'tw-nse-summary-copy' }, [
      element(doc, 'strong', { text: '情欲递进数值引擎' }),
      element(doc, 'small', { text: 'SillyTavern 1.18.0 · 四态递进 · 聊天本地变量 + 全局战斗计数' }),
    ]),
  ]);
  const body = element(doc, 'div', { className: 'tw-nse-body' });
  root.append(summary, body);
  body.append(element(doc, 'p', { className: 'tw-nse-intro', text: '插件只读取每条助手消息末尾的 <数值指令> 并机械结算；不联网、不改写聊天正文。没有数值指令时不自动累加。' }));

  // Read-only chat preview, using the v1 card classes so style.css applies.
  const preview = element(doc, 'div', { className: 'tw-nse-preview', 'aria-label': '当前聊天状态预览' });
  const meta = element(doc, 'span', { className: 'tw-nse-preview-meta', text: '等待初始化' });
  preview.append(element(doc, 'div', { className: 'tw-nse-preview-head' }, [element(doc, 'strong', { text: '当前聊天' }), meta]));
  for (const slot of ['P1', 'P2']) {
    const heading = element(doc, 'div', { className: 'tw-nse-slot-head' });
    const details = element(doc, 'div', { className: 'tw-nse-slot-details' });
    const card = element(doc, 'div', { className: 'tw-nse-slot-card' }, [heading, details]);
    preview.append(card);
    previewSlots.push({ heading, details });
  }
  body.append(preview);

  const valuesSection = element(doc, 'section', { className: 'tw-nse-section' }, [element(doc, 'h3', { text: '数值配置' })]);
  valuesSection.append(element(doc, 'p', { className: 'tw-nse-hint', text: '所有数值均为整数；概率与加成使用万分比，倍率100代表1倍。修改在失焦或确认时保存，并从下一轮结算起生效。' }));
  for (const field of VALUE_FIELDS) {
    const id = `tw-dse-value-${field.key}`;
    const input = element(doc, 'input', { id, className: 'tw-nse-input', type: 'number', inputmode: 'numeric', step: '1', value: currentConfig[field.key], 'data-field': field.key });
    const error = element(doc, 'span', { className: 'tw-nse-error', 'aria-live': 'polite' });
    input.addEventListener('change', () => {
      const checked = validateSetting(field.key, input.value);
      if (!checked.ok) { input.setAttribute('aria-invalid', 'true'); input.classList.add('tw-nse-invalid'); error.textContent = checked.error; return; }
      input.removeAttribute('aria-invalid'); input.classList.remove('tw-nse-invalid'); error.textContent = '';
      currentConfig = onChange({ ...currentConfig, [field.key]: checked.value });
      input.value = currentConfig[field.key];
      setStatus(status, `已保存“${field.label}”，下一轮起生效。`, 'success');
    });
    inputs.set(field.key, input);
    valuesSection.append(element(doc, 'label', { className: 'tw-nse-field', for: id }, [element(doc, 'span', { className: 'tw-nse-label', text: field.label }), input, error]));
  }
  body.append(valuesSection);

  const labelsSection = element(doc, 'section', { className: 'tw-nse-section' }, [element(doc, 'h3', { text: '状态显示名' })]);
  labelsSection.append(element(doc, 'p', { className: 'tw-nse-hint', text: '这里只改显示名，内部状态ID和判定规则不变。' }));
  for (const [id, label] of STATE_NAME_FIELDS) {
    const domId = `tw-dse-label-${id}`;
    const input = element(doc, 'input', { id: domId, className: 'tw-nse-input', type: 'text', maxlength: '40', autocomplete: 'off', value: currentConfig.labels[id] });
    const error = element(doc, 'span', { className: 'tw-nse-error', 'aria-live': 'polite' });
    input.addEventListener('change', () => {
      const checked = validateLabel(input.value);
      if (!checked.ok) { input.setAttribute('aria-invalid', 'true'); input.classList.add('tw-nse-invalid'); error.textContent = checked.error; return; }
      input.removeAttribute('aria-invalid'); input.classList.remove('tw-nse-invalid'); error.textContent = '';
      currentConfig = onChange({ ...currentConfig, labels: { ...currentConfig.labels, [id]: checked.value } });
      input.value = currentConfig.labels[id];
      setStatus(status, `显示名“${label}”已更新；内部ID未变。`, 'success');
    });
    labels.set(id, input);
    labelsSection.append(element(doc, 'label', { className: 'tw-nse-field', for: domId }, [element(doc, 'span', { className: 'tw-nse-label', text: label }), input, error]));
  }
  body.append(labelsSection);

  const seedSection = element(doc, 'section', { className: 'tw-nse-section' }, [element(doc, 'h3', { text: '随机种子' })]);
  const seedInput = element(doc, 'input', { id: 'tw-dse-seed', className: 'tw-nse-input', type: 'text', maxlength: '128', autocomplete: 'off', value: currentConfig.seed });
  const seedError = element(doc, 'span', { className: 'tw-nse-error', 'aria-live': 'polite' });
  seedInput.addEventListener('change', () => {
    const checked = validateSeed(seedInput.value);
    if (!checked.ok) { seedInput.setAttribute('aria-invalid', 'true'); seedInput.classList.add('tw-nse-invalid'); seedError.textContent = checked.error; return; }
    seedInput.removeAttribute('aria-invalid'); seedInput.classList.remove('tw-nse-invalid'); seedError.textContent = '';
    currentConfig = onChange({ ...currentConfig, seed: checked.value });
    seedInput.value = currentConfig.seed;
    setStatus(status, '随机种子已保存；下一次抽取起使用新序列。', 'success');
  });
  seedSection.append(element(doc, 'label', { className: 'tw-nse-field', for: 'tw-dse-seed' }, [element(doc, 'span', { className: 'tw-nse-label', text: '基础种子' }), seedInput, seedError]));
  body.append(seedSection);

  const status = element(doc, 'div', { className: 'tw-nse-status', role: 'status', 'aria-live': 'polite' });
  const reset = element(doc, 'button', { type: 'button', className: 'menu_button tw-nse-reset', text: '恢复默认' });
  reset.addEventListener('click', () => {
    currentConfig = onChange(defaultConfig());
    for (const field of VALUE_FIELDS) inputs.get(field.key).value = currentConfig[field.key];
    for (const [id] of STATE_NAME_FIELDS) labels.get(id).value = currentConfig.labels[id];
    seedInput.value = currentConfig.seed;
    setStatus(status, '已恢复默认设置；战斗计数与当前聊天逻辑状态保持不变。', 'success');
  });
  body.append(element(doc, 'div', { className: 'tw-nse-footer' }, [reset, status]));

  function refresh(snapshot) {
    currentSnapshot = snapshot;
    if (!snapshot?.state) {
      meta.textContent = '等待初始化';
      for (const node of previewSlots) node.details.textContent = '等待插件初始化。';
      return;
    }
    const { state, config } = snapshot;
    const cfg = normalizeConfig(config);
    meta.textContent = `第 ${state.round} 轮 · 战斗计数 ${state.battle_count}`;
    previewSlots.forEach((node, index) => {
      node.heading.textContent = '';
      node.details.textContent = '';
      const c = state.roster[index];
      if (!c) {
        node.heading.append(element(doc, 'strong', { text: `P${index + 1}` }), element(doc, 'span', { className: 'tw-nse-pill', text: '未占用' }));
        node.details.textContent = '等待数值指令中出现具体角色名。';
        return;
      }
      node.heading.append(element(doc, 'strong', { text: `P${index + 1} · ${c.name}` }), element(doc, 'span', { className: `tw-nse-pill ${c.frozen ? 'tw-nse-pill-frozen' : 'tw-nse-pill-active'}`, text: c.frozen ? '冻结' : '活动' }));
      const stateLabel = cfg.labels[c.state] || c.state;
      const last = c.last || {};
      node.details.append(
        element(doc, 'div', { text: `状态 ${stateLabel} · 累计 ${c.progress} · 高潮 ${c.orgasmCount}/${cfg.orgasmsToSquirt} · 潮吹 ${c.squirtCount}/${cfg.squirtsToIncontinence} · 熟练度 ${c.s} · k ${c.k}` }),
        element(doc, 'div', { text: `上轮增益 ${last.gain || 0} · 上轮序列 ${Array.isArray(last.sequence) && last.sequence.length ? last.sequence.join(' → ') : '无'} · 口球 ${c.gagActive ? '开启' : '关闭'}` }),
        element(doc, 'div', { text: `媚药 ${c.artifacts?.aphrodisiac ? '生效' : '关闭'} · 淫纹 ${c.artifacts?.womb_tattoo ? '生效' : '关闭'} · 阿黑颜 ${c.ahegaoActive ? '本轮命中' : '未触发'}` }),
      );
    });
  }

  host.append(root);
  refresh(null);
  return { element: root, refresh, destroy() { root.remove(); } };
}
