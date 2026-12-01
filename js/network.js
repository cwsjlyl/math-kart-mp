// Multiple Kart 連線層：Supabase Realtime Broadcast（WSS / 443）
// 房間頻道：cwsj-mk8-<4位數房號>。未設定金鑰時可預覽大廳，但不會真正連線。

import { createClient } from '../vendor/supabase/supabase-js.module.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './net-config.js';

export function isNetConfigured(url = SUPABASE_URL, key = SUPABASE_ANON_KEY) {
  const u = String(url || '').trim();
  const k = String(key || '').trim();
  if (!u || !k) return false;
  if (u.includes('YOUR_PROJECT') || k.includes('YOUR_ANON_KEY')) return false;
  return true;
}

function randomRoomCode() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function randomPeerId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'p-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function makeNetError(code, status, message) {
  const err = new Error(message || code);
  err.code = code;
  if (status) err.status = status;
  return err;
}

/** 連線遊戲短暫斷線時，約 10 秒內不停重試，逾期才正式斷線。 */
export const RECONNECT_BUDGET_MS = 10000;
const RECONNECT_RETRY_MS = 500;
const RECONNECT_SUBSCRIBE_TIMEOUT_MS = 2000;

function nowMs() {
  return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
}

export class KartNetworkManager {
  constructor() {
    this.client = null;
    this.channel = null;
    this.isHost = false;
    this.connected = false;
    this.configured = isNetConfigured();
    this.roomCode = '';
    this.mySlot = 0;
    this.peerId = randomPeerId();
    this.localProfile = null;
    this.remoteStates = new Map();
    this.syncTimer = null;
    this.aiSyncTimer = null;
    this.handlers = {};
    this._getLocalState = null;
    this._getAiStates = null;
    this.previewOnly = false;
    this._closing = false;
    this._joinRetryTimer = null;
    this._reconnectTimer = null;
    this._reconnectDeadlineTimer = null;
    this._reconnectAttempts = 0;
    this._reconnectStartedAt = 0;
    this._reconnecting = false;
    this._reconnectInFlight = false;
    this._reconnectFailAfterFlight = false;
    this._reconnectQueued = false;
    this._onlineHandler = null;
    this._offlineHandler = null;
  }

  isReconnecting() {
    return !!this._reconnecting;
  }

  isReady() {
    return this.connected && !this.previewOnly;
  }

  _ensureClient() {
    this.configured = isNetConfigured();
    if (!this.configured) {
      throw makeNetError('NOT_CONFIGURED', null, 'NOT_CONFIGURED');
    }
    if (!this.client) {
      this.client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        realtime: { params: { eventsPerSecond: 40 } }
      });
    }
    return this.client;
  }

  _emit(name, ...args) {
    const fn = this.handlers && this.handlers[name];
    if (typeof fn === 'function') fn(...args);
  }

  _onPayload(payload) {
    if (!payload || payload.from === this.peerId) return;
    if (payload.type === 'KART_STATE' && typeof payload.slot === 'number') {
      this.remoteStates.set(payload.slot, { ...payload, recvTime: performance.now() });
    }
    // 必須喺訊息回呼處理（唔只依賴 requestAnimationFrame），以免房主切換分頁時漏轉發／漏收事件
    this._emit('onMessage', payload);
  }

  _stopJoinRetry() {
    if (this._joinRetryTimer) { clearInterval(this._joinRetryTimer); this._joinRetryTimer = null; }
  }

  _stopReconnectRetry() {
    if (this._reconnectTimer) { clearTimeout(this._reconnectTimer); this._reconnectTimer = null; }
  }

  _clearReconnectState() {
    this._stopReconnectRetry();
    if (this._reconnectDeadlineTimer) { clearTimeout(this._reconnectDeadlineTimer); this._reconnectDeadlineTimer = null; }
    this._reconnecting = false;
    this._reconnectAttempts = 0;
    this._reconnectStartedAt = 0;
    this._reconnectFailAfterFlight = false;
    this._reconnectQueued = false;
  }

  _bindConnectivityListeners() {
    if (typeof window === 'undefined') return;
    if (this._offlineHandler) return;
    this._offlineHandler = () => {
      if (this._closing || this.previewOnly || !this.roomCode) return;
      this._beginReconnectWindow('OFFLINE');
    };
    this._onlineHandler = () => {
      if (this._closing || this.previewOnly || !this.roomCode) return;
      if (this._reconnecting || !this.connected) this._scheduleReconnect(0);
    };
    window.addEventListener('offline', this._offlineHandler);
    window.addEventListener('online', this._onlineHandler);
  }

  _unbindConnectivityListeners() {
    if (typeof window === 'undefined') return;
    if (this._offlineHandler) window.removeEventListener('offline', this._offlineHandler);
    if (this._onlineHandler) window.removeEventListener('online', this._onlineHandler);
    this._offlineHandler = null;
    this._onlineHandler = null;
  }

  _remainingReconnectMs() {
    if (!this._reconnecting || !this._reconnectStartedAt) return 0;
    return Math.max(0, RECONNECT_BUDGET_MS - (nowMs() - this._reconnectStartedAt));
  }

  _sendJoin() {
    if (!this.localProfile) return Promise.resolve(false);
    return this.send({ type: 'JOIN', profile: this.localProfile });
  }

  async _subscribe(roomCode, opts = {}) {
    const client = this._ensureClient();
    const channelName = `cwsj-mk8-${roomCode}`;
    const timeoutMs = typeof opts.timeoutMs === 'number' ? opts.timeoutMs : 10000;
    if (this.channel) {
      try { await client.removeChannel(this.channel); } catch (_) {}
      this.channel = null;
    }
    // 公開 Broadcast：明確 private: false，避免新版 Realtime 預設私人頻道而收唔到 JOIN
    this.channel = client.channel(channelName, {
      config: { private: false, broadcast: { ack: false, self: false } }
    });
    this.channel.on('broadcast', { event: 'kart' }, ({ payload }) => {
      this._onPayload(payload);
    });
    const status = await new Promise((resolve) => {
      let settled = false;
      const finish = (s) => { if (!settled) { settled = true; resolve(s); } };
      this.channel.subscribe((s) => {
        if (!settled && (s === 'SUBSCRIBED' || s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED')) {
          finish(s);
          return;
        }
        if (settled && s === 'SUBSCRIBED' && !this._closing && this.roomCode) {
          this.connected = true;
          this.previewOnly = false;
          if (this._reconnecting) this._finishReconnectSuccess();
          return;
        }
        if (settled && !this._closing && this.roomCode && !this.previewOnly && (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED')) {
          this._beginReconnectWindow(s);
        }
      });
      setTimeout(() => finish('TIMED_OUT'), Math.max(250, timeoutMs));
    });
    if (status !== 'SUBSCRIBED') {
      throw makeNetError('SUBSCRIBE_FAILED', status, 'SUBSCRIBE_FAILED');
    }
    this.connected = true;
    this.previewOnly = false;
    this._bindConnectivityListeners();
    if (this._reconnecting) this._finishReconnectSuccess(true);
    else this._clearReconnectState();
  }

  _beginReconnectWindow(reason) {
    if (this._closing || this.previewOnly || !this.roomCode) return;
    this.connected = false;
    if (!this._reconnecting) {
      this._reconnecting = true;
      this._reconnectStartedAt = nowMs();
      this._reconnectAttempts = 0;
      this._reconnectFailAfterFlight = false;
      this._reconnectDeadlineTimer = setTimeout(() => { this._onReconnectBudgetElapsed(); }, RECONNECT_BUDGET_MS);
      this._emit('onReconnecting', { reason: reason || 'CHANNEL_DROPPED', budgetMs: RECONNECT_BUDGET_MS });
    }
    this._scheduleReconnect(this._reconnectInFlight ? RECONNECT_RETRY_MS : 0);
  }

  _scheduleReconnect(delayMs) {
    if (this._closing || this.previewOnly || !this.roomCode) return;
    if (this.connected && !this._reconnecting) return;
    if (this._reconnectInFlight) { this._reconnectQueued = true; return; }
    this._stopReconnectRetry();
    const delay = Math.max(0, delayMs == null ? RECONNECT_RETRY_MS : delayMs);
    this._reconnectTimer = setTimeout(() => { this._attemptReconnect(); }, delay);
  }

  async _attemptReconnect() {
    if (this._closing || !this.roomCode || this.previewOnly) return;
    if (this._reconnectInFlight) return;
    if (this.connected && !this._reconnecting) return;
    const remaining = this._reconnecting ? this._remainingReconnectMs() : 0;
    if (this._reconnecting && remaining <= 0 && !this._reconnectInFlight) {
      await this._failReconnect();
      return;
    }
    this._reconnectInFlight = true;
    this._reconnectAttempts += 1;
    try {
      this.connected = false;
      const timeoutMs = this._reconnecting
        ? Math.max(400, Math.min(RECONNECT_SUBSCRIBE_TIMEOUT_MS, Math.max(400, remaining || RECONNECT_SUBSCRIBE_TIMEOUT_MS)))
        : RECONNECT_SUBSCRIBE_TIMEOUT_MS;
      await this._subscribe(this.roomCode, { timeoutMs, isReconnect: true });
      if (!this.connected) throw makeNetError('SUBSCRIBE_FAILED', 'CLOSED', 'SUBSCRIBE_FAILED');
      this._reconnectInFlight = false;
      this._reconnectQueued = false;
      if (this._reconnecting) this._finishReconnectSuccess();
    } catch (err) {
      this.connected = false;
      this._reconnectInFlight = false;
      if (this._closing) return;
      if (this._reconnectFailAfterFlight || (this._reconnecting && this._remainingReconnectMs() <= 0)) {
        await this._failReconnect();
        return;
      }
      const delay = this._reconnectQueued ? 0 : RECONNECT_RETRY_MS;
      this._reconnectQueued = false;
      this._scheduleReconnect(delay);
    }
  }

  _finishReconnectSuccess(fromSubscribe = false) {
    this._reconnectInFlight = false;
    const wasReconnecting = this._reconnecting;
    this._clearReconnectState();
    this.connected = true;
    this._bindConnectivityListeners();
    if (!this.isHost && this.mySlot < 0) this._startJoinRetry();
    else if (!this.isHost && this.mySlot >= 0) this._sendJoin();
    if (wasReconnecting || fromSubscribe === false) this._emit('onReconnect');
  }

  async _onReconnectBudgetElapsed() {
    if (this._closing || this.connected) return;
    if (this._reconnectInFlight) {
      this._reconnectFailAfterFlight = true;
      return;
    }
    await this._failReconnect();
  }

  async _failReconnect() {
    if (this._closing) return;
    if (this.connected) { this._clearReconnectState(); return; }
    const err = makeNetError('CHANNEL_DROPPED', 'RECONNECT_TIMEOUT', 'CHANNEL_DROPPED');
    this._clearReconnectState();
    this._emit('onError', err);
    await this.disconnect({ silent: false });
  }

  /** 測試用：模擬頻道／傳輸中斷，啟動 10 秒重連窗。 */
  simulateTransportDrop(reason = 'CLOSED') {
    this._beginReconnectWindow(reason);
  }

  _startJoinRetry() {
    this._stopJoinRetry();
    this._sendJoin();
    this._joinRetryTimer = setInterval(() => {
      if (this._closing || !this.connected || this.mySlot >= 0) {
        this._stopJoinRetry();
        return;
      }
      this._sendJoin();
    }, 750);
  }

  async createRoom(profile, handlers = {}) {
    await this.disconnect({ silent: true });
    this.handlers = handlers;
    this.isHost = true;
    this.mySlot = 0;
    this.roomCode = randomRoomCode();
    this.peerId = randomPeerId();
    this.localProfile = { ...profile, slot: 0, isHost: true, ready: true };
    this.remoteStates.clear();
    this.configured = isNetConfigured();
    this._closing = false;

    if (!this.configured) {
      this.previewOnly = true;
      this.connected = false;
      this._emit('onRoomReady', this.roomCode, { preview: true, configured: false });
      return { preview: true, configured: false, roomCode: this.roomCode };
    }

    try {
      await this._subscribe(this.roomCode);
      this._emit('onRoomReady', this.roomCode, { preview: false, configured: true });
      return { preview: false, configured: true, roomCode: this.roomCode };
    } catch (err) {
      this.connected = false;
      this._emit('onError', err);
      throw err;
    }
  }

  async joinRoom(code, profile, handlers = {}) {
    await this.disconnect({ silent: true });
    this.handlers = handlers;
    this.isHost = false;
    this.mySlot = -1;
    this.roomCode = String(code || '').trim();
    this.peerId = randomPeerId();
    this.localProfile = { ...profile, isHost: false, ready: true };
    this.remoteStates.clear();
    this.configured = isNetConfigured();
    this._closing = false;

    if (!/^\d{4}$/.test(this.roomCode)) {
      const err = makeNetError('INVALID_CODE', null, 'INVALID_CODE');
      this._emit('onError', err);
      throw err;
    }
    if (!this.configured) {
      this.previewOnly = true;
      this.connected = false;
      const err = makeNetError('NOT_CONFIGURED', null, 'NOT_CONFIGURED');
      this._emit('onError', err);
      throw err;
    }

    try {
      await this._subscribe(this.roomCode);
      this._startJoinRetry();
      return { preview: false, configured: true, roomCode: this.roomCode };
    } catch (err) {
      this.connected = false;
      this._emit('onError', err);
      throw err;
    }
  }

  assignJoinedSlot(slot) {
    this.mySlot = slot;
    if (this.localProfile) this.localProfile.slot = slot;
    this._stopJoinRetry();
    this._emit('onJoined', slot, this.roomCode);
  }

  send(payload) {
    if (!this.channel || !this.connected || this.previewOnly) return Promise.resolve(false);
    const msg = { ...payload, from: this.peerId, t: Date.now() };
    try {
      return this.channel.send({ type: 'broadcast', event: 'kart', payload: msg });
    } catch (_) {
      return Promise.resolve(false);
    }
  }

  // 20 Hz（每 50 ms）同步，用 setInterval 而唔只依賴 rAF，減少分頁節流影響
  startSyncLoop(getLocalState, getAiStates = null) {
    this.stopSyncLoop();
    this._getLocalState = getLocalState;
    this._getAiStates = getAiStates;
    const tick = () => {
      if (!this.isReady() || typeof this._getLocalState !== 'function') return;
      const state = this._getLocalState();
      if (state) this.send({ type: 'KART_STATE', ...state });
      if (this.isHost && typeof this._getAiStates === 'function') {
        const aiList = this._getAiStates() || [];
        for (const aiState of aiList) this.send({ type: 'KART_STATE', ...aiState });
      }
    };
    this.syncTimer = setInterval(tick, 50);
    tick();
  }

  stopSyncLoop() {
    if (this.syncTimer) { clearInterval(this.syncTimer); this.syncTimer = null; }
    if (this.aiSyncTimer) { clearInterval(this.aiSyncTimer); this.aiSyncTimer = null; }
  }

  async disconnect({ silent = false } = {}) {
    this._closing = true;
    this._stopJoinRetry();
    this._clearReconnectState();
    this._unbindConnectivityListeners();
    this.stopSyncLoop();
    this.connected = false;
    this.previewOnly = false;
    const channel = this.channel;
    const client = this.client;
    this.channel = null;
    if (channel && client) {
      try { await client.removeChannel(channel); } catch (_) {}
    }
    this.remoteStates.clear();
    if (!silent) this._emit('onDisconnect');
    this.handlers = silent ? this.handlers : {};
    this._closing = false;
  }
}

export { SUPABASE_URL, SUPABASE_ANON_KEY };
