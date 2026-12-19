import {
  EMPTY_NAME,
  NAME_FIELDS,
  PANEL_ID,
  VALUE_FIELDS,
  VALUE_FIELD_BY_KEY,
} from './constants.js';
import {
  cloneJson,
  formatFieldValue,
  makeDefaultConfig,
  parseFieldText,
  validateName,
  validateSeed,
  validateValueField,
  validateValues,
} from './config.js';

function element(doc, tag, attributes = {}, children = []) {
  const node = doc.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (value === undefined || value === null) continue;
    if (key === 'text') node.textContent = String(value);
    else if (key === 'className') node.className = String(value);
    else node.setAttribute(key, String(value));
  }
  for (const child of Array.isArray(children) ? children : [children]) {
    if (child === null || child === undefined) continue;
    node.append(typeof child === 'string' ? doc.createTextNode(child) : child);
  }
  return node;
}

function groupBy(items, key) {
  const groups = [];
  for (const item of items) {
    let group = groups.find((entry) => entry.name === item[key]);
    if (!group) {
      group = { name: item[key], items: [] };
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}

/**
 * Build the settings panel synchronously with native DOM APIs. No user value is
 * inserted through HTML strings. The caller owns destroy() during disable.
 */
export function createSettingsPanel({ context, namespace, onChange }) {
  const doc = context.document || globalThis.document;
  if (!doc || typeof doc.createElement !== 'function') return null;
  const host = doc.getElementById('extensions_settings2') || doc.getElementById('extensions_settings');
  if (!host) return null;
  const previous = doc.getElementById(PANEL_ID);
  if (previous) previous.remove();

  let currentConfig = namespace.config;
  let currentSnapshot = null;
  const fieldInputs = new Map();
  const nameInputs = new Map();
  let seedInput = null;
  let statusNode = null;
  let previewMeta = null;
  const previewSlots = [];

  const root = element(doc, 'details', {
    id: PANEL_ID,
    className: 'tw-nse-panel',
    open: 'open',
  });
  const summary = element(doc, 'summary', { className: 'tw-nse-summary' }, [
    element(doc, 'span', { className: 'tw-nse-mark', text: '定点' }),
    element(doc, 'span', { className: 'tw-nse-summary-copy' }, [
      element(doc, 'strong', { text: '确定性数值状态机' }),
      element(doc, 'small', { text: 'SillyTavern 1.18.0 · 聊天本地变量 + 全局战斗计数' }),
    ]),
  ]);
  const body = element(doc, 'div', { className: 'tw-nse-body' });
  root.append(summary, body);

  body.append(element(doc, 'p', {
    className: 'tw-nse-intro',
    text: '插件只做存储、整数计算与状态判定。预设负责把动作、buff、弱点和用户的技能/神器声明写成标记；结果只写入变量，不追加到聊天正文。',
  }));

  const setStatus = (text, kind = 'info') => {
    if (!statusNode) return;
    statusNode.textContent = text;
    statusNode.dataset.kind = kind;
  };
  const clearFieldError = (input, errorNode) => {
    input.removeAttribute('aria-invalid');
    input.classList.remove('tw-nse-invalid');
    errorNode.textContent = '';
  };
  const showFieldError = (input, errorNode, message) => {
    input.setAttribute('aria-invalid', 'true');
    input.classList.add('tw-nse-invalid');
    errorNode.textContent = message;
  };

  // Read-only preview of the active chat; it never writes to message text.
  const preview = element(doc, 'div', { className: 'tw-nse-preview', 'aria-label': '当前聊天状态预览' }, [
    element(doc, 'div', { className: 'tw-nse-preview-head' }, [
      element(doc, 'strong', { text: '当前聊天' }),
      element(doc, 'span', { className: 'tw-nse-preview-meta', text: '等待初始化' }),
    ]),
  ]);
  previewMeta = preview.querySelector('.tw-nse-preview-meta');
  for (const slot of ['P1', 'P2']) {
    const card = element(doc, 'div', { className: 'tw-nse-slot-card', 'data-slot': slot });
    const heading = element(doc, 'div', { className: 'tw-nse-slot-head' });
    const details = element(doc, 'div', { className: 'tw-nse-slot-details' });
    card.append(heading, details);
    preview.append(card);
    previewSlots.push({ slot, heading, details });
  }
  body.append(preview);

  const valuesSection = element(doc, 'section', { className: 'tw-nse-section' }, [
    element(doc, 'h3', { text: '数值配置' }),
    element(doc, 'p', {
      className: 'tw-nse-hint',
      text: '这里按人类小数录入（例如 6 会按 6.00 转为内部整数 600，1.5 转为 150）；引擎内部只保存和使用整数。修改从下一次抽随机数和下一轮结算起生效，不追溯已经发生的计算。',
    }),
  ]);
  for (const group of groupBy(VALUE_FIELDS, 'group')) {
    const details = element(doc, 'details', { className: 'tw-nse-group', open: 'open' });
    details.append(element(doc, 'summary', { text: group.name }));
    const grid = element(doc, 'div', { className: 'tw-nse-grid' });
    for (const field of group.items) {
      const id = `tw-nse-value-${field.key}`;
      const input = element(doc, 'input', {
        id,
        className: 'tw-nse-input',
        type: 'number',
        inputmode: 'decimal',
        step: field.fixed ? '0.01' : '1',
        value: formatFieldValue(field, currentConfig.values[field.key]),
        'data-field': field.key,
      });
      const errorNode = element(doc, 'span', { className: 'tw-nse-error', id: `${id}-error`, 'aria-live': 'polite' });
      input.addEventListener('change', () => {
        const parsed = parseFieldText(field, input.value);
        if (!parsed.ok) {
          showFieldError(input, errorNode, parsed.error);
          return;
        }
        const singleError = validateValueField(field.key, parsed.value);
        if (singleError) {
          showFieldError(input, errorNode, singleError);
          return;
        }
        const candidate = cloneJson(currentConfig);
        candidate.values[field.key] = parsed.value;
        const crossError = validateValues(candidate.values);
        if (crossError) {
          showFieldError(input, errorNode, crossError);
          return;
        }
        clearFieldError(input, errorNode);
        currentConfig = onChange(candidate);
        input.value = formatFieldValue(field, currentConfig.values[field.key]);
        setStatus(`已保存“${field.label}”。下一轮起生效。`, 'success');
      });
      fieldInputs.set(field.key, input);
      grid.append(element(doc, 'label', { className: 'tw-nse-field', for: id }, [
        element(doc, 'span', { className: 'tw-nse-label', text: field.label }),
        input,
        errorNode,
      ]));
    }
    details.append(grid);
    valuesSection.append(details);
  }
  body.append(valuesSection);

  const namesSection = element(doc, 'section', { className: 'tw-nse-section' }, [
    element(doc, 'h3', { text: '显示名与玩法词' }),
    element(doc, 'p', {
      className: 'tw-nse-hint',
      text: '改名只影响读取到的显示字段和面板，不影响内部 ID、标记写法、判定规则或已保存状态。预设里给 AI 看的动作词、buff 触发词、弱点部位词等需另行同步。',
    }),
  ]);
  for (const group of groupBy(NAME_FIELDS, 'group')) {
    const details = element(doc, 'details', { className: 'tw-nse-group' });
    details.append(element(doc, 'summary', { text: `${group.name}（${group.items.length}）` }));
    const grid = element(doc, 'div', { className: 'tw-nse-grid tw-nse-grid-names' });
    for (const field of group.items) {
      const id = `tw-nse-name-${field.key}`;
      const input = element(doc, 'input', {
        id,
        className: 'tw-nse-input',
        type: 'text',
        maxlength: '80',
        autocomplete: 'off',
        value: currentConfig.names[field.key],
        'data-name-field': field.key,
      });
      const errorNode = element(doc, 'span', { className: 'tw-nse-error', id: `${id}-error`, 'aria-live': 'polite' });
      input.addEventListener('change', () => {
        const error = validateName(input.value);
        if (error) {
          showFieldError(input, errorNode, error);
          return;
        }
        clearFieldError(input, errorNode);
        const candidate = cloneJson(currentConfig);
        candidate.names[field.key] = input.value.trim();
        currentConfig = onChange(candidate);
        input.value = currentConfig.names[field.key];
        setStatus(`显示名“${field.label}”已更新；内部 ID 与玩法逻辑未变。`, 'success');
      });
      nameInputs.set(field.key, input);
      grid.append(element(doc, 'label', { className: 'tw-nse-field', for: id }, [
        element(doc, 'span', { className: 'tw-nse-label' }, [
          field.label,
          ' ',
          element(doc, 'code', { className: 'tw-nse-code', text: field.key }),
        ]),
        input,
        errorNode,
      ]));
    }
    details.append(grid);
    namesSection.append(details);
  }
  body.append(namesSection);

  const seedSection = element(doc, 'section', { className: 'tw-nse-section' }, [
    element(doc, 'h3', { text: '随机种子' }),
    element(doc, 'p', {
      className: 'tw-nse-hint',
      text: '固定种子、固定的输入顺序与相同的标记会得到相同随机序列。P1/P2 各有独立序列；修改种子后下次抽取使用新序列。',
    }),
  ]);
  seedInput = element(doc, 'input', {
    id: 'tw-nse-seed',
    className: 'tw-nse-input',
    type: 'text',
    maxlength: '128',
    autocomplete: 'off',
    value: currentConfig.seed,
  });
  const seedError = element(doc, 'span', { className: 'tw-nse-error', id: 'tw-nse-seed-error', 'aria-live': 'polite' });
  seedInput.addEventListener('change', () => {
    const error = validateSeed(seedInput.value);
    if (error) {
      showFieldError(seedInput, seedError, error);
      return;
    }
    clearFieldError(seedInput, seedError);
    const candidate = cloneJson(currentConfig);
    candidate.seed = seedInput.value.trim();
    currentConfig = onChange(candidate);
    seedInput.value = currentConfig.seed;
    setStatus('随机种子已保存；下一次抽随机数起使用新序列。', 'success');
  });
  seedSection.append(element(doc, 'label', { className: 'tw-nse-field tw-nse-seed-field', for: 'tw-nse-seed' }, [
    element(doc, 'span', { className: 'tw-nse-label', text: '基础种子' }),
    seedInput,
    seedError,
  ]));
  body.append(seedSection);

  statusNode = element(doc, 'div', { className: 'tw-nse-status', role: 'status', 'aria-live': 'polite' });
  const resetButton = element(doc, 'button', {
    id: 'tw-nse-reset',
    type: 'button',
    className: 'menu_button tw-nse-reset',
    text: '恢复默认',
    title: '恢复显示名、数值配置和种子的默认值；保留全局战斗计数与当前聊天状态。',
  });
  resetButton.addEventListener('click', () => {
    currentConfig = onChange(makeDefaultConfig());
    for (const field of VALUE_FIELDS) {
      const input = fieldInputs.get(field.key);
      input.value = formatFieldValue(field, currentConfig.values[field.key]);
      const errorNode = input.parentElement?.querySelector('.tw-nse-error');
      if (errorNode) clearFieldError(input, errorNode);
    }
    for (const field of NAME_FIELDS) {
      const input = nameInputs.get(field.key);
      input.value = currentConfig.names[field.key];
      const errorNode = input.parentElement?.querySelector('.tw-nse-error');
      if (errorNode) clearFieldError(input, errorNode);
    }
    seedInput.value = currentConfig.seed;
    clearFieldError(seedInput, seedError);
    setStatus('已恢复默认显示名、数值配置和种子；战斗计数与当前聊天状态保持不变。', 'success');
  });
  const footer = element(doc, 'div', { className: 'tw-nse-footer' }, [resetButton, statusNode]);
  body.append(footer);

  function refresh(snapshot) {
    currentSnapshot = snapshot;
    if (!snapshot || !snapshot.state) {
      previewMeta.textContent = '等待初始化';
      for (const node of previewSlots) {
        node.heading.textContent = node.slot;
        node.details.textContent = '等待插件初始化。';
      }
      return;
    }
    const { state, config, battleCount } = snapshot;
    previewMeta.textContent = `第 ${state.round} 轮 · 战斗计数 ${battleCount}`;
    previewSlots.forEach((node, index) => {
      const character = state.roster[index];
      node.heading.textContent = '';
      node.details.textContent = '';
      if (!character) {
        node.heading.append(
          element(doc, 'strong', { text: node.slot }),
          element(doc, 'span', { className: 'tw-nse-pill', text: EMPTY_NAME }),
        );
        node.details.textContent = '等待预设标记中出现具体角色名；泛指词不会建立槽位。';
        return;
      }
      const areaLabel = config.names[`area${character.area}`];
      const stateLabel = config.names[`state${character.state}`];
      const last = character.lastResult || {};
      node.heading.append(
        element(doc, 'strong', { text: `${node.slot} · ${character.name}` }),
        element(doc, 'span', {
          className: `tw-nse-pill ${character.frozen ? 'tw-nse-pill-frozen' : 'tw-nse-pill-active'}`,
          text: character.frozen ? '冻结' : '活动',
        }),
      );
      const buffText = character.buffs.length > 0
        ? character.buffs.map((entry) => `${config.names[entry.id]}·${config.names[`buffTier${entry.tier}`]}`).join('、')
        : '无';
      const traits = [];
      if (character.skill.active) traits.push(`${config.names.skill}：开启（储存 ${character.skill.storedN}）`);
      if (character.artifactActive) traits.push(`${config.names.artifact}：生效`);
      node.details.append(
        element(doc, 'div', {
          text: `${config.names[`area${character.area}`]} / ${config.names[`state${character.state}`]} · 累计 ${character.value} · 保留 ${character.d} · 熟练度 ${character.s} · k ${character.k}`,
        }),
        element(doc, 'div', { text: `Buff：${buffText} · 上轮增益 ${last.gain ?? 0} · 输出 ${last.output ?? character.state}` }),
        element(doc, 'div', { text: traits.length > 0 ? traits.join(' · ') : '技能、神器未激活' }),
      );
      // Touch labels through internal lookups so the preview tracks renamed NAMES live.
      node.details.dataset.internal = `${character.area}/${character.state}/${areaLabel}/${stateLabel}`;
    });
  }

  function destroy() {
    root.remove();
  }

  host.append(root);
  refresh(null);
  return { element: root, refresh, destroy };
}
