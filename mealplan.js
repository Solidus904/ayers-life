/* Ayers Life — Meal Plan tab: two-week plan, budget meter, live shopping list with "have it", finalize. */
(function () {
  'use strict';
  const { h, fill, D } = App;
  const K = App.K;
  /* Shared kitchen state (Groceries uses it too). */
  const KS = App.KS = { cat: null, plan: null, list: null, loaded: false };
  const st = { week: 0, showList: true };
  let root;
  const SLOT_NAME = { B: 'Breakfast', L: 'Lunch', PL: 'Packed lunch', S: 'Snack', D: 'Dinner' };
  const clone = o => JSON.parse(JSON.stringify(o));

  App.kitchenLoad = function () {
    return App.api('kitchenLoad').then(r => {
      if (r.needSeed) {
        if (!window.KITCHEN_SEED) throw new Error('The starter meal library (kitchen-seed.js) is missing.');
        return App.api('kitchenSeed', { seed: window.KITCHEN_SEED });
      }
      return r;
    }).then(r => { KS.cat = r.catalog; KS.plan = r.plan; KS.list = r.list; KS.loaded = true; return r; });
  };

  /* ---------- saving (one at a time, always the latest plan) ---------- */
  let saving = false, again = false;
  function savePlan() {
    if (saving) { again = true; return; }
    saving = true;
    App.api('planSave', { version: KS.plan.version, plan: clone(KS.plan) }).then(r => {
      if (r.error === 'conflict') {
        KS.plan = r.plan; again = false;
        App.toast('The plan was changed on the other phone, so it was reloaded. Please make your change again.', 'error');
      } else { KS.plan.version = r.plan.version; KS.plan.updatedBy = r.plan.updatedBy; KS.plan.updatedAt = r.plan.updatedAt; }
      render();
    }).catch(App.fail).then(() => { saving = false; if (again) { again = false; savePlan(); } });
  }

  function load() {
    return App.kitchenLoad().then(render).catch(e => { if (!KS.loaded) fill(root, h('div', { class: 'center-card' }, h('p', null, e.message), h('button', { class: 'btn', onclick: load }, 'Try again'))); else App.fail(e); });
  }

  const meal = id => KS.cat.meals.find(m => m.id === id);
  const dayDate = d => D.add(KS.plan.start, d);
  const meName = () => App.nameOf('p1');

  /* ---------- rendering ---------- */
  function render() {
    if (!root || !KS.loaded) return;
    const r = K.compute(KS.cat, KS.plan);
    fill(root, header(r), weekView(), shopping(r), footer());
  }

  function meter(label, used, budget) {
    const pct = budget > 0 ? Math.min(100, Math.round(100 * used / budget)) : 0, over = used > budget;
    return h('div', { class: 'meter' },
      h('div', { class: 'meter-top' }, h('span', null, label), h('b', { class: over ? 'bad' : '' }, App.money(used)), h('span', { class: 'muted' }, ' of ' + App.money(budget))),
      h('div', { class: 'progress' }, h('div', { style: { width: pct + '%', background: over ? 'var(--bad)' : 'var(--teal)' } })),
      h('div', { class: 'small ' + (over ? 'bad' : 'good') }, over ? App.money(used - budget) + ' over budget' : App.money(budget - used) + ' left'));
  }

  function header(r) {
    const p = KS.plan, end = D.add(p.start, 13);
    return h('section', { class: 'card' },
      h('div', { class: 'card-head' },
        h('div', null, h('h3', null, 'Meal plan'), h('button', { class: 'link small', onclick: changeStart }, D.fmt(p.start, { weekday: 'short', month: 'short', day: 'numeric' }) + ' – ' + D.fmt(end, { weekday: 'short', month: 'short', day: 'numeric' }) + ' ✎')),
        h('button', { class: 'icon-btn', 'aria-label': 'Plan settings', onclick: settingsSheet }, '⚙')),
      h('div', { class: 'meters' }, meter('Week 1 checkout', r.cash[0], r.budget), meter('Week 2 checkout', r.cash[1], r.budget)),
      h('p', { class: 'hint' }, 'Checkout is what you pay: whole packages, minus anything you already have. The food these meals actually use is worth ' + App.money(r.used) +
        '; the remaining ' + App.money(r.leftValue) + ' of groceries carries over to the pantry for the next two weeks.'),
      h('div', { class: 'row gap wrap' },
        h('button', { class: 'btn small', onclick: autofill }, '✨ Fill empty slots within budget'),
        h('button', { class: 'btn small ghost', onclick: library }, '📖 Meals & recipes')));
  }

  function weekView() {
    const w = st.week, ix = K.index(KS.cat);
    const days = [];
    for (let d = w * 7; d < w * 7 + 7; d++) {
      const day = KS.plan.days[d] || (KS.plan.days[d] = {});
      const date = dayDate(d), isToday = date === D.today();
      days.push(h('div', { class: 'day-card' + (isToday ? ' today' : '') },
        h('div', { class: 'day-card-head' },
          h('div', null, h('b', null, D.fmt(date, { weekday: 'long' })), h('span', { class: 'muted small' }, ' ' + D.fmt(date, { month: 'short', day: 'numeric' })), isToday ? h('span', { class: 'pill' }, 'Today') : null),
          h('div', { class: 'row gap' },
            h('span', { class: 'muted small' }, App.money(K.dayValue(KS.cat, KS.plan, d, ix))),
            h('button', { class: 'chip small' + (day.commute ? ' on' : ''), style: day.commute ? { background: App.colorOf('p1'), borderColor: App.colorOf('p1'), color: App.textOn(App.colorOf('p1')) } : { borderColor: '#D6CDB6' },
              onclick: () => toggleCommute(d) }, '🚗 ' + meName() + ' commutes'))),
        K.slotsOf(day).map(slot => slotRow(d, slot, day[slot]))));
    }
    return h('div', null,
      h('div', { class: 'row', style: { justifyContent: 'space-between', margin: '4px 2px 8px' } },
        h('div', { class: 'seg' }, [0, 1].map(i => h('button', { class: st.week === i ? 'on' : '', onclick: () => { st.week = i; render(); } }, 'Week ' + (i + 1)))),
        h('button', { class: 'link small', onclick: clearWeek }, 'Clear week ' + (w + 1))),
      days);
  }

  function slotRow(d, slot, s) {
    const m = s && s.m ? meal(s.m) : null;
    const tags = [];
    if (m) {
      const n = s.n == null ? K.defaultServings(KS.cat, slot) : s.n;
      tags.push(h('span', { class: 'tag' }, (slot === 'PL' ? meName() + ' · ' : '') + n + (n === 1 ? ' serving' : ' servings')));
      if (s.x === 0) tags.push(h('span', { class: 'tag soft' }, 'Leftovers'));
      if (s.x === 2) tags.push(h('span', { class: 'tag gold' }, 'Cook for 2 nights'));
      if (s.x === 3) tags.push(h('span', { class: 'tag gold' }, 'Cook for 3 nights'));
    }
    return h('button', { class: 'slot' + (m ? '' : ' empty') + (slot === 'PL' ? ' packed' : ''), onclick: () => picker(d, slot) },
      h('span', { class: 'slot-label' }, SLOT_NAME[slot]),
      h('span', { class: 'slot-main' }, m ? m.name : '+ Choose', m ? h('span', { class: 'slot-tags' }, tags) : null),
      h('span', { class: 'slot-chev' }, App.icon('chev', 16)));
  }

  function shopping(r) {
    const active = r.lines.filter(l => !l.have && (l.packs[0] || l.packs[1]));
    const covered = r.lines.filter(l => !l.have && !l.packs[0] && !l.packs[1]);
    const have = r.lines.filter(l => l.have);
    const byCat = {};
    active.forEach(l => (byCat[l.item.cat] = byCat[l.item.cat] || []).push(l));
    const list = KS.list, p = KS.plan;
    const upToDate = list && list.start === p.start && list.planVersion === p.version;
    const row = l => h('div', { class: 'shop-row' + (l.have ? ' have' : '') },
      h('button', { class: 'have-btn' + (l.have ? ' on' : ''), onclick: () => setHave(l.key, !l.have), 'aria-label': l.have ? 'Need it' : 'Have it' }, l.have ? 'Have ✓' : 'Have it?'),
      h('div', { class: 'shop-main' }, h('div', null, l.item.name),
        h('div', { class: 'muted small' }, l.have ? 'Not on the list' : 'Uses ' + K.fmtQty(l.use[0] + l.use[1], l.item.unit) +
          (l.packs[0] || l.packs[1] ? ' · buy ' + [l.packs[0] ? l.packs[0] + ' in week 1' : '', l.packs[1] ? l.packs[1] + ' in week 2' : ''].filter(Boolean).join(', ') : ' · covered by pantry'))),
      h('div', { class: 'shop-cost' }, l.have ? '' : App.money(l.cash[0] + l.cash[1])));
    return h('details', { class: 'card shop', open: st.showList, ontoggle: e => { st.showList = e.target.open; } },
      h('summary', null, h('h3', null, 'Shopping list', h('span', { class: 'muted small', style: { fontWeight: 400 } }, ' · ' + active.length + ' items · ' + App.money(r.total)))),
      h('p', { class: 'hint' }, 'Tap "Have it?" for anything already in the kitchen. It comes off the list and the budget above updates.'),
      Object.keys(byCat).sort().map(c => h('div', { class: 'aisle' }, h('div', { class: 'aisle-name' }, c), byCat[c].map(row))),
      covered.length ? h('div', { class: 'aisle' }, h('div', { class: 'aisle-name' }, 'Covered by the pantry'), covered.map(row)) : null,
      have.length ? h('div', { class: 'aisle' }, h('div', { class: 'aisle-name' }, 'You have these'), have.map(row)) : null,
      h('div', { class: 'finalize' },
        upToDate ? h('div', { class: 'good small' }, '✓ The grocery list matches this plan (finalized ' + D.ago(list.finalizedAt) + ' by ' + App.nameOf(list.by) + ').') :
          list && list.start === p.start ? h('div', { class: 'ok small' }, 'The plan changed after the grocery list was finalized.') : null,
        h('button', { class: 'btn primary wide', onclick: finalize }, upToDate ? 'Open the grocery list' : list && list.start === p.start ? 'Update the grocery list' : 'Finalize grocery list')));
  }

  function footer() {
    return h('div', { class: 'center', style: { margin: '6px 0 20px' } },
      h('button', { class: 'btn small ghost', onclick: nextCycle }, 'Start the next two weeks…'),
      KS.plan.updatedAt ? h('p', { class: 'muted small' }, 'Last changed by ' + App.nameOf(KS.plan.updatedBy) + ' · ' + D.ago(KS.plan.updatedAt)) : null);
  }

  /* ---------- slot picker ---------- */
  function picker(d, slot) {
    const day = KS.plan.days[d], cur = day[slot] || {};
    const type = K.TYPE_OF[slot];
    const pend = { x: cur.x == null ? 1 : cur.x, n: cur.n == null ? K.defaultServings(KS.cat, slot) : cur.n };
    const listBox = h('div', { class: 'pick-list' });
    const count = h('span', { class: 'count' }, pend.n);
    const base = K.compute(KS.cat, KS.plan);
    const draw = () => {
      count.textContent = pend.n;
      const ix = K.index(KS.cat);
      fill(listBox, KS.cat.meals.filter(m => m.type === type).map(m => {
        const delta = K.marginal(KS.cat, KS.plan, d, slot, { m: m.id, x: pend.x, n: pend.n }, base);
        const on = cur.m === m.id;
        return h('div', { class: 'pick' + (on ? ' on' : '') },
          h('button', { class: 'pick-main', onclick: () => apply({ m: m.id, x: pend.x, n: pend.n }) },
            h('div', { class: 'pick-name' }, m.name, on ? h('span', { class: 'pill soft' }, 'Current') : null),
            h('div', { class: 'muted small' }, App.money(K.mealServingCost(KS.cat, m, ix)) + ' per serving · ' +
              (Math.abs(delta) < 0.005 ? 'no change to checkout' : (delta > 0 ? '+' : '−') + App.money(Math.abs(delta)) + ' checkout'))),
          h('button', { class: 'icon-btn small', 'aria-label': 'Meal details', onclick: () => mealInfo(m) }, 'ⓘ'));
      }));
    };
    const batchSeg = slot === 'D' ? App.field('How much to cook', h('div', { class: 'seg wide' }, [[1, 'Tonight'], [2, '2 nights'], [3, '3 nights'], [0, 'Leftovers']].map(([x, l]) =>
      h('button', { class: pend.x === x ? 'on' : '', onclick: e => { pend.x = x; e.currentTarget.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === e.currentTarget)); draw(); } }, l))),
      '"2 nights" buys for tonight and the leftovers, so set the next night to "Leftovers". "Leftovers" buys nothing.') : null;
    const servings = App.field('Servings', h('div', { class: 'stepper' },
      h('button', { class: 'step-btn', 'aria-label': 'Fewer', onclick: () => { pend.n = Math.max(1, pend.n - 1); draw(); } }, App.icon('minus', 20)), count,
      h('button', { class: 'step-btn', 'aria-label': 'More', onclick: () => { pend.n = Math.min(20, pend.n + 1); draw(); } }, App.icon('plus', 20))),
      slot === 'PL' ? 'Packed lunch is just for ' + meName() + '.' : 'Household default: ' + K.defaultServings(KS.cat, slot) + '.');
    let close;
    const apply = s => { day[slot] = s; close(); render(); savePlan(); };
    draw();
    close = App.sheet(D.fmt(dayDate(d), { weekday: 'long', month: 'short', day: 'numeric' }) + ' · ' + SLOT_NAME[slot],
      h('div', { class: 'form' }, h('div', { class: 'row2' }, servings, h('div')), batchSeg,
        h('div', { class: 'field-label' }, 'Choose a meal (cost shown for this choice)'), listBox),
      { full: true, actions: [cur.m ? h('button', { class: 'btn danger ghost', onclick: () => { delete day[slot]; close(); render(); savePlan(); } }, 'Clear') : null,
        cur.m ? h('button', { class: 'btn primary', onclick: () => apply({ m: cur.m, x: pend.x, n: pend.n }) }, 'Save') : null,
        h('button', { class: 'btn', onclick: () => close() }, 'Close')].filter(Boolean) });
  }

  function mealInfo(m) {
    const ix = K.index(KS.cat);
    const guide = ['D06', 'D08'].includes(m.id);
    App.sheet(m.name, h('div', { class: 'details' },
      h('div', { class: 'muted' }, m.type + ' · for ' + m.people + ' · ' + App.money(K.mealServingCost(KS.cat, m, ix)) + ' per serving'),
      m.notes ? h('p', { class: 'note' }, m.notes) : null,
      (m.recipes.length || guide) ? h('div', { class: 'row gap wrap' }, m.recipes.map(rid => {
        const rec = (KS.cat.recipes || []).find(x => x[0] === rid);
        return h('a', { class: 'btn small', href: 'recipes/' + rid + '.pdf', target: '_blank', rel: 'noopener' }, '📄 ' + (rec ? rec[1] : rid));
      }), guide ? h('a', { class: 'btn small ghost', href: 'recipes/Meal-Guide.pdf', target: '_blank', rel: 'noopener' }, '📄 Meal Guide (method)') : null) : null,
      h('div', { class: 'field-label' }, 'Ingredients for ' + m.people + ' (purchase units)'),
      h('table', { class: 'ing-table' }, h('tbody', null, m.ing.map(([k, q]) => {
        const it = ix.items[k];
        return h('tr', null, h('td', null, it ? it.name : k), h('td', { class: 'num' }, K.fmtQty(q, it && it.unit)), h('td', { class: 'num muted' }, App.money(q * K.unitCost(it))));
      })))), { full: true });
  }

  function library() {
    const ix = K.index(KS.cat);
    App.sheet('Meals & recipes', h('div', null, ['Breakfast', 'Lunch', 'Snack', 'Dinner'].map(t => h('div', { class: 'aisle' },
      h('div', { class: 'aisle-name' }, t),
      KS.cat.meals.filter(m => m.type === t).map(m => h('button', { class: 'lib-row', onclick: () => mealInfo(m) },
        h('span', null, m.name), h('span', { class: 'muted small' }, App.money(K.mealServingCost(KS.cat, m, ix)) + '/serving' + (m.recipes.length ? ' · 📄' : ''))))))), { full: true });
  }

  /* ---------- actions ---------- */
  function toggleCommute(d) {
    const day = KS.plan.days[d];
    day.commute = !day.commute;
    if (day.commute && !(day.PL && day.PL.m)) {
      const first = KS.cat.meals.find(m => m.type === 'Lunch');
      day.PL = { m: day.L && day.L.m ? day.L.m : first && first.id, x: 1, n: 1 };
    }
    render(); savePlan();
  }
  function setHave(key, on) {
    KS.plan.have = KS.plan.have || {};
    if (on) KS.plan.have[key] = true; else delete KS.plan.have[key];
    render();
    App.api('haveSet', { key, have: on }).then(r => { KS.plan.have = r.plan.have; KS.plan.version = r.plan.version; render(); }).catch(App.fail);
  }
  function autofill() {
    const res = K.suggest(KS.cat, KS.plan);
    if (!res.filled.length) return App.toast('No empty slots. Clear a week first to let the app plan it.');
    const r = res.result;
    App.confirm('Fill ' + res.filled.length + ' empty slot' + (res.filled.length > 1 ? 's' : '') + ' with the cheapest varied meals? Checkout would be ' +
      App.money(r.cash[0]) + ' in week 1 and ' + App.money(r.cash[1]) + ' in week 2 (budget ' + App.money(r.budget) + ' each).', 'Fill them').then(ok => {
      if (!ok) return;
      KS.plan.days = res.plan.days; render(); savePlan();
      if (r.cash[0] > r.budget || r.cash[1] > r.budget) App.toast('Even the cheapest choices go over budget. Try "Have it" for things in the pantry.', 'error');
    });
  }
  function clearWeek() {
    const w = st.week;
    App.confirm('Clear every meal in week ' + (w + 1) + '? You can then fill it again by hand or with "Fill empty slots".', 'Clear', true).then(ok => {
      if (!ok) return;
      for (let d = w * 7; d < w * 7 + 7; d++) KS.plan.days[d] = { commute: !!(KS.plan.days[d] || {}).commute };
      render(); savePlan();
    });
  }
  function changeStart() {
    const inp = h('input', { type: 'date', class: 'input', value: KS.plan.start });
    let close;
    close = App.sheet('First day of the plan', h('div', { class: 'form' }, App.field('Day 1 (usually your shopping day)', inp),
      h('p', { class: 'hint' }, 'Week 1 groceries are bought on this day, week 2 groceries 7 days later.')),
      { actions: [h('button', { class: 'btn', onclick: () => close() }, 'Cancel'), h('button', { class: 'btn primary', onclick: () => {
        if (!inp.value) return; KS.plan.start = inp.value; close(); render(); savePlan();
      } }, 'Save')] });
  }
  function settingsSheet() {
    const c = KS.cat.config;
    const budget = h('input', { class: 'input', type: 'number', inputmode: 'decimal', step: '1', value: c.weeklyBudget });
    const hh = {};
    const num = (k) => (hh[k] = h('input', { class: 'input', type: 'number', inputmode: 'numeric', min: 0, max: 20, value: c.household[k] }));
    let commute = (c.commuteDays || []).slice();
    const days = h('div', { class: 'chips' });
    const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const drawDays = () => fill(days, [1, 2, 3, 4, 5, 6, 0].map(i => h('button', { type: 'button', class: 'chip small' + (commute.includes(i) ? ' on' : ''),
      style: commute.includes(i) ? { background: 'var(--deep)', borderColor: 'var(--deep)' } : { borderColor: '#D6CDB6' },
      onclick: () => { commute = commute.includes(i) ? commute.filter(x => x !== i) : commute.concat([i]); drawDays(); } }, names[i])));
    drawDays();
    const store = h('input', { class: 'input', value: c.store || '' });
    let close;
    const save = h('button', { class: 'btn primary', onclick: () => {
      save.disabled = true;
      App.api('configSave', { config: { weeklyBudget: Number(budget.value), household: { B: Number(hh.B.value), L: Number(hh.L.value), S: Number(hh.S.value), D: Number(hh.D.value) }, commuteDays: commute, store: store.value } })
        .then(r => {
          KS.cat = r.catalog;
          // Apply commute days to this plan.
          KS.plan.days.forEach((day, d) => {
            const want = commute.includes(D.dow(dayDate(d)));
            if (want && !day.commute) { day.commute = true; if (!(day.PL && day.PL.m)) day.PL = { m: day.L && day.L.m ? day.L.m : 'L01', x: 1, n: 1 }; }
            if (!want && day.commute) day.commute = false;
          });
          close(); render(); savePlan(); App.toast('Plan settings saved');
        }).catch(e => { save.disabled = false; App.fail(e); });
    } }, 'Save');
    close = App.sheet('Plan settings', h('div', { class: 'form' },
      App.field('Weekly grocery budget ($)', budget, 'Change it any week. Both weeks of the plan are checked against it.'),
      h('div', { class: 'field-label' }, 'Household servings'),
      h('div', { class: 'row2' }, App.field('Breakfast', num('B')), App.field('Lunch', num('L'))),
      h('div', { class: 'row2' }, App.field('Snack', num('S')), App.field('Dinner', num('D'))),
      App.field(meName() + ' commutes on', days, 'On these days ' + meName() + ' gets his own packed lunch (1 serving). Family lunch keeps its own servings. Lower it on those days if he is normally counted in it.'),
      App.field('Store', store)), { actions: [h('button', { class: 'btn', onclick: () => close() }, 'Cancel'), save] });
  }
  function finalize() {
    const list = KS.list, p = KS.plan;
    if (list && list.start === p.start && list.planVersion === p.version) return App.show('groceries');
    const snap = K.snapshot(KS.cat, p);
    App.api('finalize', { snapshot: snap }).then(r => { KS.list = r.list; KS.list.planVersion = p.version; App.toast('Grocery list ready 🛒'); App.show('groceries'); }).catch(App.fail);
  }
  function nextCycle() {
    const r = K.compute(KS.cat, KS.plan);
    const copy = h('input', { type: 'checkbox', checked: true });
    let close;
    const go = h('button', { class: 'btn primary', onclick: () => {
      go.disabled = true;
      const onHand = {};
      r.lines.forEach(l => { if (!l.have && l.left != null) onHand[l.key] = Math.round(l.left * 1000) / 1000; });
      App.api('cycleNext', { onHand, copy: copy.checked }).then(res => {
        KS.cat = res.catalog; KS.plan = res.plan; KS.list = res.list; st.week = 0; close(); render(); App.toast('New two-week plan started');
      }).catch(e => { go.disabled = false; App.fail(e); });
    } }, 'Start ' + D.fmt(D.add(KS.plan.start, 14), { month: 'short', day: 'numeric' }));
    close = App.sheet('Start the next two weeks', h('div', { class: 'form' },
      h('p', null, 'The plan moves to ', h('b', null, D.fmt(D.add(KS.plan.start, 14), { weekday: 'long', month: 'long', day: 'numeric' })), '. The groceries this plan leaves over (about ' + App.money(r.leftValue) + ') move into the pantry, so the next shopping list only buys what is missing.'),
      h('label', { class: 'switch-row' }, h('span', null, 'Copy these meals into the new plan'), copy, h('span', { class: 'switch' })),
      h('p', { class: 'hint' }, 'You can fix pantry amounts any time in Groceries › Price book.')),
      { actions: [h('button', { class: 'btn', onclick: () => close() }, 'Cancel'), go] });
  }

  App.register({
    id: 'mealplan', label: 'Meal Plan', icon: '🍽', img: 'icons/mealplan.png',
    mount(el) { root = el; fill(root, h('div', { class: 'loading' }, 'Loading…')); },
    show() { if (KS.loaded) render(); if (!saving) load(); }
  });
  App.mealPlanRender = () => render();
})();
