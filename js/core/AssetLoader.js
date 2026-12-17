/**
 * AssetLoader — carregamento centralizado via manifesto (data/assets-manifest.json).
 * - Preload de assets críticos + carregamento progressivo em segundo plano.
 * - Tratamento de erro e fallback seguro sem quebrar o loop principal.
 */

import { EventBus, EVENTS } from './EventBus.js';

class AssetLoaderImpl {
  constructor() {
    this._manifest = null;
    this._byId = new Map();
    this._images = new Map();
    this._audioBuffers = new Map();
    this._jsonCache = new Map();
    this._failed = new Set();
    this._progressivePromise = null;
  }

  async loadManifest(url = 'data/assets-manifest.json') {
    if (this._manifest) return this._manifest;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Falha ao carregar manifesto ${url}: HTTP ${res.status}`);
    this._manifest = await res.json();
    for (const entry of this._manifest.assets) {
      this._byId.set(entry.id, entry);
      if (entry.type === 'image') {
        this._images.set(entry.id, new Image());
      }
    }
    return this._manifest;
  }

  getEntry(id) {
    return this._byId.get(id) || null;
  }

  getImage(id) {
    let img = this._images.get(id);
    if (!img) {
      img = new Image();
      this._images.set(id, img);
    }
    return img;
  }

  hasFailed(id) {
    return this._failed.has(id);
  }

  _loadImageEntry(entry) {
    const img = this.getImage(entry.id);
    if (img.complete && img.naturalWidth > 0) {
      return Promise.resolve(img);
    }
    return new Promise((resolve) => {
      const prevOnLoad = img.onload;
      const prevOnError = img.onerror;
      img.onload = (ev) => {
        this._failed.delete(entry.id);
        if (typeof prevOnLoad === 'function') prevOnLoad(ev);
        resolve(img);
      };
      img.onerror = (ev) => {
        this._failed.add(entry.id);
        console.warn(`[AssetLoader] Falha ao carregar imagem ${entry.id} (${entry.path})`);
        if (typeof prevOnError === 'function') prevOnError(ev);
        resolve(img);
      };
      img.src = entry.path;
    });
  }

  async _loadFontEntry(entry) {
    if (!document.fonts || !window.FontFace) return;
    try {
      const face = new FontFace('AixPixel', `url(${entry.path})`, { display: 'block' });
      const loaded = await face.load();
      document.fonts.add(loaded);
    } catch (err) {
      console.warn(`[AssetLoader] Falha ao pré-carregar fonte ${entry.id}:`, err);
    }
  }

  async loadJson(url) {
    if (this._jsonCache.has(url)) return this._jsonCache.get(url);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Falha ao carregar JSON ${url}: HTTP ${res.status}`);
    const data = await res.json();
    this._jsonCache.set(url, data);
    return data;
  }

  async loadAudioArrayBuffer(id) {
    if (this._audioBuffers.has(id)) return this._audioBuffers.get(id).slice(0);
    const entry = this._byId.get(id);
    if (!entry) return null;
    try {
      const res = await fetch(entry.path);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = await res.arrayBuffer();
      this._audioBuffers.set(id, buf);
      return buf.slice(0);
    } catch (err) {
      this._failed.add(id);
      console.warn(`[AssetLoader] Falha ao carregar áudio ${id} (${entry.path}):`, err);
      return null;
    }
  }

  async preload(onProgress) {
    await this.loadManifest();
    const preloadEntries = this._manifest.assets.filter((a) => a.priority === 'preload');
    const frameUrls = ['data/frames/aix-frames.json', 'data/frames/aiz-frames.json'];
    const total = preloadEntries.length + frameUrls.length;
    let done = 0;

    const tick = (label) => {
      done++;
      if (typeof onProgress === 'function') onProgress(done / Math.max(1, total), label);
    };

    const tasks = [];
    for (const entry of preloadEntries) {
      if (entry.type === 'image') {
        tasks.push(this._loadImageEntry(entry).then(() => tick(entry.id)));
      } else if (entry.type === 'font') {
        tasks.push(this._loadFontEntry(entry).then(() => tick(entry.id)));
      } else {
        tick(entry.id);
      }
    }
    for (const url of frameUrls) {
      tasks.push(this.loadJson(url).then(() => tick(url)));
    }
    await Promise.all(tasks);
  }

  loadProgressive() {
    if (this._progressivePromise) return this._progressivePromise;
    this._progressivePromise = (async () => {
      await this.loadManifest();
      const prog = this._manifest.assets.filter((a) => a.priority === 'progressive');
      const tasks = [];
      for (const entry of prog) {
        if (entry.type === 'image') {
          tasks.push(this._loadImageEntry(entry));
        } else if (entry.type === 'audio') {
          tasks.push(this.loadAudioArrayBuffer(entry.id));
        }
      }
      await Promise.all(tasks);
      EventBus.emit(EVENTS.ASSETS_PROGRESSIVE_READY, { count: prog.length });
    })();
    return this._progressivePromise;
  }
}

export const AssetLoader = new AssetLoaderImpl();
