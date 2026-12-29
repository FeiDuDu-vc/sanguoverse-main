/* 宏图远征 · 角色动作试演 / runtime actor animation player
 *
 * The six supplied sprite sheets are sliced by tools/hongtu-art/build_actor_animations.py
 * into normalised 420px-tall frames (manifest: /assets/hongtu/actors/animations.json).
 * This module plays them on canvases using a time-based rAF loop (not CSS durations,
 * which some desktop accessibility modes collapse to 0.001s).
 *
 * Public API: window.HTActorAnim = { scan(), play(id), ready(), manifest() }
 */
(function () {
  'use strict';
  const MANIFEST_URL = '/assets/hongtu/actors/animations.json';
  const STATE = { manifest: null, loading: null, error: null };
  const IMAGES = new Map();

  function loadImage(src) {
    if (!IMAGES.has(src)) {
      IMAGES.set(src, new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('actor frame failed: ' + src));
        img.src = src;
      }));
    }
    return IMAGES.get(src);
  }

  function ready() {
    if (STATE.manifest) return Promise.resolve(STATE.manifest);
    if (!STATE.loading) {
      STATE.loading = fetch(MANIFEST_URL, { cache: 'no-cache' })
        .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(m => { STATE.manifest = m; STATE.error = null; return m; })
        .catch(err => { STATE.error = String(err && err.message || err); return null; });
    }
    return STATE.loading;
  }

  class ActorPlayer {
    constructor(canvas, actor) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.actor = actor;
      this.clipName = '';
      this.frames = null;
      this.fps = 8;
      this.loop = true;
      this.index = -1;
      this.started = 0;
      this.token = 0;
      this.loading = false;
      this.raf = 0;
      this.closed = false;
      canvas.width = actor.frameWidth;
      canvas.height = actor.frameHeight;
      canvas.style.aspectRatio = actor.frameWidth + ' / ' + actor.frameHeight;
      this.drawTick = this.drawTick.bind(this);
      this.useClip('idle');
    }

    useClip(name) {
      const clip = this.actor.clips[name];
      if (!clip) return Promise.resolve(false);
      const token = ++this.token;
      this.loading = true;
      this.clipName = name;
      this.canvas.dataset.htClip = name;
      this.canvas.setAttribute('aria-label', this.actor.name + (name === 'attack' ? ' 攻击动画' : ' 待机动画'));
      const card = this.canvas.closest('.ht-actor-card');
      if (card) card.classList.toggle('is-attacking', name === 'attack');
      return Promise.all(clip.frames.map(f => loadImage(f.src))).then(imgs => {
        if (token !== this.token || !this.canvas.isConnected) return false;
        this.frames = imgs;
        this.fps = clip.fps || 8;
        this.loop = !!clip.loop;
        this.index = -1;
        this.started = performance.now();
        this.loading = false;
        if (!this.raf) this.raf = requestAnimationFrame(this.drawTick);
        return true;
      }).catch(err => {
        if (token === this.token) this.loading = false;
        if (window.console && console.warn) console.warn('HTActorAnim', err);
        return false;
      });
    }

    playAttack() {
      this.useClip('attack');
    }

    drawTick(now) {
      if (!this.canvas.isConnected) { this.closed = true; this.raf = 0; return; }
      if (this.frames && this.frames.length) {
        const elapsed = Math.max(0, now - this.started);
        if (this.clipName === 'attack' && !this.loop && elapsed >= (1000 / this.fps) * this.frames.length) {
          this.useClip('idle');
        } else {
          const i = Math.floor(elapsed / (1000 / this.fps)) % this.frames.length;
          if (i !== this.index) {
            this.index = i;
            this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
            this.ctx.imageSmoothingEnabled = true;
            this.ctx.imageSmoothingQuality = 'high';
            this.ctx.drawImage(this.frames[i], 0, 0);
          }
        }
      }
      const bob = this.clipName === 'idle' && typeof this.actor.clips.idle.bobPx === 'number'
        ? Math.sin(now / 1000 * Math.PI * 2 / 1.8) * this.actor.clips.idle.bobPx : 0;
      this.canvas.style.transform = bob ? 'translateY(' + bob.toFixed(2) + 'px)' : '';
      this.raf = requestAnimationFrame(this.drawTick);
    }
  }

  // Fetches the manifest, mounts every uninitialised canvas under root, and binds
  // the attack buttons inside the freshly-rendered gallery fragment.
  function scan(root) {
    const scope = root || document;
    return ready().then(manifest => {
      if (!manifest) return 0;
      const byId = {};
      manifest.actors.forEach(a => { byId[a.id] = a; });
      let made = 0;
      scope.querySelectorAll('canvas[data-ht-actor]').forEach(canvas => {
        if (canvas.__htActorPlayer) return;
        const actor = byId[canvas.dataset.htActor];
        if (!actor) return;
        canvas.__htActorPlayer = new ActorPlayer(canvas, actor);
        made++;
      });
      const grid = scope.querySelector ? scope.querySelector('.ht-actor-grid') : null;
      if (grid && !grid.dataset.bound) {
        grid.dataset.bound = '1';
        grid.addEventListener('click', ev => {
          const b = ev.target.closest && ev.target.closest('[data-actor-attack]');
          if (b) play(b.dataset.actorAttack);
        });
      }
      return made;
    });
  }

  function play(id) {
    const safe = window.CSS && CSS.escape ? CSS.escape(id) : String(id).replace(/"/g, '');
    document.querySelectorAll('canvas[data-ht-actor="' + safe + '"]').forEach(c => {
      if (c.__htActorPlayer) c.__htActorPlayer.playAttack();
    });
  }

  function playAll() {
    document.querySelectorAll('canvas[data-ht-actor]').forEach(c => {
      if (c.__htActorPlayer) c.__htActorPlayer.playAttack();
    });
  }

  window.HTActorAnim = {
    scan: scan,
    play: play,
    playAll: playAll,
    ready: ready,
    manifest: () => STATE.manifest,
    status: () => ({ actors: STATE.manifest ? STATE.manifest.actors.length : 0, error: STATE.error, frames: IMAGES.size }),
  };
})();
