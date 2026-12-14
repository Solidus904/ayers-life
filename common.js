/* Ayers Life — shared helpers: element builder, API queue, dialogs, dates, photos, app shell. */
(function () {
  'use strict';
  const App = window.App = window.App || {};
  App.version = '20261208';
  App.tabs = [];
  App.state = { settings: null, me: null, today: null };

  /* ---------- storage (remembered per device) ---------- */
  const LS = App.LS = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { } }
  };

  /* ---------- element builder ---------- */
  function add(el, kids) {
    kids.flat(Infinity).forEach(k => {
      if (k === null || k === undefined || k === false) return;
      el.append(k.nodeType ? k : document.createTextNode(String(k)));
    });
  }
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) for (const k in props) {
      const v = props[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    add(el, kids);
    return el;
  }
  App.h = h;
  App.fill = (el, ...kids) => { el.textContent = ''; add(el, kids); return el; };
  /**
   * A form field. Only real form controls go inside a <label>: on iPhone Safari, a tap on a button
   * inside a <label> is forwarded to the label's first button, which made the "Who is it for?" chips stick.
   */
  App.field = (label, input, hint) => {
    const ctl = input && input.nodeType === 1 && /^(INPUT|SELECT|TEXTAREA)$/.test(input.tagName);
    return h(ctl ? 'label' : 'div', { class: 'field' }, h('span', { class: 'field-label' }, label), input, hint ? h('span', { class: 'hint' }, hint) : null);
  };
  /** Small crisp icons drawn as SVG, so they sit dead-center (text "+" glyphs sit low on iPhone). */
  App.icon = (name, size) => {
    const paths = { plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', check: 'M5 12.5l4.5 4.5L19 7.5', x: 'M6 6l12 12M18 6L6 18', chev: 'M9 6l6 6-6 6', back: 'M15 6l-6 6 6 6' };
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size || 22); s.setAttribute('height', size || 22);
    s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'svg-icon');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', paths[name] || ''); p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor');
    p.setAttribute('stroke-width', name === 'plus' || name === 'minus' ? '2.6' : '2.4'); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round');
    s.append(p);
    return s;
  };
  App.money = n => '$' + (Number(n) || 0).toFixed(2);
  App.esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  /* ---------- API (one queue, so quick taps save in order) ---------- */
  class ApiError extends Error { }
  App.ApiError = ApiError;
  let chain = Promise.resolve();
  App.api = function (action, data) {
    const body = Object.assign({}, data || {}, { action, pw: LS.get('al_pw') || '', me: LS.get('al_me') || '' });
    const p = chain.then(() => fetch(window.CONFIG.scriptUrl, { method: 'POST', body: JSON.stringify(body) }))
      .then(r => r.json(), () => { throw new ApiError("Couldn't reach the app. Check your connection and try again."); })
      .then(res => {
        if (res.error === 'auth') {
          const e = new ApiError('Wrong password. Please try again.'); e.code = 'auth';
          if (action !== 'login') App.signOut(true);
          throw e;
        }
        if (res.error === 'who') { LS.del('al_me'); setTimeout(App.boot, 0); throw new ApiError('Please choose who you are.'); }
        if (res.error === 'no_password') throw new ApiError('The app password has not been set yet (Sheet → Ayers Life → 2).');
        if (res.error === 'server') throw new ApiError('Something went wrong on the server: ' + (res.message || ''));
        if (res.error && res.error !== 'conflict') throw new ApiError(res.error);
        return res;
      });
    chain = p.catch(() => { });
    return p;
  };

  /* ---------- toast, bottom sheet, confirm ---------- */
  App.toast = function (msg, kind) {
    const t = h('div', { class: 'toast' + (kind ? ' ' + kind : '') }, msg);
    document.body.append(t);
    requestAnimationFrame(() => t.classList.add('show'));
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, kind === 'error' ? 5000 : 2600);
  };
  App.fail = e => App.toast((e && e.message) || String(e), 'error');

  App.sheet = function (title, body, opts) {
    opts = opts || {};
    const close = () => { wrap.classList.remove('show'); document.body.classList.remove('noscroll'); setTimeout(() => wrap.remove(), 250); if (opts.onClose) opts.onClose(); };
    const panel = h('div', { class: 'sheet' + (opts.full ? ' full' : '') },
      h('div', { class: 'sheet-head' }, h('div', { class: 'sheet-title' }, title), h('button', { class: 'icon-btn', 'aria-label': 'Close', onclick: close }, '✕')),
      h('div', { class: 'sheet-body' }, body),
      opts.actions ? h('div', { class: 'sheet-actions' }, opts.actions) : null);
    const wrap = h('div', { class: 'sheet-wrap', onclick: e => { if (e.target === wrap) close(); } }, panel);
    document.body.append(wrap);
    document.body.classList.add('noscroll');
    requestAnimationFrame(() => wrap.classList.add('show'));
    return close;
  };

  App.confirm = function (text, okLabel, danger) {
    return new Promise(resolve => {
      let done = false;
      const finish = v => { if (done) return; done = true; resolve(v); close(); };
      const close = App.sheet('Are you sure?', h('p', { class: 'confirm-text' }, text), {
        actions: [h('button', { class: 'btn', onclick: () => finish(false) }, 'Cancel'),
          h('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), onclick: () => finish(true) }, okLabel || 'OK')],
        onClose: () => { if (!done) { done = true; resolve(false); } }
      });
    });
  };

  /* ---------- dates (all as 'yyyy-mm-dd' strings, Eastern time) ---------- */
  const TZ = 'America/New_York';
  const parse = ymd => ymd.split('-').map(Number);
  const utc = ymd => { const p = parse(ymd); return new Date(Date.UTC(p[0], p[1] - 1, p[2])); };
  const D = App.D = {
    today() { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); },
    nowStamp() {
      const p = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date());
      const g = t => p.find(x => x.type === t).value;
      return `${g('year')}-${g('month')}-${g('day')} ${g('hour')}:${g('minute')}`;
    },
    add(ymd, n) { const p = parse(ymd); return new Date(Date.UTC(p[0], p[1] - 1, p[2] + n)).toISOString().slice(0, 10); },
    addMonths(ymd, n) { const p = parse(ymd); return new Date(Date.UTC(p[0], p[1] - 1 + n, 1)).toISOString().slice(0, 10); },
    diff(a, b) { return Math.round((utc(b) - utc(a)) / 86400000); },
    dow(ymd) { return utc(ymd).getUTCDay(); },
    daysIn(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); },
    monthStart(ymd) { return ymd.slice(0, 8) + '01'; },
    weekStart(ymd, ws) { return D.add(ymd, -((D.dow(ymd) - ws + 7) % 7)); },
    fmt(ymd, opts) { return utc(ymd).toLocaleDateString('en-US', Object.assign({ timeZone: 'UTC' }, opts || { weekday: 'short', month: 'short', day: 'numeric' })); },
    t12(hm) { if (!hm) return ''; const [H, M] = hm.split(':').map(Number); return ((H + 11) % 12 + 1) + (M ? ':' + String(M).padStart(2, '0') : '') + (H < 12 ? ' AM' : ' PM'); },
    ago(stamp) {
      const toMs = s => Date.parse(s.replace(' ', 'T') + ':00Z');
      const mins = Math.round((toMs(D.nowStamp()) - toMs(stamp)) / 60000);
      if (isNaN(mins)) return '';
      if (mins < 1) return 'just now';
      if (mins < 60) return mins + ' min ago';
      if (mins < 60 * 24) return Math.round(mins / 60) + ' hr ago';
      const days = Math.round(mins / 1440);
      if (days === 1) return 'yesterday';
      if (days < 7) return days + ' days ago';
      return D.fmt(stamp.slice(0, 10), { month: 'short', day: 'numeric' });
    }
  };

  /* ---------- people & goals ---------- */
  App.people = () => App.state.settings.people;
  App.users = () => App.state.settings.people.filter(p => p.user);
  App.person = id => App.state.settings.people.find(p => p.id === id);
  App.nameOf = id => id === 'all' ? App.state.settings.everyone.name : ((App.person(id) || {}).name || '');
  App.colorOf = id => id === 'all' ? App.state.settings.everyone.color : ((App.person(id) || {}).color || '#64748b');
  App.other = () => App.users().find(p => p.id !== App.state.me);
  App.goalAt = function (person, metric, date) {
    const list = App.state.settings.fitness.goals.filter(g => g.person === person && g.metric === metric);
    if (!list.length) return null;
    let cur = list[0];
    list.forEach(g => { if (g.from <= date) cur = g; });
    return cur.value;
  };
  App.fmtNum = n => Number(n).toLocaleString('en-US');
  /** Readable text color (deep green or cream) on top of a person's color. */
  App.textOn = hex => {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return '#F4EFE1';
    const n = parseInt(m[1], 16), lin = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    const L = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
    return L > 0.28 ? '#102E2D' : '#F4EFE1';
  };

  /* ---------- photos ---------- */
  App.resizePhoto = function (file, max) {
    max = max || 1600;
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', 0.85).split(',')[1]);
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That photo couldn't be opened.")); };
      img.src = url;
    });
  };
  App.uploadPhoto = file => App.resizePhoto(file).then(data => App.api('upload', { data, mime: 'image/jpeg' })).then(r => r.id);

  const imgCache = {};
  App.photo = function (id, cls) {
    const img = h('img', { class: cls || '', alt: 'Screenshot', loading: 'lazy' });
    if (imgCache[id]) { img.src = imgCache[id]; return img; }
    const tries = [
      `https://lh3.googleusercontent.com/d/${id}=w1200`,
      `https://drive.google.com/thumbnail?id=${id}&sz=w1200`
    ];
    let i = 0;
    const next = () => {
      if (i < tries.length) { img.src = tries[i++]; return; }
      img.onerror = null;
      fetch(window.CONFIG.scriptUrl + '?action=image&id=' + encodeURIComponent(id)).then(r => r.json()).then(r => {
        if (r.ok) { imgCache[id] = 'data:' + r.mime + ';base64,' + r.data; img.src = imgCache[id]; }
      }).catch(() => { });
    };
    img.onerror = next;
    img.onload = () => { if (img.src.indexOf('data:') !== 0) imgCache[id] = img.src; };
    next();
    return img;
  };
  App.viewPhoto = id => App.sheet('Screenshot', h('div', { class: 'photo-full' }, App.photo(id)), { full: true });

  /* ---------- app shell ---------- */
  App.register = tab => App.tabs.push(tab);
  const $ = id => document.getElementById(id);
  let current = null, lastShown = {};

  App.signOut = function (keepWho) {
    LS.del('al_pw');
    if (!keepWho) LS.del('al_me');
    App.boot();
  };

  App.boot = function () {
    const view = $('view');
    $('tabs').hidden = true; $('who-chip').hidden = true; $('gear').hidden = true;
    if (!window.CONFIG || !/^https:\/\/script\.google\.com\//.test(window.CONFIG.scriptUrl || '')) {
      App.fill(view, h('div', { class: 'center-card' }, h('h2', null, 'Almost there'),
        h('p', null, 'Paste the Apps Script web app address into config.js (see SETUP.md, step 4).')));
      return;
    }
    if (!LS.get('al_pw')) return loginScreen();
    if (!LS.get('al_me')) return whoScreen();
    App.start();
  };

  function loginScreen(err) {
    const pw = h('input', { type: 'password', class: 'input', placeholder: 'Household password', autocomplete: 'current-password' });
    const msg = h('div', { class: 'form-error' }, err || '');
    const go = () => {
      if (!pw.value) return;
      LS.set('al_pw', pw.value);
      btn.disabled = true; btn.textContent = 'Checking…';
      App.api('login').then(r => { App.state.settings = r.settings; LS.get('al_me') ? App.start() : whoScreen(); })
        .catch(e => { LS.del('al_pw'); btn.disabled = false; btn.textContent = 'Sign in'; msg.textContent = e.message; });
    };
    const btn = h('button', { class: 'btn primary wide', onclick: go }, 'Sign in');
    pw.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    App.fill($('view'), h('div', { class: 'center-card' },
      h('div', { class: 'logo-big' }, h('img', { src: 'icon-192.png', alt: '' })),
      h('h2', null, 'Welcome'), h('p', { class: 'muted' }, 'Type the household password once. This phone will remember it.'),
      pw, btn, msg));
    pw.focus();
  }

  function whoScreen() {
    const show = s => {
      App.state.settings = s;
      App.fill($('view'), h('div', { class: 'center-card' },
        h('h2', null, 'Who is using this phone?'),
        h('div', { class: 'who-list' }, s.people.filter(p => p.user).map(p =>
          h('button', { class: 'who-btn', style: { borderColor: p.color }, onclick: () => { LS.set('al_me', p.id); App.start(); } },
            h('span', { class: 'dot big', style: { background: p.color } }), p.name))),
        h('p', { class: 'muted small' }, 'Names and colors can be changed later in ⚙ Settings.')));
    };
    if (App.state.settings) show(App.state.settings);
    else App.api('login').then(r => show(r.settings)).catch(App.fail);
  }

  App.start = function () {
    App.state.me = LS.get('al_me');
    App.fill($('view'), h('div', { class: 'loading' }, 'Loading…'));
    App.api('login').then(r => {
      App.state.settings = r.settings; App.state.today = r.today;
      if (!App.person(App.state.me)) { LS.del('al_me'); return whoScreen(); }
      // Remember this app's own address so emails can link back to it.
      const here = location.origin + location.pathname.replace(/[^/]*$/, '');
      if (!r.settings.appUrl && /^https:/.test(here)) App.api('settingsSave', { version: r.settings.version, settings: { appUrl: here } }).then(x => { if (x.ok) App.state.settings = x.settings; }).catch(() => { });
      buildShell();
      App.show(LS.get('al_tab') || App.tabs[0].id);
    }).catch(e => {
      if (e.code === 'auth') { LS.del('al_pw'); return loginScreen('The password has changed. Please sign in again.'); }
      App.fill($('view'), h('div', { class: 'center-card' }, h('p', null, e.message), h('button', { class: 'btn', onclick: App.boot }, 'Try again')));
    });
  };

  function buildShell() {
    const s = App.state.settings, me = App.person(App.state.me);
    document.title = s.appName;
    $('app-title').textContent = s.appName;
    const chip = $('who-chip');
    App.fill(chip, h('span', { class: 'dot', style: { background: me.color } }), me.name);
    chip.hidden = false; $('gear').hidden = false;
    App.fill($('tabs'), App.tabs.filter(t => t.nav !== false).map(t =>
      h('button', { class: 'tab', 'data-tab': t.id, onclick: () => App.show(t.id) },
        h('span', { class: 'tab-icon' }, t.img ? h('img', { src: t.img + '?v=' + App.version, alt: '' }) : t.icon), h('span', null, t.label), h('span', { class: 'badge', hidden: true }))));
    $('tabs').hidden = false;
  }
  App.refreshShell = buildShell;

  App.show = function (id) {
    const tab = App.tabs.find(t => t.id === id) || App.tabs[0];
    if (tab.nav !== false) LS.set('al_tab', tab.id);
    current = tab;
    document.querySelectorAll('#tabs .tab').forEach(b => b.classList.toggle('on', b.dataset.tab === tab.id));
    const view = $('view');
    if (!tab.el) { tab.el = h('div', { class: 'tab-view' }); tab.mount(tab.el); }
    App.fill(view, tab.el);
    window.scrollTo(0, 0);
    if (tab.show) tab.show();
    lastShown[tab.id] = Date.now();
  };

  App.setBadge = function (id, n) {
    const b = document.querySelector(`#tabs .tab[data-tab="${id}"] .badge`);
    if (!b) return;
    b.hidden = !n; b.textContent = n > 9 ? '9+' : String(n || '');
  };

  // Coming back to the app after a minute refreshes the current tab.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !current || !current.show) return;
    if (Date.now() - (lastShown[current.id] || 0) > 60000) { lastShown[current.id] = Date.now(); current.show(); }
  });

  // A stuck "Loading…" becomes a readable error.
  window.addEventListener('error', e => {
    const v = $('view');
    if (v && v.querySelector('.loading')) App.fill(v, h('div', { class: 'center-card' }, h('h2', null, 'Something broke'), h('p', { class: 'small' }, String(e.message || e)), h('button', { class: 'btn', onclick: () => location.reload() }, 'Reload')));
  });

  document.addEventListener('DOMContentLoaded', () => {
    if (window.EXPECT_VERSION && window.EXPECT_VERSION !== App.version) {
      App.fill($('view'), h('div', { class: 'center-card' }, h('h2', null, 'Out-of-date file'),
        h('p', null, 'This page loaded an old copy of common.js. Close the app fully and open it again. If that does not help, check that every file from the latest update was uploaded.')));
      return;
    }
    $('gear').addEventListener('click', () => App.show('settings'));
    $('app-name').addEventListener('click', () => App.show(LS.get('al_tab') || App.tabs[0].id));
    App.boot();
  });
})();
