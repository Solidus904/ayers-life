/* Ayers Life — kitchen math shared by Meal Plan and Groceries.
 * Same model as the "Two-Week Grocery Budget" workbook:
 *   - each meal lists its ingredients in purchase units for one household serving group;
 *   - a plan slot uses  batch × servings ÷ meal.people  of every ingredient
 *     (batch 2 = cook tonight + leftovers, batch 0 = leftovers, nothing new);
 *   - each week buys whole packages only for what pantry stock + last week's leftovers don't cover.
 * The budget is checked against the checkout (whole packages), because that is the cash spent.
 */
(function (root) {
  'use strict';
  const K = {};
  K.SLOTS = [['B', 'Breakfast'], ['L', 'Lunch'], ['PL', 'Packed lunch'], ['S', 'Snack'], ['D', 'Dinner']];
  K.TYPE_OF = { B: 'Breakfast', L: 'Lunch', PL: 'Lunch', S: 'Snack', D: 'Dinner' };
  K.DAYS = 14;

  const r10 = n => Math.round(n * 1e10) / 1e10;
  const money = n => Math.round(n * 100) / 100;
  K.money = money;

  K.index = function (cat) {
    const items = {}, meals = {};
    (cat.items || []).forEach(i => { items[i.key] = i; });
    (cat.meals || []).forEach(m => { meals[m.id] = m; });
    return { items, meals };
  };
  K.unitCost = it => it && it.perPack > 0 ? it.price / it.perPack : 0;

  K.defaultServings = function (cat, slot) {
    const h = (cat.config && cat.config.household) || {};
    if (slot === 'PL') return 1;
    return h[slot] || 4;
  };
  /** How many "groups" of the meal a slot uses. */
  K.factor = function (cat, ix, slot, s) {
    if (!s || !s.m || !ix.meals[s.m]) return 0;
    const m = ix.meals[s.m];
    const n = s.n == null ? K.defaultServings(cat, slot) : s.n;
    const x = s.x == null ? 1 : s.x;
    return x * n / (m.people || 1);
  };
  K.slotsOf = day => K.SLOTS.map(s => s[0]).filter(k => k !== 'PL' || day.commute);

  /** Ingredient use by week: { sku: [week1, week2] } */
  K.uses = function (cat, plan, ix) {
    ix = ix || K.index(cat);
    const u = {};
    (plan.days || []).forEach((day, d) => {
      if (!day) return;
      const w = d < 7 ? 0 : 1;
      K.slotsOf(day).forEach(slot => {
        const s = day[slot], f = K.factor(cat, ix, slot, s);
        if (!f) return;
        ix.meals[s.m].ing.forEach(([sku, q]) => { (u[sku] = u[sku] || [0, 0])[w] += q * f; });
      });
    });
    return u;
  };

  /** Full shopping computation. */
  K.compute = function (cat, plan, opts) {
    opts = opts || {};
    const ix = K.index(cat), uses = K.uses(cat, plan, ix), have = plan.have || {};
    const lines = [];
    let cash = [0, 0], used = 0, leftValue = 0, missing = [];
    Object.keys(uses).forEach(key => {
      const it = ix.items[key];
      if (!it) { missing.push(key); return; }
      const use = uses[key], uc = K.unitCost(it);
      const line = { key, item: it, use: use.slice(), packs: [0, 0], cash: [0, 0], have: !!have[key] };
      if (line.have) {
        line.left = null;
      } else {
        let stock = Number(it.onHand) || 0;
        for (let w = 0; w < 2; w++) {
          if (use[w] > stock + 1e-9) line.packs[w] = Math.ceil(r10((use[w] - stock) / it.perPack));
          stock = Math.max(0, stock + line.packs[w] * it.perPack - use[w]);
          line.cash[w] = line.packs[w] * it.price;
          cash[w] += line.cash[w];
        }
        line.left = stock;
        leftValue += stock * uc;
      }
      line.usedValue = (use[0] + use[1]) * uc;
      used += line.usedValue;
      lines.push(line);
    });
    (plan.extras || []).forEach(x => {
      const w = x.trip === 1 ? 1 : 0, c = (Number(x.price) || 0) * (Number(x.qty) || 1);
      cash[w] += c;
    });
    const budget = Number((cat.config || {}).weeklyBudget) || 0;
    return {
      lines: lines.sort((a, b) => (a.item.cat || '').localeCompare(b.item.cat || '') || a.item.name.localeCompare(b.item.name)),
      cash: cash.map(money), total: money(cash[0] + cash[1]), used: money(used), leftValue: money(leftValue),
      budget, room: [money(budget - cash[0]), money(budget - cash[1])], missing
    };
  };

  /** Value of the food a single day's meals use (what those meals "cost"). */
  K.dayValue = function (cat, plan, d, ix) {
    ix = ix || K.index(cat);
    const day = plan.days[d];
    if (!day) return 0;
    let v = 0;
    K.slotsOf(day).forEach(slot => {
      const s = day[slot], f = K.factor(cat, ix, slot, s);
      if (f) ix.meals[s.m].ing.forEach(([sku, q]) => { v += q * f * K.unitCost(ix.items[sku]); });
    });
    return v;
  };
  K.mealServingCost = function (cat, m, ix) {
    ix = ix || K.index(cat);
    let v = 0;
    m.ing.forEach(([sku, q]) => { v += q * K.unitCost(ix.items[sku]); });
    return v / (m.people || 1);
  };

  const clone = o => JSON.parse(JSON.stringify(o));
  /** Change in two-week checkout if slot (d, slot) were set to s. */
  K.marginal = function (cat, plan, d, slot, s, base) {
    base = base || K.compute(cat, plan);
    const p = clone(plan);
    p.days[d] = p.days[d] || {};
    p.days[d][slot] = s;
    return money(K.compute(cat, p).total - base.total);
  };

  /**
   * Fill empty slots with the cheapest meals that keep each week inside the budget, with variety:
   * a meal can't repeat on back-to-back days (except planned leftovers) and dinners appear at most twice a week.
   */
  K.suggest = function (cat, plan) {
    const ix = K.index(cat), p = clone(plan), filled = [];
    const limits = { B: 3, L: 4, PL: 4, S: 4, D: 2 };
    for (let d = 0; d < K.DAYS; d++) {
      p.days[d] = p.days[d] || {};
      const day = p.days[d];
      K.slotsOf(day).forEach(slot => {
        if (day[slot] && day[slot].m) return;
        const type = K.TYPE_OF[slot];
        const w0 = d < 7 ? 0 : 7;
        const countInWeek = id => { let c = 0; for (let k = w0; k < w0 + 7; k++) { const x = p.days[k] && p.days[k][slot]; if (x && x.m === id && x.x !== 0) c++; } return c; };
        const prev = d > 0 && p.days[d - 1] && p.days[d - 1][slot];
        const base = K.compute(cat, p), budget = Number((cat.config || {}).weeklyBudget) || Infinity, w = d < 7 ? 0 : 1;
        const inCycle = id => p.days.filter(x => x && x[slot] && x[slot].m === id).length;
        let best = null;
        cat.meals.filter(m => m.type === type).forEach(m => {
          if (prev && prev.m === m.id) return;
          if (countInWeek(m.id) >= limits[slot]) return;
          const s = { m: m.id, x: 1, n: slot === 'PL' ? 1 : K.defaultServings(cat, slot) };
          const q = clone(p); q.days[d][slot] = s;
          const r = K.compute(cat, q);
          const delta = r.total - base.total;
          // Cheapest checkout first, then cheaper food; repeats cost extra so the two weeks stay varied.
          let score = delta + K.mealServingCost(cat, m, ix) * 0.25 + inCycle(m.id) * (slot === 'D' ? 8 : 1.5);
          if (r.cash[w] > budget) score += 1000;
          if (!best || score < best.score) best = { s, score, m };
        });
        if (best) { day[slot] = best.s; filled.push({ d, slot, meal: best.m.name }); }
      });
    }
    return { plan: p, filled, result: K.compute(cat, p) };
  };

  /** Snapshot saved when the list is finalized: packages per trip (prices stay live). */
  K.snapshot = function (cat, plan) {
    const r = K.compute(cat, plan);
    return {
      lines: r.lines.filter(l => !l.have && (l.packs[0] || l.packs[1])).map(l => ({ key: l.key, packs: l.packs, left: l.left })),
      extras: (plan.extras || []).slice(), estimate: r.cash, used: r.used
    };
  };

  /** Live cost of a finalized trip, using current prices. */
  K.tripTotal = function (cat, list, trip) {
    const ix = K.index(cat);
    let t = 0;
    list.lines.forEach(l => { const it = ix.items[l.key]; if (it) t += l.packs[trip] * it.price; });
    (list.extras || []).forEach(x => { if ((x.trip === 1 ? 1 : 0) === trip) t += (Number(x.price) || 0) * (Number(x.qty) || 1); });
    return money(t);
  };

  K.fmtQty = function (q, unit) {
    const r = Math.abs(q - Math.round(q)) < 0.05 ? String(Math.round(q)) : (Math.round(q * 10) / 10).toString();
    return r + ' ' + (unit || '');
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = K;
  else (root.App = root.App || {}).K = K;
})(typeof window !== 'undefined' ? window : globalThis);
