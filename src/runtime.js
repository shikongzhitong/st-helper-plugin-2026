import {
  EVENT_TYPES,
  LOG_PREFIX,
  MAX_SETTLED_KEYS,
  NAMESPACE,
  STATE_VAR,
} from './constants.js';
import { normalizeConfig, normalizeNamespace } from './config.js';
import { settleRound } from './engine.js';
import { hash32 } from './prng.js';
import { applySnapshot } from './variables.js';
import { decodeState } from './state-store.js';
import { createSettingsPanel } from './ui.js';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Host adapter. All host effects are isolated here; calculation remains pure.
 * `mountPanel` is injectable so lifecycle tests do not need a browser DOM.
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
    try {
      logger?.warn?.(LOG_PREFIX, entry?.code || 'warning', entry?.message || '');
    } catch {
      // A logging failure must never break a turn.
    }
  };
  const logError = (message, error) => {
    try {
      logger?.error?.(LOG_PREFIX, message, error);
    } catch {
      // Ignore logger failures.
    }
  };

  function getContextSafe() {
    const context = getContext();
    if (!context || typeof context !== 'object') throw new Error('SillyTavern.getContext() 未返回可用上下文。');
    return context;
  }

  function ensureNamespace(context) {
    if (!isObject(context.extensionSettings)) context.extensionSettings = {};
    const raw = context.extensionSettings[NAMESPACE];
    const normalized = normalizeNamespace(raw);
    const changed = JSON.stringify(raw) !== JSON.stringify(normalized);
    context.extensionSettings[NAMESPACE] = normalized;
    return { namespace: normalized, changed };
  }

  function saveSettings(context) {
    try {
      context.saveSettingsDebounced?.();
    } catch (error) {
      logError('保存扩展设置失败。', error);
    }
  }

  function saveMetadata(context) {
    try {
      context.saveMetadataDebounced?.();
    } catch (error) {
      logError('保存聊天元数据失败。', error);
    }
  }

  function loadChat(context, namespace) {
    if (!isObject(context.chatMetadata)) context.chatMetadata = {};
    if (!isObject(context.chatMetadata.variables)) context.chatMetadata.variables = {};
    const raw = context.chatMetadata.variables[STATE_VAR];
    const decoded = decodeState(raw, namespace.config, namespace.battle_count);
    const recoveryWarnings = [];
    if (decoded.recovered) {
      const entry = {
        code: 'STATE_RECOVERED',
        message: '聊天内保存的状态无法解析或结构异常，已恢复为初始状态。',
      };
      recoveryWarnings.push(entry);
      logWarn(entry);
    }
    return { ...decoded, recoveryWarnings };
  }

  function refreshPanel(context, namespace, state) {
    lastSnapshot = { state, config: namespace.config, battleCount: namespace.battle_count };
    if (!panel || typeof panel.refresh !== 'function') return;
    try {
      panel.refresh(lastSnapshot);
    } catch (error) {
      logError('刷新设置面板预览失败。', error);
    }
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
    } catch (error) {
      logError('挂载设置面板失败。', error);
    }
  }

  function persistCurrent(context, namespace, state, warnings = []) {
    const snapshotState = warnings.length > 0
      ? { ...state, lastWarnings: warnings }
      : state;
    if (warnings.length > 0) {
      for (const entry of warnings) logWarn(entry);
    }
    applySnapshot(context.chatMetadata, snapshotState, namespace.config, namespace.battle_count);
    saveMetadata(context);
    refreshPanel(context, namespace, snapshotState);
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
    } catch (error) {
      logError('初始化当前聊天状态失败。', error);
    }
  }

  function commitConfig(candidate) {
    const context = getContextSafe();
    const { namespace } = ensureNamespace(context);
    namespace.config = normalizeConfig(candidate);
    saveSettings(context);
    const loaded = loadChat(context, namespace);
    // Stored warnings already live on loaded.state. Only a fresh recovery needs
    // to be attached (and logged) here; config changes must not re-log old warnings.
    persistCurrent(context, namespace, loaded.state, loaded.recoveryWarnings);
    return namespace.config;
  }

  function onAppReady() {
    if (!active) return;
    try {
      const context = getContextSafe();
      mountUi(context);
      if (!lastSnapshot) refreshCurrentChat();
      else refreshPanel(context, ensureNamespace(context).namespace, lastSnapshot.state);
    } catch (error) {
      logError('APP_READY 初始化失败。', error);
    }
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
      const speakerName = typeof message.name === 'string'
        ? message.name
        : (typeof context.name2 === 'string' ? context.name2 : '');
      const key = `${index}|${message.swipe_id ?? 0}|${hash32(text)}|${typeof message.send_date === 'string' || typeof message.send_date === 'number' ? message.send_date : ''}`;

      if (loaded.state.settledKeys.includes(key)) {
        persistCurrent(context, namespace, loaded.state, loaded.recoveryWarnings);
        return;
      }

      const beforeBattleCount = namespace.battle_count;
      const settled = settleRound(
        loaded.state,
        { text, speakerName },
        namespace.config,
        beforeBattleCount,
      );
      const nextState = settled.state;
      nextState.settledKeys = [...(nextState.settledKeys || []), key].slice(-MAX_SETTLED_KEYS);
      if (settled.battleCount !== beforeBattleCount) {
        namespace.battle_count = settled.battleCount;
        saveSettings(context);
      }
      // Build the persisted state once with combined warnings, then write all
      // macro variables in the same synchronous event-handler call.
      const allWarnings = [...loaded.recoveryWarnings, ...settled.result.warnings];
      persistCurrent(context, namespace, nextState, allWarnings);
    } catch (error) {
      logError('结算本轮失败，已保留宿主现有状态。', error);
    }
  }

  function onActivate() {
    if (active) return;
    let eventSource = null;
    try {
      const context = getContextSafe();
      const types = context.event_types || context.eventTypes || {};
      const events = {
        ready: types.APP_READY || EVENT_TYPES.APP_READY,
        message: types.MESSAGE_RECEIVED || EVENT_TYPES.MESSAGE_RECEIVED,
        chat: types.CHAT_CHANGED || EVENT_TYPES.CHAT_CHANGED,
      };
      const handlers = {
        [events.ready]: onAppReady,
        [events.message]: onMessageReceived,
        [events.chat]: onChatChanged,
      };
      eventSource = context.eventSource;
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

  function cleanupListeners() {
    const source = boundEventSource;
    const handlers = boundHandlers;
    boundEventSource = null;
    boundHandlers = null;
    if (!source || !handlers) return;
    for (const [eventName, handler] of Object.entries(handlers)) {
      try {
        source.removeListener(eventName, handler);
      } catch (error) {
        logError(`清理监听 ${eventName} 失败。`, error);
      }
    }
  }

  function onDisable() {
    active = false;
    cleanupListeners();
    if (panel) {
      try {
        panel.destroy?.();
      } catch (error) {
        logError('移除设置面板失败。', error);
      }
      panel = null;
    }
    lastSnapshot = null;
  }

  return {
    onActivate,
    onDisable,
    onMessageReceived,
    isActive: () => active,
  };
}
