/* Ayers Life — Supplements tab: daily checklist by time of day, partner status + nudge, stack with countdown and cost. */
(function () {
  'use strict';
  const { h, fill, D } = App;
  const st = { supps: [], log: [], purchases: [], nudged: false, loaded: false, date: null, view: 'mine', now: '' };
  let root;
  const FORMS = [['capsule', 'Capsule'], ['tablet', 'Tablet'], ['softgel', 'Softgel'], ['gummy', 'Gummy'], ['scoop', 'Scoop'], ['ml', 'mL'], ['drop', 'Drop'], ['packet', 'Packet'], ['other', 'Other']];
  const PRESETS = [['07:00', 'Morning'], ['12:00', 'Midday'], ['18:00', 'Evening'], ['21:30', 'Bedtime']];

  /* ---------- helpers (also used by Groceries) ---------- */
  const S = App.Supp = {
    perDay: x => x.dose * x.times.length,
    daysLeft: x => S.perDay(x) > 0 ? x.remaining / S.perDay(x) : Infinity,
    runOut: x => D.add(D.today(), Math.floor(S.daysLeft(x))),
    costPerDay: x => x.perContainer > 0 ? x.price / x.perContainer * S.perDay(x) : 0,
    /** Supplements that will run out before `date` (so they belong on that shopping trip). */
    due: (supps, date) => supps.filter(x => x.active && S.runOut(x) < date),
    label: t => { const H = Number(t.slice(0, 2)); return H < 11 ? 'Morning' : H < 15 ? 'Midday' : H < 18 ? 'Afternoon' : H < 21 ? 'Evening' : 'Bedtime'; },
    unit: (x, n) => { const f = (FORMS.find(f => f[0] === x.form) || [0, x.form])[1].toLowerCase(); return f === 'ml' ? 'mL' : f + (n === 1 ? '' : 's'); }
  };
  App.suppLoad = () => App.api('suppLoad').then(r => { st.supps = r.supps; st.log = r.log; st.purchases = r.purchases; st.nudged = r.nudged; st.now = r.now; st.loaded = true; return r; });

  const taken = (date, p, id, t) => st.log.some(l => l.date === date && l.person === p && l.id === id && l.time === t);
  const mine = p => st.supps.filter(x => x.person === p && x.active);
  function groups(p) {
    const by = {};
    mine(p).forEach(x => x.times.forEach(t => (by[t] = by[t] || []).push(x)));
    return Object.keys(by).sort().map(t => ({ time: t, list: by[t] }));
  }
  const nowHm = () => D.nowStamp().slice(11);
  const late = (date, t, grace) => date < D.today() || (date === D.today() && nowHm() >= addMin(t, grace || 0));
  function addMin(hm, n) { const [H, M] = hm.split(':').map(Number); const v = Math.min(1439, H * 60 + M + n); return String(Math.floor(v / 60)).padStart(2, '0') + ':' + String(v % 60).padStart(2, '0'); }

  function load() {
    return App.suppLoad().then(render).catch(e => { if (!st.loaded) fill(root, h('div', { class: 'center-card' }, h('p', null, e.message), h('button', { class: 'btn', onclick: load }, 'Try again'))); else App.fail(e); });
  }

  /* ---------- rendering ---------- */
  function render() {
    if (!root || !st.loaded) return;
    fill(root, today(), partner(), stack(), costs(),
      h('button', { class: 'fab', 'aria-label': 'Add supplement', onclick: () => editor({ person: st.view === 'mine' ? App.state.me : App.other().id }) }, App.icon('plus', 28)));
  }

  function today() {
    const me = App.state.me, date = st.date, isToday = date === D.today();
    const gs = groups(me);
    const nav = h('div', { class: 'date-nav' },
      h('button', { class: 'icon-btn', 'aria-label': 'Previous day', onclick: () => { st.date = D.add(st.date, -1); render(); } }, '‹'),
      h('div', { class: 'date-label' }, isToday ? 'Today' : st.date === D.add(D.today(), -1) ? 'Yesterday' : D.fmt(date, { weekday: 'long' }), h('span', { class: 'muted small' }, D.fmt(date, { month: 'short', day: 'numeric' }))),
      h('button', { class: 'icon-btn', 'aria-label': 'Next day', disabled: isToday, onclick: () => { st.date = D.add(st.date, 1); render(); } }, '›'));
    if (!gs.length) return h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h3', null, 'My supplements'), nav),
      h('div', { class: 'empty' }, 'No supplements yet. Tap ', h('b', null, '+'), ' to add the first one in your stack.'));
    const done = gs.reduce((n, g) => n + g.list.filter(x => taken(date, me, x.id, g.time)).length, 0);
    const total = gs.reduce((n, g) => n + g.list.length, 0);
    return h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h3', null, 'My supplements'), nav),
      h('div', { class: 'progress', style: { margin: '2px 0 10px' } }, h('div', { style: { width: Math.round(100 * done / total) + '%', background: 'var(--teal)' } })),
      gs.map(g => {
        const all = g.list.every(x => taken(date, me, x.id, g.time));
        const due = !all && late(date, g.time);
        return h('div', { class: 'sup-group' + (all ? ' all' : due ? ' due' : '') },
          h('div', { class: 'sup-group-head' },
            h('div', null, h('b', null, D.t12(g.time)), h('span', { class: 'muted' }, ' · ' + S.label(g.time)), due ? h('span', { class: 'pill warn' }, 'Due') : null),
            all ? h('span', { class: 'small good' }, 'All taken ✓') : h('button', { class: 'btn small', onclick: () => takeAll(g) }, 'Take all')),
          g.list.map(x => {
            const on = taken(date, me, x.id, g.time);
            return h('button', { class: 'sup-row' + (on ? ' on' : ''), onclick: () => take(x, g.time, !on) },
              h('span', { class: 'check' }, on ? App.icon('check', 18) : null),
              h('span', { class: 'sup-name' }, x.name, x.withFood ? h('span', { class: 'muted small' }, ' · with food') : null),
              h('span', { class: 'muted small nowrap' }, x.dose + ' ' + S.unit(x, x.dose)));
          }));
      }));
  }

  function partner() {
    const o = App.other(), date = D.today();
    const gs = groups(o.id);
    if (!gs.length) return null;
    const missed = [];
    const rows = gs.map(g => {
      const all = g.list.every(x => taken(date, o.id, x.id, g.time));
      const isLate = !all && late(date, g.time, 30);
      if (isLate) missed.push(S.label(g.time).toLowerCase() + ' supplements');
      return h('div', { class: 'p-row' }, h('span', null, D.t12(g.time) + ' · ' + S.label(g.time)),
        all ? h('span', { class: 'good small' }, 'Taken ✓') : isLate ? h('span', { class: 'bad small' }, 'Not logged yet') : h('span', { class: 'muted small' }, 'Later today'));
    });
    return h('section', { class: 'card', style: { borderTop: '4px solid ' + o.color } },
      h('div', { class: 'card-head' }, h('h3', null, o.name + ' today'),
        missed.length ? h('button', { class: 'btn small', disabled: st.nudged, onclick: () => nudge(o, missed) }, st.nudged ? 'Nudged 👋' : '👋 Nudge') : null),
      missed.length ? h('p', { class: 'small bad', style: { margin: '0 0 6px' } }, o.name + " hasn't logged " + joinAnd(missed) + ' yet.') : null,
      rows);
  }
  const joinAnd = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];

  function stack() {
    const p = st.view === 'mine' ? App.state.me : App.other().id;
    const list = st.supps.filter(x => x.person === p).sort((a, b) => S.daysLeft(a) - S.daysLeft(b));
    return h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h3', null, 'Stack'),
        h('div', { class: 'seg' },
          h('button', { class: st.view === 'mine' ? 'on' : '', onclick: () => { st.view = 'mine'; render(); } }, 'Mine'),
          h('button', { class: st.view === 'other' ? 'on' : '', onclick: () => { st.view = 'other'; render(); } }, App.other().name + "'s"))),
      list.length ? h('div', { class: 'sup-list' }, list.map(x => {
        const dl = S.daysLeft(x), low = dl <= x.refillAt;
        const pct = Math.max(0, Math.min(100, Math.round(100 * x.remaining / x.perContainer)));
        return h('button', { class: 'sup-card' + (x.active ? '' : ' paused'), onclick: () => details(x) },
          h('div', { class: 'row', style: { justifyContent: 'space-between', gap: '8px' } },
            h('div', { style: { minWidth: 0 } }, h('div', { class: 'sup-title' }, x.name), h('div', { class: 'muted small' }, [x.brand, x.dose + ' ' + S.unit(x, x.dose) + ' × ' + x.times.length + '/day', x.times.map(D.t12).join(', ')].filter(Boolean).join(' · '))),
            h('div', { class: 'sup-left' + (low ? ' low' : '') }, h('b', null, fmtN(x.remaining)), h('span', { class: 'small' }, ' left'))),
          h('div', { class: 'progress' }, h('div', { style: { width: pct + '%', background: low ? 'var(--bad)' : 'var(--gold)' } })),
          h('div', { class: 'row small', style: { justifyContent: 'space-between' } },
            h('span', { class: low ? 'bad' : 'muted' }, !x.active ? 'Paused' : isFinite(dl) ? (low ? 'Restock soon · ' : '') + Math.floor(dl) + (Math.floor(dl) === 1 ? ' day' : ' days') + ' · runs out ' + D.fmt(S.runOut(x), { month: 'short', day: 'numeric' }) : ''),
            h('span', { class: 'muted' }, App.money(S.costPerDay(x) * 30.4) + '/mo')));
      })) : h('div', { class: 'empty' }, 'Nothing in this stack yet.'));
  }
  const fmtN = n => Math.round(n * 100) / 100;

  function costs() {
    const users = App.users();
    const month = p => st.supps.filter(x => x.person === p && x.active).reduce((t, x) => t + S.costPerDay(x) * 30.4, 0);
    const since = D.add(D.today(), -30);
    const spent = st.purchases.filter(x => x.date >= since).reduce((t, x) => t + x.price, 0);
    if (!st.supps.length) return null;
    return h('section', { class: 'card' }, h('h3', null, 'Cost'),
      h('div', { class: 'cost-grid' },
        users.map(p => h('div', { class: 'stat' }, h('div', { class: 'stat-label' }, p.name), h('div', { class: 'stat-big' }, App.money(month(p.id))), h('div', { class: 'muted small' }, 'per month'))),
        h('div', { class: 'stat' }, h('div', { class: 'stat-label' }, 'Household'), h('div', { class: 'stat-big' }, App.money(users.reduce((t, p) => t + month(p.id), 0))), h('div', { class: 'muted small' }, 'per month'))),
      h('p', { class: 'hint' }, 'Spent on restocks in the last 30 days: ' + App.money(spent) + '. Monthly cost = price per container ÷ servings in it × daily servings × 30.4.'));
  }

  /* ---------- actions ---------- */
  function take(x, time, on) {
    const date = st.date;
    if (on) st.log.push({ date, person: x.person, id: x.id, time }); else st.log = st.log.filter(l => !(l.date === date && l.id === x.id && l.time === time));
    render();
    return App.api('suppTake', { id: x.id, date, time, taken: on }).then(r => { Object.assign(x, r.supp); render(); })
      .catch(e => { App.fail(e); load(); });
  }
  function takeAll(g) {
    g.list.filter(x => !taken(st.date, App.state.me, x.id, g.time)).reduce((p, x) => p.then(() => take(x, g.time, true)), Promise.resolve());
  }
  function nudge(o, missed) {
    const msg = h('input', { class: 'input', placeholder: 'Add a message (optional)', maxlength: 200 });
    let close;
    const send = h('button', { class: 'btn primary', onclick: () => {
      send.disabled = true;
      App.api('suppNudge', { what: 'your ' + joinAnd(missed), message: msg.value.trim() }).then(r => {
        st.nudged = true; close(); render(); App.toast(r.emailed ? 'Nudge sent to ' + o.name + ' 👋' : 'Nudge recorded. Add ' + o.name + "'s email in Settings so it reaches her.");
      }).catch(e => { send.disabled = false; App.fail(e); });
    } }, 'Send nudge');
    close = App.sheet('Nudge ' + o.name, h('div', { class: 'form' }, h('p', { class: 'muted' }, o.name + ' gets an email saying she hasn\'t logged ' + joinAnd(missed) + ' yet. One supplement nudge a day.'), msg),
      { actions: [h('button', { class: 'btn', onclick: () => close() }, 'Cancel'), send] });
  }

  function details(x) {
    const dl = S.daysLeft(x);
    let close;
    const body = h('div', { class: 'details' },
      h('div', { class: 'det-title', style: { borderLeftColor: App.colorOf(x.person) } }, x.name, x.brand ? h('div', { class: 'muted small', style: { fontWeight: 400 } }, x.brand) : null),
      h('div', { class: 'det-line' }, h('span', { class: 'det-icon' }, '💊'), h('div', null, x.dose + ' ' + S.unit(x, x.dose) + ' at ' + x.times.map(t => D.t12(t) + ' (' + S.label(t).toLowerCase() + ')').join(', ') + (x.withFood ? ' · with food' : ''))),
      h('div', { class: 'det-line' }, h('span', { class: 'det-icon' }, '📦'), h('div', null, fmtN(x.remaining) + ' of ' + x.perContainer + ' left · ' + (isFinite(dl) ? Math.floor(dl) + (Math.floor(dl) === 1 ? ' day' : ' days') + ' · runs out ' + D.fmt(S.runOut(x), { weekday: 'short', month: 'short', day: 'numeric' }) : ''))),
      h('div', { class: 'det-line' }, h('span', { class: 'det-icon' }, '💲'), h('div', null, App.money(x.price) + ' per container · ' + App.money(S.costPerDay(x)) + '/day · ' + App.money(S.costPerDay(x) * 30.4) + '/month')),
      x.ingredients.length ? h('div', null, h('div', { class: 'field-label', style: { margin: '6px 0' } }, 'Per serving'),
        h('table', { class: 'ing-table' }, h('tbody', null, x.ingredients.map(g => h('tr', null, h('td', null, g.name), h('td', { class: 'num' }, [g.amount, g.unit].filter(Boolean).join(' '))))))) : null,
      x.notes ? h('div', { class: 'det-line' }, h('span', { class: 'det-icon' }, '📝'), h('div', { class: 'pre' }, x.notes)) : null,
      x.link ? h('a', { href: x.link, target: '_blank', rel: 'noopener' }, 'Where to buy ›') : null);
    close = App.sheet(App.nameOf(x.person) + "'s stack", body, { actions: [
      h('button', { class: 'btn', onclick: () => { close(); refill(x); } }, 'Restock'),
      h('button', { class: 'btn primary', onclick: () => { close(); editor(x); } }, 'Edit')] });
  }

  function refill(x, after) {
    const count = h('input', { class: 'input', type: 'number', inputmode: 'decimal', value: x.perContainer, min: 1 });
    const price = h('input', { class: 'input', type: 'number', inputmode: 'decimal', step: '0.01', value: x.price.toFixed(2) });
    let close;
    const go = h('button', { class: 'btn primary', onclick: () => {
      go.disabled = true;
      App.api('suppRefill', { id: x.id, count: Number(count.value), price: price.value }).then(r => {
        Object.assign(x, r.supp); st.purchases = r.purchases; close(); render(); App.toast(x.name + ' restocked: ' + fmtN(x.remaining) + ' left');
        if (after) after();
      }).catch(e => { go.disabled = false; App.fail(e); });
    } }, 'Add to count');
    close = App.sheet('Restock ' + x.name, h('div', { class: 'form' },
      h('div', { class: 'row2' }, App.field(S.unit(x, 2).replace(/^./, c => c.toUpperCase()) + ' added', count), App.field('Price paid ($)', price)),
      h('p', { class: 'hint' }, 'Adds to the ' + fmtN(x.remaining) + ' you have now and records the cost.')), { actions: [h('button', { class: 'btn', onclick: () => close() }, 'Cancel'), go] });
  }
  App.suppRefill = refill;

  function editor(x0) {
    const isNew = !x0.id;
    const x = JSON.parse(JSON.stringify(Object.assign({ name: '', brand: '', form: 'capsule', dose: 1, times: ['07:00'], perContainer: 60, remaining: null, price: 0, ingredients: [], refillAt: 7, withFood: false, link: '', notes: '', active: true }, x0)));
    let person = x.person || App.state.me;
    const name = h('input', { class: 'input', value: x.name, placeholder: 'e.g. Vitamin D3', maxlength: 60 });
    const brand = h('input', { class: 'input', value: x.brand, placeholder: 'Optional', maxlength: 60 });
    const form = h('select', { class: 'input' }, FORMS.map(([v, l]) => h('option', { value: v, selected: v === x.form }, l)));
    const dose = h('input', { class: 'input', type: 'number', inputmode: 'decimal', step: '0.5', min: 0.25, value: x.dose });
    const per = h('input', { class: 'input', type: 'number', inputmode: 'numeric', min: 1, value: x.perContainer });
    const rem = h('input', { class: 'input', type: 'number', inputmode: 'decimal', min: 0, value: x.remaining == null ? '' : x.remaining, placeholder: 'Same as a full container' });
    const price = h('input', { class: 'input', type: 'number', inputmode: 'decimal', step: '0.01', min: 0, value: x.price ? x.price.toFixed(2) : '' , placeholder: '0.00' });
    const refillAt = h('input', { class: 'input', type: 'number', inputmode: 'numeric', min: 0, value: x.refillAt });
    const link = h('input', { class: 'input', type: 'url', value: x.link, placeholder: 'https://… (optional)' });
    const notes = h('textarea', { class: 'input', rows: 2, maxlength: 500, placeholder: 'Optional' }, x.notes);
    const withFood = h('input', { type: 'checkbox', checked: x.withFood });
    const active = h('input', { type: 'checkbox', checked: x.active });
    const err = h('div', { class: 'form-error' });

    const who = h('div', { class: 'chips' });
    const drawWho = () => fill(who, App.users().map(p => h('button', { type: 'button', class: 'chip' + (person === p.id ? ' on' : ''),
      style: person === p.id ? { background: p.color, borderColor: p.color, color: App.textOn(p.color) } : { borderColor: p.color }, onclick: () => { person = p.id; drawWho(); } }, p.name)));
    drawWho();

    const timesBox = h('div');
    const custom = h('input', { type: 'time', class: 'input', style: { maxWidth: '150px' } });
    const drawTimes = () => fill(timesBox,
      h('div', { class: 'chips' }, PRESETS.map(([t, l]) => h('button', { type: 'button', class: 'chip' + (x.times.includes(t) ? ' on' : ''),
        style: x.times.includes(t) ? { background: 'var(--deep)', borderColor: 'var(--deep)' } : { borderColor: '#D6CDB6' },
        onclick: () => { x.times = x.times.includes(t) ? x.times.filter(y => y !== t) : x.times.concat([t]).sort(); drawTimes(); } }, l + ' ' + D.t12(t)))),
      x.times.filter(t => !PRESETS.some(p => p[0] === t)).map(t => h('span', { class: 'chip on', style: { background: 'var(--deep)', borderColor: 'var(--deep)', display: 'inline-flex', gap: '6px', marginTop: '8px', marginRight: '8px' } }, D.t12(t),
        h('button', { type: 'button', class: 'chip-x', 'aria-label': 'Remove', onclick: () => { x.times = x.times.filter(y => y !== t); drawTimes(); } }, '✕'))),
      h('div', { class: 'row gap', style: { marginTop: '8px' } }, custom, h('button', { type: 'button', class: 'btn small', onclick: () => {
        if (custom.value && !x.times.includes(custom.value)) { x.times = x.times.concat([custom.value]).sort(); custom.value = ''; drawTimes(); }
      } }, '+ Other time')));
    drawTimes();

    const ingBox = h('div');
    const drawIng = () => fill(ingBox, x.ingredients.map((g, i) => h('div', { class: 'ing-row' },
      h('input', { class: 'input', value: g.name, placeholder: 'e.g. Vitamin D3', oninput: e => { g.name = e.target.value; } }),
      h('input', { class: 'input amt', value: g.amount, placeholder: '5000', inputmode: 'decimal', oninput: e => { g.amount = e.target.value; } }),
      h('input', { class: 'input unit', value: g.unit, placeholder: 'IU', oninput: e => { g.unit = e.target.value; } }),
      h('button', { type: 'button', class: 'icon-btn small', 'aria-label': 'Remove', onclick: () => { x.ingredients.splice(i, 1); drawIng(); } }, '✕'))),
      h('button', { type: 'button', class: 'btn small ghost', onclick: () => { x.ingredients.push({ name: '', amount: '', unit: '' }); drawIng(); } }, '+ Add ingredient'));
    drawIng();

    const save = h('button', { class: 'btn primary' }, isNew ? 'Add to stack' : 'Save');
    save.addEventListener('click', () => {
      err.textContent = '';
      if (!name.value.trim()) { err.textContent = 'Give it a name.'; return; }
      if (!x.times.length) { err.textContent = 'Pick at least one time of day.'; return; }
      const payload = Object.assign({}, x, {
        person, name: name.value.trim(), brand: brand.value.trim(), form: form.value, dose: Number(dose.value) || 1,
        perContainer: Number(per.value) || 1, remaining: rem.value === '' ? Number(per.value) || 1 : Number(rem.value),
        price: Number(price.value) || 0, refillAt: Number(refillAt.value) || 0, link: link.value.trim(), notes: notes.value.trim(),
        withFood: withFood.checked, active: active.checked, ingredients: x.ingredients.filter(g => g.name.trim())
      });
      save.disabled = true; save.textContent = 'Saving…';
      App.api('suppSave', { supp: payload }).then(r => {
        st.supps = r.supps; close(); render(); App.toast(isNew ? 'Added. Phone reminders updated.' : 'Saved');
        if (r.warning) App.toast(r.warning, 'error');
      }).catch(e => { save.disabled = false; save.textContent = isNew ? 'Add to stack' : 'Save'; err.textContent = e.message; });
    });
    const del = isNew ? null : h('button', { class: 'btn danger ghost', onclick: () => App.confirm('Remove ' + x.name + ' from the stack? Its reminders stop too.', 'Remove', true).then(ok => {
      if (!ok) return;
      App.api('suppDelete', { id: x.id }).then(r => { st.supps = r.supps; close(); render(); App.toast('Removed'); }).catch(App.fail);
    }) }, 'Remove');
    const close = App.sheet(isNew ? 'Add a supplement' : 'Edit ' + x.name, h('div', { class: 'form' },
      App.field('Whose stack?', who), App.field('Name', name), App.field('Brand', brand),
      h('div', { class: 'row2' }, App.field('Form', form), App.field('Per serving', dose)),
      App.field('When to take it (reminders pop up at these times)', timesBox),
      h('label', { class: 'switch-row' }, h('span', null, 'Take with food'), withFood, h('span', { class: 'switch' })),
      h('div', { class: 'row2' }, App.field('Per container', per), App.field('Left right now', rem)),
      h('div', { class: 'row2' }, App.field('Price per container ($)', price), App.field('Warn when days left ≤', refillAt)),
      App.field('What\'s in one serving', ingBox),
      App.field('Where to buy', link), App.field('Notes', notes),
      h('label', { class: 'switch-row' }, h('span', null, 'Active (uncheck to pause)'), active, h('span', { class: 'switch' })),
      err), { full: true, actions: [del, h('button', { class: 'btn', onclick: () => close() }, 'Cancel'), save].filter(Boolean) });
  }

  App.register({
    id: 'supplements', label: 'Supplements', icon: '💊', img: 'icons/supplements.png',
    mount(el) { root = el; st.date = D.today(); fill(root, h('div', { class: 'loading' }, 'Loading…')); },
    show() { if (st.date > D.today()) st.date = D.today(); if (st.loaded) render(); load(); }
  });
})();
