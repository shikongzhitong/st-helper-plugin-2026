import { LOG_PREFIX, STATE_VAR } from './constants.js';
import { EVENT_TYPES } from './event-types.js';
import { normalizeConfig, ensureNamespace } from './config.js';
import { createSettingsPanel } from './ui.js';
import { createState, settleRound, hash32 } from './engine.js';
import { applySnapshot } from './variables.js';

export function createRuntime(options = {}) {
  const getContext = options.getContext || (() => globalThis.SillyTavern?.getContext());
  const logger = options.logger || globalThis.console;
  const mountPanel = options.mountPanel || createSettingsPanel;
  let active = false, source = null, handlers = null, panel = null, last = null;
  const ctx = () => { const c = getContext(); if (!c) throw new Error('SillyTavern.getContext() 不可用。'); return c; };
  function load(c, ns) {
    c.chatMetadata ||= {}; c.chatMetadata.variables ||= {};
    try { const raw = c.chatMetadata.variables[STATE_VAR]; if (raw) { const s = JSON.parse(raw); if (s?.schemaVersion === 1 && Array.isArray(s.roster)) return s; } } catch { logger?.warn?.(LOG_PREFIX, 'STATE_RECOVERED'); }
    return createState();
  }
  function persist(c, ns, state, warnings = []) {
    state.warnings = warnings.length ? warnings : state.warnings || [];
    applySnapshot(c.chatMetadata, state, ns.config);
    ns.battle_count = state.battle_count;
    c.saveMetadataDebounced?.(); last = state;
  }
  function onMessage(id) {
    if (!active) return;
    try {
      const c = ctx(), ns = ensureNamespace(c), chat = Array.isArray(c.chat) ? c.chat : [];
      const i = Number.isInteger(id) ? id : chat.length - 1, msg = chat[i]; if (!msg || msg.is_user) return;
      const text = String(msg.mes || ''), key = `${i}|${msg.swipe_id ?? 0}|${hash32(text)}`;
      const state = load(c, ns);
      if (state.settled.includes(key)) { persist(c, ns, state); return; }
      const out = settleRound(state, { text, speakerName: msg.name || c.name2 || '' }, ns.config);
      out.state.settled = [...out.state.settled, key].slice(-32);
      out.state.battle_count = out.result.battleCount;
      persist(c, ns, out.state, out.result.warnings);
    } catch (e) { logger?.error?.(LOG_PREFIX, '结算失败；保留旧状态。', e); }
  }
  function refreshPanel(c, ns, state) { try { panel?.refresh?.({ state, config: ns.config }); } catch {} }
  function commitConfig(candidate) {
    const c = ctx(), ns = ensureNamespace(c); ns.config = normalizeConfig(candidate);
    c.saveSettingsDebounced?.(); persist(c, ns, last || load(c, ns)); refreshPanel(c, ns, last);
  }
  function mountUi(c, ns) { if (panel) return; try { panel = mountPanel({ context: c, namespace: ns, onChange: commitConfig }); } catch (e) { logger?.warn?.(LOG_PREFIX, '设置面板挂载失败', e); } }
  function activate() {
    if (active) return;
    try {
      const c = ctx(), ns = ensureNamespace(c), et = c.event_types || c.eventTypes || {}; source = c.eventSource; if (!source?.on) throw new Error('缺少 eventSource');
      handlers = {
        [et.APP_READY || EVENT_TYPES.APP_READY]: () => { if (!active) return; const x = ensureNamespace(ctx()); persist(ctx(), x, last || load(ctx(), x)); mountUi(ctx(), x); },
        [et.MESSAGE_RECEIVED || EVENT_TYPES.MESSAGE_RECEIVED]: onMessage,
        [et.CHAT_CHANGED || EVENT_TYPES.CHAT_CHANGED]: () => { if (!active) return; const x = ensureNamespace(ctx()); persist(ctx(), x, load(ctx(), x)); refreshPanel(ctx(), x, last); },
      };
      for (const [k, fn] of Object.entries(handlers)) source.on(k, fn);
      active = true; const s = load(c, ns); persist(c, ns, s); c.saveSettingsDebounced?.(); mountUi(c, ns);
    } catch (e) { logger?.error?.(LOG_PREFIX, '启用失败', e); disable(); }
  }
  function disable() { active = false; if (source && handlers) for (const [k, fn] of Object.entries(handlers)) { try { source.removeListener?.(k, fn); } catch {} } source = null; handlers = null; panel?.destroy?.(); panel = null; last = null; }
  return { onActivate: activate, onDisable: disable, onMessageReceived: onMessage };
}
