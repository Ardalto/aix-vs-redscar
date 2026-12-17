/**
 * EventBus — pequeno barramento de eventos desacoplado (Seção 12 do Plano Técnico).
 * Evita dependências circulares entre combate, progressão, score, UI e plataforma.
 */

export const EVENTS = Object.freeze({
  RUN_STARTED: 'RUN_STARTED',
  ENEMY_DEFEATED: 'ENEMY_DEFEATED',
  BOSS_DEFEATED: 'BOSS_DEFEATED',
  SCORE_CHANGED: 'SCORE_CHANGED',
  XP_CHANGED: 'XP_CHANGED',
  PARTS_CHANGED: 'PARTS_CHANGED',
  UPGRADE_PURCHASED: 'UPGRADE_PURCHASED',
  PLAYER_HIT: 'PLAYER_HIT',
  GAME_PAUSED: 'GAME_PAUSED',
  GAME_RESUMED: 'GAME_RESUMED',
  RUN_FINISHED: 'RUN_FINISHED',
  ASSETS_PROGRESSIVE_READY: 'ASSETS_PROGRESSIVE_READY',
});

class EventBusImpl {
  constructor() {
    this._listeners = new Map();
  }

  on(event, handler) {
    if (!this._listeners.has(event)) {
      this._listeners.set(event, new Set());
    }
    this._listeners.get(event).add(handler);
    return () => this.off(event, handler);
  }

  off(event, handler) {
    const set = this._listeners.get(event);
    if (set) set.delete(handler);
  }

  emit(event, payload = {}) {
    const set = this._listeners.get(event);
    if (!set) return;
    for (const handler of [...set]) {
      try {
        handler(payload);
      } catch (err) {
        console.error(`[EventBus] Erro no listener de ${event}:`, err);
      }
    }
  }
}

export const EventBus = new EventBusImpl();
