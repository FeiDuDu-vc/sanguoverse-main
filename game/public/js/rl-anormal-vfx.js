/* Sanguoverse roguelike - runtime player for Anormal VFX Pix.
   The 15 official 2D templates were baked to horizontal PNG strips by
   vfx-studio/sdk/cli/vfx.mjs from the vendored MIT SDK. */
(function () {
  'use strict';
  var BASE = '/assets/vfx/anormal/';
  var manifest = null;
  var assets = new Map();
  var active = [];
  var raf = 0;
  var api = {
    name: 'Anormal VFX Pix',
    upstream: 'https://github.com/AlanUncommon/anormal-vfx-pix',
    status: 'loading',
    error: null,
    errors: 0,
    played: 0
  };
  window.RL_ANORMAL_VFX = api;

  function loadImg(url) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.decoding = 'async';
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('image failed: ' + url)); };
      img.src = url;
    });
  }

  function ensureEffect(name) {
    function load() {
      if (!manifest || !manifest[name]) throw new Error('unknown Anormal VFX effect: ' + name);
      if (!assets.has(name)) {
        assets.set(name, Promise.all([
          loadImg(BASE + name + '/front.png'),
          loadImg(BASE + name + '/back.png')
        ]).then(function (imgs) {
          return { meta: manifest[name], front: imgs[0], back: imgs[1] };
        }));
      }
      return assets.get(name);
    }
    if (manifest) return Promise.resolve().then(load);
    return api.ready.then(load);
  }

  function draw(fx, frame) {
    var m = fx.data.meta;
    var sx = frame * m.width;
    fx.ctx.clearRect(0, 0, m.width, m.height);
    fx.ctx.drawImage(fx.data.back, sx, 0, m.width, m.height, 0, 0, m.width, m.height);
    fx.ctx.drawImage(fx.data.front, sx, 0, m.width, m.height, 0, 0, m.width, m.height);
    fx.canvas.dataset.frame = String(frame);
  }

  function tick(now) {
    raf = 0;
    var alive = false;
    for (var i = active.length - 1; i >= 0; i--) {
      var fx = active[i];
      if (now < fx.start) { alive = true; continue; }
      if (fx.staticFrame != null) {
        if (now >= fx.expires) { fx.canvas.remove(); active.splice(i, 1); continue; }
        draw(fx, fx.staticFrame);
        alive = true;
        continue;
      }
      var frame = Math.floor((now - fx.start) / 1000 * fx.data.meta.fps);
      if (frame >= fx.data.meta.frames) { fx.canvas.remove(); active.splice(i, 1); continue; }
      draw(fx, frame);
      alive = true;
    }
    if (alive) raf = requestAnimationFrame(tick);
  }

  function schedule() { if (!raf) raf = requestAnimationFrame(tick); }

  async function play(name, opts) {
    opts = opts || {};
    try {
      var data = await ensureEffect(name);
      var m = data.meta;
      var w = Math.max(32, Number(opts.size) || (window.innerWidth <= 520 ? 148 : 250));
      var h = Math.round(w * m.height / m.width);
      var canvas = document.createElement('canvas');
      canvas.className = 'rl-anormal-vfx';
      canvas.dataset.effect = name;
      canvas.width = m.width;
      canvas.height = m.height;
      canvas.setAttribute('aria-hidden', 'true');
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      canvas.style.left = Math.round((Number(opts.x) || 0) - w / 2) + 'px';
      canvas.style.top = Math.round((Number(opts.y) || 0) - h / 2) + 'px';
      var ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      document.body.appendChild(canvas);
      var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      var staticFrame = reduce ? Math.max(0, Math.min(m.frames - 1, Math.round(m.frames * 0.35))) : null;
      var fx = {
        name: name, data: data, canvas: canvas, ctx: ctx,
        start: performance.now() + Math.max(0, Number(opts.delayMs) || 0),
        staticFrame: staticFrame, expires: 0
      };
      if (staticFrame != null) fx.expires = fx.start + 260;
      active.push(fx);
      api.played++;
      schedule();
      return fx;
    } catch (e) {
      api.errors++;
      console.warn('[Anormal VFX]', e);
      return null;
    }
  }

  function playAt(name, target, opts) {
    var el = typeof target === 'string' ? document.querySelector(target) : target;
    if (!el || !el.isConnected) return Promise.resolve(null);
    var r = el.getBoundingClientRect();
    return play(name, Object.assign({}, opts || {}, {
      x: r.left + r.width / 2,
      y: r.top + r.height / 2
    }));
  }

  function clear() {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    active.forEach(function (fx) { try { fx.canvas.remove(); } catch (e) {} });
    active.length = 0;
  }

  function init() {
    api.status = 'loading';
    return fetch(BASE + 'manifest.json')
      .then(function (r) { if (!r.ok) throw new Error('manifest HTTP ' + r.status); return r.json(); })
      .then(function (data) {
        manifest = data.effects || {};
        return Promise.all(Object.keys(manifest).map(function (name) {
          return ensureEffect(name).catch(function (e) { api.errors++; console.warn('[Anormal VFX]', e); });
        }));
      })
      .then(function () {
        api.status = 'ready';
        api.effectCount = Object.keys(manifest || {}).length;
        return api;
      })
      .catch(function (e) {
        api.status = 'error';
        api.error = String(e && e.message || e);
        console.warn('[Anormal VFX] init failed', e);
        return api;
      });
  }

  api.play = play;
  api.playAt = playAt;
  api.clear = clear;
  api.activeCount = function () { return active.length; };
  api.ready = init();
})();
