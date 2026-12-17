/**
 * PokiAdapter — camada de integração segura com o Poki SDK HTML5 (Seção 11 do Plano Técnico).
 * - Continua funcionando em modo fallback caso PokiSDK não esteja presente ou init falhe.
 * - Garante que eventos nunca sejam disparados duplicados ou durante anúncios.
 */

class PokiAdapterImpl {
  constructor() {
    this._sdk = null;
    this._initialized = false;
    this._loadingFinished = false;
    this._gameplayActive = false;
    this._inBreak = false;
    this._adBlocked = false;
    this._hooks = {
      onPauseForAd: null,
      onResumeAfterAd: null,
    };
  }

  setHooks({ onPauseForAd, onResumeAfterAd } = {}) {
    if (typeof onPauseForAd === 'function') this._hooks.onPauseForAd = onPauseForAd;
    if (typeof onResumeAfterAd === 'function') this._hooks.onResumeAfterAd = onResumeAfterAd;
  }

  get isAvailable() {
    return !!this._sdk;
  }

  get isAdBlocked() {
    return this._adBlocked;
  }

  get inBreak() {
    return this._inBreak;
  }

  async init() {
    if (this._initialized) return true;
    this._initialized = true;

    const sdk = typeof window !== 'undefined' ? window.PokiSDK : null;
    if (!sdk || typeof sdk.init !== 'function') {
      return false;
    }

    this._sdk = sdk;
    try {
      await sdk.init();
      return true;
    } catch (err) {
      this._adBlocked = true;
      console.warn('[PokiAdapter] PokiSDK.init() falhou ou adblock ativo; seguindo em fallback:', err);
      return false;
    }
  }

  gameLoadingFinished() {
    if (this._loadingFinished) return;
    this._loadingFinished = true;
    if (this._sdk && typeof this._sdk.gameLoadingFinished === 'function') {
      try {
        this._sdk.gameLoadingFinished();
      } catch (err) {
        console.warn('[PokiAdapter] gameLoadingFinished erro:', err);
      }
    }
  }

  gameplayStart() {
    if (this._inBreak || this._gameplayActive) return;
    this._gameplayActive = true;
    if (this._sdk && typeof this._sdk.gameplayStart === 'function') {
      try {
        this._sdk.gameplayStart();
      } catch (err) {
        console.warn('[PokiAdapter] gameplayStart erro:', err);
      }
    }
  }

  gameplayStop() {
    if (!this._gameplayActive) return;
    this._gameplayActive = false;
    if (this._sdk && typeof this._sdk.gameplayStop === 'function') {
      try {
        this._sdk.gameplayStop();
      } catch (err) {
        console.warn('[PokiAdapter] gameplayStop erro:', err);
      }
    }
  }

  async commercialBreak() {
    if (this._inBreak) return false;
    const wasPlaying = this._gameplayActive;
    if (wasPlaying) this.gameplayStop();
    if (!this._sdk || typeof this._sdk.commercialBreak !== 'function') {
      return false;
    }

    this._inBreak = true;
    try {
      if (this._hooks.onPauseForAd) this._hooks.onPauseForAd();
      await this._sdk.commercialBreak();
      return true;
    } catch (err) {
      console.warn('[PokiAdapter] commercialBreak erro:', err);
      return false;
    } finally {
      this._inBreak = false;
      if (this._hooks.onResumeAfterAd) this._hooks.onResumeAfterAd();
    }
  }

  async rewardedBreak() {
    if (this._inBreak) return false;
    const wasPlaying = this._gameplayActive;
    if (wasPlaying) this.gameplayStop();
    if (!this._sdk || typeof this._sdk.rewardedBreak !== 'function') {
      return false;
    }

    this._inBreak = true;
    try {
      if (this._hooks.onPauseForAd) this._hooks.onPauseForAd();
      const rewarded = await this._sdk.rewardedBreak();
      return !!rewarded;
    } catch (err) {
      console.warn('[PokiAdapter] rewardedBreak erro:', err);
      return false;
    } finally {
      this._inBreak = false;
      if (this._hooks.onResumeAfterAd) this._hooks.onResumeAfterAd();
    }
  }
}

export const PokiAdapter = new PokiAdapterImpl();
