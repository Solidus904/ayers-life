/* Ayers Life — Groceries tab: the finalized list by shopping trip, live prices, supplement restocks, extras, price book. */
(function () {
  'use strict';
  const { h, fill, D } = App;
  const K = App.K, KS = App.KS;
  const st = { trip: null, loaded: false, suppsLoaded: false, supps: [] };
  let root;

  function load() {
    return Promise.all([App.kitchenLoad(), App.suppLoad().then(r => { st.supps = r.supps; st.suppsLoaded = true; }).catch(() => { })])
      .then(() => { st.loaded = true; if (st.trip === null) st.trip = defaultTrip(); render(); })
      .catch(e => { if (!st.loaded) fill(root, h('div', { class: 'center-card' }, h('p', null, e.message), h('button', { class: 'btn', onclick: load }, 'Try again'))); else App.fail(e); });
  }
  const tripDate = t => D.add(KS.list ? KS.list.start : KS.plan.start, 7 * t);
  const defaultTrip = () => KS.list && (KS.list.tripDone[0] || D.today() >= tripDate(1)) && !KS.list.tripDone[1] ? 1 : 0;
  const item = key => KS.cat.items.find(i => i.key === key);

  /* ---------- rendering ---------- */
  function render() {
    if (!root || !st.loaded) return;
    const list = KS.list;
    if (!list) {
      fill(root, h('section', { class: 'center-card' }, h('h2', null, 'No grocery list yet'),
        h('p', { class: 'muted' }, 'Plan the two weeks in Meal Plan, then tap "Finalize grocery list". It shows up here split into a week 1 and a week 2 trip.'),
        h('button', { class: 'btn primary', onclick: () => App.show('mealplan') }, 'Go to Meal Plan'),
        h('button', { class: 'btn ghost', onclick: priceBook }, 'Open the price book')));
      return;
    }
    fill(root, header(list), tripView(list), h('div', { class: 'center', style: { margin: '6px 0 20px' } },
      h('button', { class: 'btn small ghost', onclick: priceBook }, '🏷 Price book & pantry')));
  }

  function header(list) {
    const stale = KS.plan && (list.start !== KS.plan.start || list.planVersion !== KS.plan.version);
    const budget = KS.cat.config.weeklyBudget;
    return h('section', { class: 'card' },
      h('div', { class: 'card-head' },
        h('div', null, h('h3', null, 'Groceries'), h('div', { class: 'muted small' }, D.fmt(list.start, { month: 'short', day: 'numeric' }) + ' – ' + D.fmt(D.add(list.start, 13), { month: 'short', day: 'numeric' }) + (KS.cat.config.store ? ' · ' + KS.cat.config.store.split(',')[0] : ''))),
        h('div', { class: 'muted small right' }, 'Finalized ' + D.ago(list.finalizedAt), h('br'), 'by ' + App.nameOf(list.by))),
      stale ? h('div', { class: 'note warn row gap', style: { justifyContent: 'space-between' } }, h('span', null, 'The meal plan changed after this list was made.'),
        h('button', { class: 'btn small', onclick: refinalize }, 'Update list')) : null,
      h('div', { class: 'seg wide', style: { marginTop: '8px' } }, [0, 1].map(t => h('button', { class: st.trip === t ? 'on' : '', onclick: () => { st.trip = t; render(); } },
        (list.tripDone[t] ? '✓ ' : '') + 'Week ' + (t + 1) + ' · ' + D.fmt(tripDate(t), { month: 'short', day: 'numeric' })))),
      h('div', { class: 'trip-total' }, (() => {
        const t = st.trip, live = K.tripTotal(KS.cat, list, t) + suppTotal(t), over = live > budget;
        return [h('div', null, h('div', { class: 'stat-label' }, 'This trip'), h('div', { class: 'stat-big' + (over ? ' bad' : '') }, App.money(live)),
          h('div', { class: 'small ' + (over ? 'bad' : 'good') }, over ? App.money(live - budget) + ' over the ' + App.money(budget) + ' budget' : App.money(budget - live) + ' under the ' + App.money(budget) + ' budget')),
          h('div', { class: 'right' }, h('div', { class: 'stat-label' }, 'In the cart'), h('div', { class: 'stat-big' }, App.money(cartTotal(t))), h('div', { class: 'muted small' }, cartCount(t) + ' of ' + tripCount(t) + ' items'))];
      })()));
  }

  const tripLines = t => KS.list.lines.filter(l => l.packs[t] > 0);
  const tripExtras = t => (KS.list.extras || []).filter(x => (x.trip === 1 ? 1 : 0) === t);
  const checked = (t, key) => !!KS.list.checked[t + '|' + key];
  function dueSupps(t) {
    if (!App.Supp) return [];
    const from = tripDate(t), to = D.add(from, 7);
    return st.supps.filter(x => x.active && App.Supp.runOut(x) < to && (t === 0 || App.Supp.runOut(x) >= from || !KS.list.checked['0|supp:' + x.id]));
  }
  const suppTotal = t => dueSupps(t).reduce((s, x) => s + x.price, 0);
  const tripCount = t => tripLines(t).length + tripExtras(t).length + dueSupps(t).length;
  const cartCount = t => tripLines(t).filter(l => checked(t, l.key)).length + tripExtras(t).filter(x => checked(t, 'x:' + x.id)).length + dueSupps(t).filter(x => checked(t, 'supp:' + x.id)).length;
  function cartTotal(t) {
    let s = 0;
    tripLines(t).forEach(l => { const it = item(l.key); if (it && checked(t, l.key)) s += l.packs[t] * it.price; });
    tripExtras(t).forEach(x => { if (checked(t, 'x:' + x.id)) s += x.price * x.qty; });
    dueSupps(t).forEach(x => { if (checked(t, 'supp:' + x.id)) s += x.price; });
    return s;
  }

  function tripView(list) {
    const t = st.trip;
    const lines = tripLines(t);
    const byCat = {}, done = [];
    lines.forEach(l => {
      const it = item(l.key); if (!it) return;
      if (checked(t, l.key)) done.push(l); else (byCat[it.cat] = byCat[it.cat] || []).push(l);
    });
    const row = l => {
      const it = item(l.key), on = checked(t, l.key);
      return h('div', { class: 'g-row' + (on ? ' on' : '') },
        h('button', { class: 'g-check', 'aria-label': on ? 'Take out of cart' : 'Put in cart', onclick: () => check(t, l.key, !on) }, on ? App.icon('check', 18) : null),
        h('div', { class: 'g-main', onclick: () => check(t, l.key, !on) }, h('div', { class: 'g-name' }, it.name),
          h('div', { class: 'muted small' }, 'Buy ' + l.packs[t] + (it.notes ? ' · ' + it.notes.split('.')[0] : ''))),
        h('button', { class: 'g-price', onclick: () => priceEditor(it) }, h('b', null, App.money(l.packs[t] * it.price)), h('span', { class: 'small muted' }, l.packs[t] > 1 ? l.packs[t] + ' × ' + App.money(it.price) : 'edit price')));
    };
    const supps = dueSupps(t);
    return h('div', null,
      Object.keys(byCat).sort().map(c => h('section', { class: 'card g-aisle' }, h('div', { class: 'aisle-name' }, c), byCat[c].map(row))),
      supps.length ? h('section', { class: 'card g-aisle' }, h('div', { class: 'aisle-name' }, 'Supplements to restock'),
        supps.map(x => {
          const on = checked(t, 'supp:' + x.id);
          return h('div', { class: 'g-row' + (on ? ' on' : '') },
            h('button', { class: 'g-check', onclick: () => suppCheck(t, x, !on) }, on ? App.icon('check', 18) : null),
            h('div', { class: 'g-main', onclick: () => suppCheck(t, x, !on) }, h('div', { class: 'g-name' }, x.name + (x.brand ? ' (' + x.brand + ')' : '')),
              h('div', { class: 'muted small' }, App.nameOf(x.person) + ' · runs out ' + D.fmt(App.Supp.runOut(x), { weekday: 'short', month: 'short', day: 'numeric' }))),
            h('div', { class: 'g-price' }, h('b', null, App.money(x.price))));
        })) : null,
      h('section', { class: 'card g-aisle' }, h('div', { class: 'aisle-name' }, 'Other items'),
        tripExtras(t).map(x => {
          const on = checked(t, 'x:' + x.id);
          return h('div', { class: 'g-row' + (on ? ' on' : '') },
            h('button', { class: 'g-check', onclick: () => check(t, 'x:' + x.id, !on) }, on ? App.icon('check', 18) : null),
            h('div', { class: 'g-main', onclick: () => check(t, 'x:' + x.id, !on) }, h('div', { class: 'g-name' }, x.name), h('div', { class: 'muted small' }, x.qty > 1 ? x.qty + ' × ' + App.money(x.price) : 'Added by hand')),
            h('button', { class: 'g-price', onclick: () => removeExtra(x) }, h('b', null, App.money(x.price * x.qty)), h('span', { class: 'small muted' }, 'remove')));
        }),
        h('button', { class: 'btn small ghost', onclick: () => addExtra(t) }, '+ Add an item (paper towels, coffee…)')),
      done.length ? h('section', { class: 'card g-aisle done' }, h('div', { class: 'aisle-name' }, 'In the cart (' + done.length + ')'), done.map(row)) : null,
      h('button', { class: 'btn wide ' + (KS.list.tripDone[t] ? '' : 'primary'), onclick: () => tripDone(t, !KS.list.tripDone[t]) },
        KS.list.tripDone[t] ? '✓ Week ' + (t + 1) + ' shopping done (tap to reopen)' : 'Done shopping for week ' + (t + 1)));
  }

  /* ---------- actions ---------- */
  function check(t, key, on) {
    if (on) KS.list.checked[t + '|' + key] = App.state.me; else delete KS.list.checked[t + '|' + key];
    render();
    App.api('groceryCheck', { trip: t, key, checked: on }).then(r => { KS.list = Object.assign(r.list, { planVersion: r.list.planVersion }); render(); }).catch(e => { App.fail(e); load(); });
  }
  function suppCheck(t, x, on) {
    check(t, 'supp:' + x.id, on);
    if (on) App.confirm('Bought ' + x.name + '? Add a full container (' + x.perContainer + ') to the count now?', 'Add to count').then(ok => {
      if (ok) App.api('suppRefill', { id: x.id, count: x.perContainer, price: x.price }).then(r => { Object.assign(x, r.supp); App.toast(x.name + ': ' + x.remaining + ' left'); render(); }).catch(App.fail);
    });
  }
  function tripDone(t, done) {
    App.api('groceryTripDone', { trip: t, done }).then(r => {
      KS.list = r.list; if (done && t === 0) st.trip = 1; render();
      if (done) App.toast(t === 0 ? 'Week 1 done. Week 2 is next.' : 'Both trips done. Start the next two weeks in Meal Plan when you are ready.');
    }).catch(App.fail);
  }
  function refinalize() {
    App.api('finalize', { snapshot: K.snapshot(KS.cat, KS.plan) }).then(r => { KS.list = r.list; render(); App.toast('List updated from the meal plan'); }).catch(App.fail);
  }
  function addExtra(t) {
    const name = h('input', { class: 'input', placeholder: 'What is it?', maxlength: 80 });
    const price = h('input', { class: 'input', type: 'number', inputmode: 'decimal', step: '0.01', placeholder: '0.00' });
    const qty = h('input', { class: 'input', type: 'number', inputmode: 'numeric', value: 1, min: 1 });
    let close;
    const go = h('button', { class: 'btn primary', onclick: () => {
      if (!name.value.trim()) return name.focus();
      go.disabled = true;
      App.api('groceryExtra', { item: { name: name.value.trim(), price: Number(price.value) || 0, qty: Number(qty.value) || 1, trip: t } })
        .then(r => { KS.list = r.list; close(); render(); }).catch(e => { go.disabled = false; App.fail(e); });
    } }, 'Add');
    close = App.sheet('Add to week ' + (t + 1), h('div', { class: 'form' }, App.field('Item', name), h('div', { class: 'row2' }, App.field('Price each ($)', price), App.field('How many', qty))),
      { actions: [h('button', { class: 'btn', onclick: () => close() }, 'Cancel'), go] });
    setTimeout(() => name.focus(), 300);
  }
  function removeExtra(x) {
    App.confirm('Remove ' + x.name + ' from the list?', 'Remove', true).then(ok => {
      if (ok) App.api('groceryExtra', { remove: x.id }).then(r => { KS.list = r.list; render(); }).catch(App.fail);
    });
  }

  /* ---------- price book ---------- */
  function priceEditor(it, after) {
    const price = h('input', { class: 'input', type: 'number', inputmode: 'decimal', step: '0.01', min: 0, value: it.price.toFixed(2) });
    const per = h('input', { class: 'input', type: 'number', inputmode: 'decimal', step: 'any', min: 0, value: it.perPack });
    const oh = h('input', { class: 'input', type: 'number', inputmode: 'decimal', step: 'any', min: 0, value: it.onHand || 0 });
    const log = ((KS.cat.priceLog || {})[it.key] || []).slice().reverse();
    let close;
    const save = h('button', { class: 'btn primary', onclick: () => {
      save.disabled = true;
      App.api('priceSet', { key: it.key, price: price.value, perPack: per.value, onHand: oh.value }).then(r => {
        KS.cat = r.catalog; close(); render(); if (App.mealPlanRender) App.mealPlanRender(); App.toast('Price saved. Totals updated.'); if (after) after();
      }).catch(e => { save.disabled = false; App.fail(e); });
    } }, 'Save');
    close = App.sheet(it.name, h('div', { class: 'form' },
      h('div', { class: 'row2' }, App.field('Price per package ($)', price), App.field('Package holds (' + it.unit + ')', per)),
      App.field('In the pantry right now (' + it.unit + ')', oh, 'Used before buying more. Leftovers are added here automatically when you start the next two weeks.'),
      it.notes ? h('p', { class: 'note' }, it.notes) : null,
      it.link ? h('a', { href: it.link, target: '_blank', rel: 'noopener' }, 'See it at Target ↗') : null,
      log.length ? h('div', null, h('div', { class: 'field-label' }, 'Price changes'),
        log.map(x => h('div', { class: 'small muted' }, D.fmt(x.d, { month: 'short', day: 'numeric' }) + ': ' + App.money(x.from) + ' → ' + App.money(x.to) + ' (' + App.nameOf(x.by) + ')'))) : null),
      { actions: [h('button', { class: 'btn', onclick: () => close() }, 'Cancel'), save] });
  }

  function priceBook() {
    const q = h('input', { class: 'input', type: 'search', placeholder: 'Search items…' });
    const box = h('div');
    const draw = () => {
      const term = q.value.trim().toLowerCase();
      const items = KS.cat.items.filter(i => !term || i.name.toLowerCase().includes(term) || i.cat.toLowerCase().includes(term));
      const by = {};
      items.forEach(i => (by[i.cat] = by[i.cat] || []).push(i));
      fill(box, Object.keys(by).sort().map(c => h('div', { class: 'aisle' }, h('div', { class: 'aisle-name' }, c),
        by[c].sort((a, b) => a.name.localeCompare(b.name)).map(i => h('button', { class: 'lib-row', onclick: () => priceEditor(i, draw) },
          h('span', null, i.name, i.onHand > 0 ? h('span', { class: 'tag soft', style: { marginLeft: '6px' } }, 'pantry ' + K.fmtQty(i.onHand, i.unit)) : null),
          h('span', { class: 'nowrap' }, h('b', null, App.money(i.price)), h('span', { class: 'muted small' }, ' / ' + i.perPack + ' ' + i.unit)))))),
        items.length ? null : h('div', { class: 'empty' }, 'No match.'));
    };
    q.addEventListener('input', draw);
    draw();
    App.sheet('Price book', h('div', { class: 'form' }, h('p', { class: 'hint', style: { margin: 0 } }, 'Prices as of ' + (KS.cat.config.pricesAsOf ? D.fmt(KS.cat.config.pricesAsOf, { month: 'short', day: 'numeric', year: 'numeric' }) : '—') + '. Tap any item to update its price in the store; every total updates right away.'), q, box), { full: true });
  }
  App.priceEditor = priceEditor;

  App.register({
    id: 'groceries', label: 'Groceries', icon: '🛒', img: 'icons/groceries.png',
    mount(el) { root = el; fill(root, h('div', { class: 'loading' }, 'Loading…')); },
    show() { if (st.loaded) render(); load(); }
  });
})();
