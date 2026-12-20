import { EVENT_TYPES } from './event-types.js';
import { LOG_PREFIX, STATE_VAR } from './constants.js';
import { ensureNamespace, normalizeConfig } from './config.js';
import { createSettingsPanel } from './ui.js';
import { createState, hash32, settleRound } from './engine.js';
import { applySnapshot } from './variables.js';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const MAX_SETTLED_KEYS = 64;

/**
 * Host adapter retained from the v1 extension architecture. Persistence,
 * lifecycle and error containment live here; engine.js remains pure.
 * mountPanel is injectable so lifecycle checks do not require a browser DOM.
 */
export function createRuntime(options = {}) {
  const getContext = options.getContext || (() => globalThis.SillyTavern?.getContext());
  const logger = options.logger || globalThis.console;
  const mountPanel = options.mountPanel || createSettingsPanel;
  let active = false;
  let boundEventSource = null;
  let boundHandlers = null;
  let panel = null;
  let lastSnapshot = null;

  const logWarn = (entry) => {
    try { logger?.warn?.(LOG_PREFIX, entry?.code || 'warning', entry?.message || ''); } catch { /* logging must not break a turn */ }
  };
  const logError = (message, error) => {
    try { logger?.error?.(LOG_PREFIX, message, error); } catch { /* ignore logger failures */ }
  };
  function getContextSafe() {
    const context = getContext();
    if (!isObject(context)) throw new Error('SillyTavern.getContext() 未返回可用上下文。');
    return context;
  }
  function saveSettings(context) {
    try { context.saveSettingsDebounced?.(); } catch (error) { logError('保存扩展设置失败。', error); }
  }
  function saveMetadata(context) {
    try { context.saveMetadataDebounced?.(); } catch (error) { logError('保存聊天元数据失败。', error); }
  }

  function loadChat(context, namespace) {
    if (!isObject(context.chatMetadata)) context.chatMetadata = {};
    if (!isObject(context.chatMetadata.variables)) context.chatMetadata.variables = {};
    const raw = context.chatMetadata.variables[STATE_VAR];
    const recoveryWarnings = [];
    let state = null;
    if (typeof raw === 'string' && raw.length > 0) {
      try {
        const candidate = JSON.parse(raw);
        if (isObject(candidate) && candidate.schemaVersion === 1 && Array.isArray(candidate.roster)
          && Number.isSafeInteger(candidate.round) && Number.isSafeInteger(candidate.battle_count)
          && candidate.roster.every((c) => isObject(c) && typeof c.name === 'string' && isObject(c.buffs))) {
          state = candidate;
          if (!Array.isArray(state.settled)) state.settled = [];
          if (!Array.isArray(state.warnings)) state.warnings = [];
        }
      } catch { /* handled below as recovery */ }
    }
    if (!state) {
      state = createState();
      state.battle_count = namespace.battle_count;
      if (raw !== undefined && raw !== null) {
        const entry = { code: 'STATE_RECOVERED', message: '聊天内保存的状态无法解析或结构异常，已恢复为初始状态。' };
        recoveryWarnings.push(entry);
        logWarn(entry);
      }
    }
    return { state, recoveryWarnings };
  }

  function refreshPanel(namespace, state) {
    lastSnapshot = { state, config: namespace.config, battleCount: namespace.battle_count };
    if (!panel || typeof panel.refresh !== 'function') return;
    try { panel.refresh(lastSnapshot); } catch (error) { logError('刷新设置面板预览失败。', error); }
  }
  function mountUi(context) {
    if (panel) return;
    try {
      const namespace = ensureNamespace(context).namespace;
      const created = mountPanel({ context, namespace, onChange: commitConfig });
      if (created) {
        panel = created;
        if (lastSnapshot && typeof panel.refresh === 'function') panel.refresh(lastSnapshot);
      }
    } catch (error) { logError('挂载设置面板失败。', error); }
  }
  function persistCurrent(context, namespace, state, warnings = []) {
    const snapshotState = warnings.length > 0 ? { ...state, warnings } : state;
    for (const entry of warnings) logWarn(entry);
    applySnapshot(context.chatMetadata, snapshotState, namespace.config);
    saveMetadata(context);
    refreshPanel(namespace, snapshotState);
    return snapshotState;
  }
  function refreshCurrentChat() {
    if (!active) return;
    try {
      const context = getContextSafe();
      const { namespace, changed } = ensureNamespace(context);
      if (changed) saveSettings(context);
      const loaded = loadChat(context, namespace);
      persistCurrent(context, namespace, loaded.state, loaded.recoveryWarnings);
    } catch (error) { logError('初始化当前聊天状态失败。', error); }
  }
  function commitConfig(candidate) {
    const context = getContextSafe();
    const { namespace } = ensureNamespace(context);
    namespace.config = normalizeConfig(candidate);
    saveSettings(context);
    const loaded = loadChat(context, namespace);
    persistCurrent(context, namespace, loaded.state, loaded.recoveryWarnings);
    return namespace.config;
  }
  function onAppReady() {
    if (!active) return;
    try {
      const context = getContextSafe();
      mountUi(context);
      if (!lastSnapshot) refreshCurrentChat();
      else refreshPanel(ensureNamespace(context).namespace, lastSnapshot.state);
    } catch (error) { logError('APP_READY 初始化失败。', error); }
  }
  function onChatChanged() {
    if (!active) return;
    refreshCurrentChat();
  }
  function onMessageReceived(messageId) {
    if (!active) return;
    try {
      const context = getContextSafe();
      const { namespace } = ensureNamespace(context);
      const loaded = loadChat(context, namespace);
      const chat = Array.isArray(context.chat) ? context.chat : [];
      const index = Number.isInteger(messageId) ? messageId : chat.length - 1;
      const message = chat[index];
      if (!isObject(message) || message.is_user) return;
      const text = typeof message.mes === 'string' ? message.mes : '';
      const speakerName = typeof message.name === 'string' ? message.name : (typeof context.name2 === 'string' ? context.name2 : '');
      const key = `${index}|${message.swipe_id ?? 0}|${hash32(text)}|${typeof message.send_date === 'string' || typeof message.send_date === 'number' ? message.send_date : ''}`;
      if (loaded.state.settled.includes(key)) {
        persistCurrent(context, namespace, loaded.state, loaded.recoveryWarnings);
        return;
      }
      const beforeBattleCount = namespace.battle_count;
      const settled = settleRound(loaded.state, { text, speakerName }, namespace.config);
      const nextState = settled.state;
      nextState.settled = [...(nextState.settled || []), key].slice(-MAX_SETTLED_KEYS);
      if (settled.result.battleCount !== beforeBattleCount) {
        namespace.battle_count = settled.result.battleCount;
        saveSettings(context);
      }
      const allWarnings = [...loaded.recoveryWarnings, ...settled.result.warnings];
      persistCurrent(context, namespace, nextState, allWarnings);
    } catch (error) { logError('结算本轮失败，已保留宿主现有状态。', error); }
  }
  function cleanupListeners() {
    const source = boundEventSource;
    const handlers = boundHandlers;
    boundEventSource = null;
    boundHandlers = null;
    if (!source || !handlers) return;
    for (const [eventName, handler] of Object.entries(handlers)) {
      try { source.removeListener(eventName, handler); } catch (error) { logError(`清理监听 ${eventName} 失败。`, error); }
    }
  }
  function onActivate() {
    if (active) return;
    try {
      const context = getContextSafe();
      const types = context.event_types || context.eventTypes || {};
      const events = {
        ready: types.APP_READY || EVENT_TYPES.APP_READY,
        message: types.MESSAGE_RECEIVED || EVENT_TYPES.MESSAGE_RECEIVED,
        chat: types.CHAT_CHANGED || EVENT_TYPES.CHAT_CHANGED,
      };
      const handlers = { [events.ready]: onAppReady, [events.message]: onMessageReceived, [events.chat]: onChatChanged };
      const eventSource = context.eventSource;
      if (!eventSource || typeof eventSource.on !== 'function' || typeof eventSource.removeListener !== 'function') {
        throw new Error('eventSource 缺少 on/removeListener，无法安全注册扩展监听。');
      }
      boundEventSource = eventSource;
      boundHandlers = handlers;
      for (const [eventName, handler] of Object.entries(handlers)) eventSource.on(eventName, handler);
      active = true;
      refreshCurrentChat();
      mountUi(context);
    } catch (error) {
      active = false;
      cleanupListeners();
      logError('启用扩展失败。', error);
    }
  }
  function onDisable() {
    active = false;
    cleanupListeners();
    if (panel) {
      try { panel.destroy?.(); } catch (error) { logError('移除设置面板失败。', error); }
      panel = null;
    }
    lastSnapshot = null;
  }
  return { onActivate, onDisable, onMessageReceived, isActive: () => active };
}
