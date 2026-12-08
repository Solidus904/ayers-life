/* Ayers Life — Fitness tab: daily check-in, side-by-side weekly scorecard, streaks, nudges, history. */
(function () {
  'use strict';
  const { h, fill, D } = App;
  const st = { entries: [], date: null, week: null, nudged: false, loaded: false, draft: null };
  let root;
  const TYPES = ['Walk', 'Run', 'Strength', 'Cycling', 'Yoga', 'HIIT', 'Swim', 'Sports', 'Class', 'Other'];

  const key = (date, p) => date + '|' + p;
  let index = {};
  function reindex() { index = {}; st.entries.forEach(x => { index[key(x.date, x.person)] = x; }); }
  const entry = (date, p) => index[key(date, p)];

  function load() {
    return App.api('fitLoad').then(r => {
      App.state.settings = r.settings;
      st.entries = r.entries; st.nudged = r.nudged; st.loaded = true;
      reindex(); render();
    }).catch(e => { if (!st.loaded) fill(root, h('div', { class: 'center-card' }, h('p', null, e.message), h('button', { class: 'btn', onclick: load }, 'Try again'))); else App.fail(e); });
  }

  /* ---------- scoring ---------- */
  const ws = () => App.state.settings.weekStart;
  function weekStats(p, wk) {
    const today = D.today(), end = D.add(wk, 6);
    let workouts = 0, stepDays = 0, stepSum = 0, stepCount = 0, weighIns = 0, lastWeight = null, hidden = false;
    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = D.add(wk, i), x = entry(d, p), goal = App.goalAt(p, 'steps', d);
      const steps = x && x.steps != null ? x.steps : null;
      if (x) {
        workouts += x.workouts || 0;
        if (x.weight != null) { weighIns++; lastWeight = x.weight; }
        if (x.weightHidden) { weighIns++; hidden = true; }
      }
      if (steps != null) { stepSum += steps; stepCount++; if (goal && steps >= goal) stepDays++; }
      days.push({ d, steps, goal, future: d > today });
    }
    return {
      workouts, workoutGoal: App.goalAt(p, 'workouts', end), stepDays, stepAvg: stepCount ? Math.round(stepSum / stepCount) : null,
      stepGoal: App.goalAt(p, 'steps', end), days, weighIns, lastWeight, hidden
    };
  }
  function weightBefore(p, date) {
    let best = null;
    st.entries.forEach(x => { if (x.person === p && x.weight != null && x.date < date && (!best || x.date > best.date)) best = x; });
    return best ? best.weight : null;
  }
  function workoutStreak(p) {
    const cur = D.weekStart(D.today(), ws());
    let wk = cur, n = 0;
    const s0 = weekStats(p, cur);
    if (!(s0.workoutGoal > 0)) return 0;
    if (s0.workouts < s0.workoutGoal) wk = D.add(cur, -7);   // this week isn't over yet — it doesn't break the streak
    for (let i = 0; i < 520; i++) {
      const s = weekStats(p, wk);
      if (!(s.workoutGoal > 0) || s.workouts < s.workoutGoal) break;
      n++; wk = D.add(wk, -7);
    }
    return n;
  }
  function stepStreak(p) {
    let d = D.today(), n = 0;
    const hit = day => { const x = entry(day, p), g = App.goalAt(p, 'steps', day); return !!(g && x && x.steps != null && x.steps >= g); };
    if (!hit(d)) d = D.add(d, -1);                            // today isn't over yet
    for (let i = 0; i < 2000 && hit(d); i++) { n++; d = D.add(d, -1); }
    return n;
  }

  /* ---------- rendering ---------- */
  function render() {
    if (!root || !st.loaded) return;
    fill(root, checkIn(), scorecard(), history(), recent());
  }

  function checkIn() {
    const me = App.state.me, today = D.today(), unit = App.state.settings.fitness.unit;
    const x = entry(st.date, me) || {};
    const d = st.draft && st.draft.date === st.date ? st.draft : (st.draft = {
      date: st.date, workouts: x.workouts || 0, workoutType: x.workoutType || '', steps: x.steps != null ? String(x.steps) : '',
      weight: x.weight != null ? String(x.weight) : '', note: x.note || '', photos: (x.photos || []).slice(), dirty: false
    });
    const mark = () => { d.dirty = true; saveBtn.disabled = false; saveBtn.textContent = 'Save check-in'; };

    const count = h('span', { class: 'count' }, d.workouts);
    const step = n => () => { d.workouts = Math.max(0, Math.min(9, d.workouts + n)); count.textContent = d.workouts; mark(); };
    const type = h('input', { class: 'input', list: 'wtypes', placeholder: 'Type (optional)', value: d.workoutType, maxlength: 60, oninput: e => { d.workoutType = e.target.value; mark(); } });
    const steps = h('input', { class: 'input', type: 'number', inputmode: 'numeric', min: 0, placeholder: 'e.g. 8500', value: d.steps, oninput: e => { d.steps = e.target.value; mark(); } });
    const weight = h('input', { class: 'input', type: 'number', inputmode: 'decimal', step: '0.1', placeholder: unit, value: d.weight, oninput: e => { d.weight = e.target.value; mark(); } });
    const note = h('input', { class: 'input', placeholder: 'How did it go? (optional)', value: d.note, maxlength: 500, oninput: e => { d.note = e.target.value; mark(); } });
    const shared = App.person(me).weightShared, other = App.other();

    const thumbs = h('div', { class: 'thumbs' });
    const drawThumbs = () => fill(thumbs, d.photos.map(id => h('div', { class: 'thumb' },
      h('button', { class: 'thumb-img', onclick: () => App.viewPhoto(id) }, App.photo(id)),
      h('button', { class: 'thumb-x', 'aria-label': 'Remove', onclick: () => { d.photos = d.photos.filter(p => p !== id); drawThumbs(); mark(); } }, '✕'))),
      d.photos.length < 6 ? h('label', { class: 'thumb add' }, '＋', h('span', null, 'Screenshot'),
        h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: e => addPhotos(e.target) })) : null);
    const addPhotos = input => {
      const files = Array.from(input.files || []).slice(0, 6 - d.photos.length);
      input.value = '';
      if (!files.length) return;
      App.toast('Uploading ' + files.length + ' photo' + (files.length > 1 ? 's' : '') + '…');
      files.reduce((p, f) => p.then(() => App.uploadPhoto(f).then(id => { d.photos.push(id); drawThumbs(); mark(); })), Promise.resolve())
        .then(() => App.toast('Photo added — tap Save'), App.fail);
    };
    drawThumbs();

    const saveBtn = h('button', { class: 'btn primary wide', disabled: !d.dirty }, d.dirty ? 'Save check-in' : (entry(st.date, me) ? 'Saved ✓' : 'Save check-in'));
    if (!entry(st.date, me)) saveBtn.disabled = false;
    saveBtn.addEventListener('click', () => {
      saveBtn.disabled = true; saveBtn.textContent = 'Saving…';
      App.api('fitSave', { entry: { date: d.date, workouts: d.workouts, workoutType: d.workoutType, steps: d.steps, weight: d.weight, note: d.note, photos: d.photos } })
        .then(r => {
          st.entries = st.entries.filter(e => !(e.date === d.date && e.person === me));
          if (r.entry) st.entries.push(r.entry);
          reindex(); st.draft = null; render(); App.toast('Check-in saved 💪');
        }).catch(e => { saveBtn.disabled = false; saveBtn.textContent = 'Save check-in'; App.fail(e); });
    });

    const dateNav = h('div', { class: 'date-nav' },
      h('button', { class: 'icon-btn', 'aria-label': 'Previous day', onclick: () => moveDate(-1) }, '‹'),
      h('div', { class: 'date-label' }, st.date === today ? 'Today' : st.date === D.add(today, -1) ? 'Yesterday' : D.fmt(st.date, { weekday: 'long' }),
        h('span', { class: 'muted small' }, D.fmt(st.date, { month: 'short', day: 'numeric' }))),
      h('button', { class: 'icon-btn', 'aria-label': 'Next day', disabled: st.date >= today, onclick: () => moveDate(1) }, '›'));

    return h('section', { class: 'card checkin' },
      h('div', { class: 'card-head' }, h('h3', null, 'My check-in'), dateNav),
      h('div', { class: 'ci-grid' },
        h('div', { class: 'ci-row' }, h('div', { class: 'ci-label' }, '🏋️ Workouts'),
          h('div', { class: 'stepper' }, h('button', { class: 'step-btn', 'aria-label': 'Fewer', onclick: step(-1) }, '−'), count, h('button', { class: 'step-btn', 'aria-label': 'More', onclick: step(1) }, '+'))),
        type,
        h('div', { class: 'ci-row' }, h('div', { class: 'ci-label' }, '👟 Steps'), steps),
        h('div', { class: 'ci-row' }, h('div', { class: 'ci-label' }, '⚖️ Weight'), h('div', { class: 'with-unit' }, weight, h('span', { class: 'unit' }, unit))),
        h('div', { class: 'hint' }, shared ? `Shared with ${other ? other.name : 'your partner'}.` : `🔒 Only you can see your weight in the app.`),
        note,
        h('div', { class: 'ci-label' }, '📸 Screenshots from your fitness apps'),
        thumbs),
      h('datalist', { id: 'wtypes' }, TYPES.map(t => h('option', { value: t }))),
      saveBtn);
  }

  function scorecard() {
    const today = D.today(), cur = D.weekStart(today, ws());
    const wk = st.week, isCur = wk === cur;
    const range = D.fmt(wk, { month: 'short', day: 'numeric' }) + ' – ' + D.fmt(D.add(wk, 6), { month: 'short', day: 'numeric' });
    const cols = App.users().map(p => personCol(p, wk, isCur, today));
    return h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h3', null, isCur ? 'This week' : 'Week of ' + D.fmt(wk, { month: 'short', day: 'numeric' })),
        h('div', { class: 'date-nav' },
          h('button', { class: 'icon-btn', 'aria-label': 'Previous week', onclick: () => { st.week = D.add(wk, -7); render(); } }, '‹'),
          h('div', { class: 'muted small' }, range),
          h('button', { class: 'icon-btn', 'aria-label': 'Next week', disabled: isCur, onclick: () => { st.week = D.add(wk, 7); render(); } }, '›'))),
      h('div', { class: 'score-cols' }, cols));
  }

  function personCol(p, wk, isCur, today) {
    const s = weekStats(p.id, wk), unit = App.state.settings.fitness.unit;
    const goal = s.workoutGoal || 0;
    let status = '', cls = '';
    if (goal > 0 && s.workouts >= goal) { status = 'Goal met ✓'; cls = 'good'; }
    else if (goal > 0 && isCur) {
      const elapsed = D.diff(wk, today) + 1, expected = Math.floor(goal * elapsed / 7);
      if (s.workouts >= expected) { status = 'On pace'; cls = 'ok'; } else { status = 'Behind pace'; cls = 'bad'; }
    } else if (goal > 0) { status = 'Missed'; cls = 'bad'; }
    const pct = goal > 0 ? Math.min(100, Math.round(100 * s.workouts / goal)) : 0;

    const maxSteps = Math.max(1, ...s.days.map(d => Math.max(d.steps || 0, d.goal || 0)));
    const bars = h('div', { class: 'mini-bars' }, s.days.map(d => {
      const hit = d.goal && d.steps != null && d.steps >= d.goal;
      return h('div', { class: 'mini', title: D.fmt(d.d) + ': ' + (d.steps == null ? 'not logged' : App.fmtNum(d.steps)) },
        h('div', { class: 'mini-track' },
          d.goal ? h('div', { class: 'mini-goal', style: { bottom: Math.round(100 * d.goal / maxSteps) + '%' } }) : null,
          h('div', { class: 'mini-fill' + (hit ? ' hit' : ''), style: { height: (d.steps ? Math.max(4, Math.round(100 * d.steps / maxSteps)) : 0) + '%', background: hit ? p.color : '' } })),
        h('div', { class: 'mini-day' + (d.d === today ? ' today' : '') }, D.fmt(d.d, { weekday: 'narrow' })));
    }));

    let weightBox;
    const wGoal = App.goalAt(p.id, 'weight', D.add(wk, 6));
    if (s.hidden || (p.id !== App.state.me && !p.weightShared)) {
      weightBox = h('div', { class: 'stat' }, h('div', { class: 'stat-label' }, '⚖️ Weight'), h('div', { class: 'stat-big' }, '🔒'),
        h('div', { class: 'muted small' }, s.weighIns ? 'Weighed in ✓' : 'No weigh-in yet'));
    } else if (s.lastWeight != null) {
      const before = weightBefore(p.id, wk);
      const ch = before != null ? Math.round((s.lastWeight - before) * 10) / 10 : null;
      const toGo = wGoal ? Math.round(Math.abs(s.lastWeight - wGoal) * 10) / 10 : null;
      weightBox = h('div', { class: 'stat' }, h('div', { class: 'stat-label' }, '⚖️ Weight'),
        h('div', { class: 'stat-big' }, s.lastWeight, h('small', null, ' ' + unit)),
        ch !== null ? h('div', { class: 'small ' + (ch === 0 ? 'muted' : (wGoal ? ((wGoal < before) === (ch < 0) ? 'good' : 'bad') : 'muted')) }, (ch > 0 ? '▲ ' : ch < 0 ? '▼ ' : '') + Math.abs(ch) + ' ' + unit + ' this week') : null,
        toGo !== null ? h('div', { class: 'muted small' }, toGo === 0 ? 'At goal 🎉' : toGo + ' ' + unit + ' to goal (' + wGoal + ')') : null);
    } else {
      weightBox = h('div', { class: 'stat' }, h('div', { class: 'stat-label' }, '⚖️ Weight'), h('div', { class: 'muted small' }, 'No weigh-in this week'),
        wGoal ? h('div', { class: 'muted small' }, 'Goal: ' + wGoal + ' ' + unit) : null);
    }

    const ws_ = workoutStreak(p.id), ss_ = stepStreak(p.id);
    const isOther = p.id !== App.state.me;
    return h('div', { class: 'score-col', style: { borderTopColor: p.color } },
      h('div', { class: 'score-name' }, h('span', { class: 'dot', style: { background: p.color } }), p.name),
      h('div', { class: 'stat' }, h('div', { class: 'stat-label' }, '🏋️ Workouts'),
        h('div', { class: 'stat-big' }, s.workouts, h('small', null, goal ? ' / ' + goal : '')),
        h('div', { class: 'progress' }, h('div', { style: { width: pct + '%', background: p.color } })),
        status ? h('div', { class: 'small ' + cls }, status) : null),
      h('div', { class: 'stat' }, h('div', { class: 'stat-label' }, '👟 Steps'), bars,
        h('div', { class: 'small' }, s.stepGoal ? `${s.stepDays} of 7 days ≥ ${App.fmtNum(s.stepGoal)}` : 'No step goal'),
        s.stepAvg != null ? h('div', { class: 'muted small' }, 'Avg ' + App.fmtNum(s.stepAvg) + ' / logged day') : null),
      weightBox,
      (ws_ || ss_) ? h('div', { class: 'streaks' },
        ws_ ? h('span', { class: 'streak' }, '🔥 ' + ws_ + '-week workout streak') : null,
        ss_ ? h('span', { class: 'streak' }, '👟 ' + ss_ + '-day step streak') : null) : null,
      isOther && wk === D.weekStart(D.today(), ws()) ? h('button', { class: 'btn small ghost wide', disabled: st.nudged, onclick: () => nudge(p) }, st.nudged ? 'Nudged today 👋' : '👋 Nudge ' + p.name) : null);
  }

  function history() {
    const cur = D.weekStart(D.today(), ws());
    const users = App.users();
    const rows = [];
    for (let i = 1; i <= 8; i++) {
      const wk = D.add(cur, -7 * i);
      rows.push(h('tr', null, h('td', null, D.fmt(wk, { month: 'short', day: 'numeric' })),
        users.map(p => {
          const s = weekStats(p.id, wk), met = s.workoutGoal > 0 && s.workouts >= s.workoutGoal;
          return [h('td', { class: met ? 'good' : (s.workouts ? '' : 'muted') }, s.workouts + (s.workoutGoal ? '/' + s.workoutGoal : '') + (met ? ' ✓' : '')),
            h('td', { class: 'muted' }, s.stepGoal ? s.stepDays + '/7' : '–')];
        })));
    }
    return h('details', { class: 'card hist' },
      h('summary', null, h('h3', null, 'Past 8 weeks')),
      h('table', { class: 'hist-table' },
        h('thead', null,
          h('tr', null, h('th', null, ''), users.map(p => h('th', { colspan: 2, style: { color: p.color } }, p.name))),
          h('tr', null, h('th', null, 'Week of'), users.map(() => [h('th', null, 'Workouts'), h('th', null, 'Step days')]))),
        h('tbody', null, rows)));
  }

  function recent() {
    const list = st.entries.slice().sort((a, b) => (b.date + b.updatedAt).localeCompare(a.date + a.updatedAt)).slice(0, 12);
    const unit = App.state.settings.fitness.unit;
    return h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h3', null, 'Recent check-ins')),
      list.length ? h('div', { class: 'recent' }, list.map(x => h('div', { class: 'rec', style: { borderLeftColor: App.colorOf(x.person) } },
        h('div', { class: 'rec-head' }, h('b', null, App.nameOf(x.person)), h('span', { class: 'muted small' }, ' · ' + D.fmt(x.date))),
        h('div', { class: 'rec-body' }, [
          x.workouts ? '🏋️ ' + x.workouts + (x.workoutType ? ' ' + x.workoutType : ' workout' + (x.workouts > 1 ? 's' : '')) : null,
          x.steps != null ? '👟 ' + App.fmtNum(x.steps) : null,
          x.weight != null ? '⚖️ ' + x.weight + ' ' + unit : x.weightHidden ? '⚖️ 🔒' : null
        ].filter(Boolean).join('   ')),
        x.note ? h('div', { class: 'rec-note' }, x.note) : null,
        x.photos && x.photos.length ? h('div', { class: 'thumbs small' }, x.photos.map(id => h('button', { class: 'thumb-img', onclick: () => App.viewPhoto(id) }, App.photo(id)))) : null)))
        : h('div', { class: 'empty' }, 'No check-ins yet. Log your first one above.'));
  }

  /* ---------- actions ---------- */
  function moveDate(n) {
    const t = D.today(), next = D.add(st.date, n);
    if (next > t) return;
    const go = () => { st.date = next; st.draft = null; render(); };
    if (st.draft && st.draft.dirty) App.confirm('You have unsaved changes for this day. Discard them?', 'Discard', true).then(ok => { if (ok) go(); });
    else go();
  }
  function nudge(p) {
    const msg = h('input', { class: 'input', placeholder: 'Add a message (optional)', maxlength: 200 });
    let close;
    const send = h('button', { class: 'btn primary', onclick: () => {
      send.disabled = true;
      App.api('nudge', { message: msg.value.trim() }).then(r => {
        st.nudged = true; close(); render();
        App.toast(r.emailed ? 'Nudge sent to ' + p.name + ' 👋' : 'Nudge recorded (add ' + p.name + "'s email in Settings so it reaches her)");
        if (r.warning) App.toast(r.warning, 'error');
      }).catch(e => { send.disabled = false; App.fail(e); });
    } }, 'Send nudge');
    close = App.sheet('Nudge ' + p.name, h('div', { class: 'form' }, h('p', { class: 'muted' }, p.name + ' gets an email reminder to log today. One nudge a day.'), msg),
      { actions: [h('button', { class: 'btn', onclick: () => close() }, 'Cancel'), send] });
  }

  App.register({
    id: 'fitness', label: 'Fitness', icon: '💪',
    mount(el) { root = el; st.date = D.today(); st.week = D.weekStart(D.today(), ws()); fill(root, h('div', { class: 'loading' }, 'Loading…')); },
    show() {
      if (st.date > D.today()) st.date = D.today();
      st.week = D.weekStart(st.week, ws());
      if (st.loaded) render();
      if (!(st.draft && st.draft.dirty)) load();
    }
  });
  App.fitness = { weekStats, workoutStreak, stepStreak, st, reindex };   // exposed for testing
})();
