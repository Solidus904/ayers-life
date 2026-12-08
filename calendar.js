/* Ayers Life — Calendar tab: month and list views, event editor, "What's new" strip. */
(function () {
  'use strict';
  const { h, fill, D } = App;
  const st = { month: null, sel: null, view: App.LS.get('al_calview') || 'month', events: [], external: {}, activity: [], seen: 0, loaded: false };
  let root;

  const REPEATS = [['', 'Does not repeat'], ['daily', 'Every day'], ['weekly', 'Every week'], ['biweekly', 'Every 2 weeks'], ['monthly', 'Every month (same date)'], ['yearly', 'Every year']];
  const REPEAT_SHORT = { daily: 'Daily', weekly: 'Weekly', biweekly: 'Every 2 weeks', monthly: 'Monthly', yearly: 'Yearly' };
  const REMINDERS = [[-1, 'No reminder'], [0, 'At start time'], [10, '10 minutes before'], [30, '30 minutes before'], [60, '1 hour before'], [120, '2 hours before'], [1440, '1 day before'], [2880, '2 days before']];
  const ALLDAY_REMINDERS = [[-1, 'No reminder'], [360, 'Day before, 6 PM'], [720, 'Day before, noon'], [900, 'Day before, 9 AM'], [1800, '2 days before, 6 PM'], [10440, '1 week before, 6 PM']];

  /* ---------- recurring events → the days they appear on ---------- */
  function nthStart(ev, i) {
    if (!ev.repeat) return i === 0 ? ev.date : null;
    if (ev.repeat === 'daily') return D.add(ev.date, i);
    if (ev.repeat === 'weekly') return D.add(ev.date, 7 * i);
    if (ev.repeat === 'biweekly') return D.add(ev.date, 14 * i);
    const [y, m, d] = ev.date.split('-').map(Number);
    const months = ev.repeat === 'monthly' ? i : 12 * i;
    const first = new Date(Date.UTC(y, m - 1 + months, 1));
    const Y = first.getUTCFullYear(), M = first.getUTCMonth() + 1;
    if (d > D.daysIn(Y, M)) return { skip: `${Y}-${String(M).padStart(2, '0')}-01` };   // e.g. no Feb 30: skipped, like Google
    return `${Y}-${String(M).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  function occurrences(ev, from, to) {
    const span = ev.allDay ? Math.max(0, D.diff(ev.date, ev.endDate || ev.date)) : 0;
    const until = ev.until || '9999-12-31';
    const out = [];
    for (let i = 0; i < 3000; i++) {
      const s = nthStart(ev, i);
      if (s === null) break;
      if (typeof s === 'object') { if (s.skip > to) break; continue; }
      if (s > to || s > until) break;
      for (let k = 0; k <= span; k++) { const day = D.add(s, k); if (day >= from && day <= to) out.push({ day, start: s, ev }); }
    }
    return out;
  }
  function byDay(from, to) {
    const map = {};
    const all = st.events.concat(Object.values(st.external).flat());
    all.forEach(ev => occurrences(ev, from, to).forEach(o => (map[o.day] = map[o.day] || []).push(o)));
    Object.values(map).forEach(list => list.sort((a, b) =>
      (b.ev.allDay - a.ev.allDay) || (a.ev.start || '').localeCompare(b.ev.start || '') || a.ev.title.localeCompare(b.ev.title)));
    return map;
  }

  /* ---------- data ---------- */
  function gridRange() {
    const ws = App.state.settings.weekStart;
    const from = D.weekStart(st.month, ws);
    const last = D.add(D.addMonths(st.month, 1), -1);
    const to = D.add(D.weekStart(last, ws), 6);
    return { from, to };
  }
  function rangeKey(r) { return r.from + '_' + r.to; }

  function load() {
    const r = gridRange();
    return App.api('load', r).then(res => {
      App.state.settings = res.settings; App.state.today = res.today;
      st.events = res.events; st.activity = res.activity; st.seen = res.seen;
      st.external = {}; st.external[rangeKey(r)] = res.external;
      st.loaded = true;
      render();
    }).catch(e => { if (!st.loaded) fill(root, h('div', { class: 'center-card' }, h('p', null, e.message), h('button', { class: 'btn', onclick: load }, 'Try again'))); else App.fail(e); });
  }
  function ensureExternal() {
    const r = gridRange(), k = rangeKey(r);
    if (st.external[k]) return;
    st.external[k] = [];
    App.api('external', r).then(res => { st.external[k] = res.external; render(); }).catch(() => { delete st.external[k]; });
  }

  /* ---------- rendering ---------- */
  function unseen() {
    return st.activity.filter(a => a.area === 'calendar' && a.who && a.who !== App.state.me && a.id > st.seen);
  }

  function render() {
    if (!root || !st.loaded) return;
    const today = D.today();
    const news = unseen();
    App.setBadge('calendar', news.length);

    const strip = news.length ? h('div', { class: 'news' },
      h('div', { class: 'news-head' }, h('b', null, `What's new`), h('span', { class: 'pill' }, news.length)),
      news.slice(0, 4).map(a => h('div', { class: 'news-item' },
        h('span', { class: 'dot', style: { background: App.colorOf(a.who) } }),
        h('span', null, h('b', null, App.nameOf(a.who) || a.whoName), ' ' + a.text), h('span', { class: 'muted small nowrap' }, ' · ' + D.ago(a.at)))),
      news.length > 4 ? h('div', { class: 'muted small' }, `+ ${news.length - 4} more`) : null,
      h('div', { class: 'row gap' },
        h('button', { class: 'btn small primary', onclick: markSeen }, 'Got it'),
        h('button', { class: 'btn small ghost', onclick: showActivity }, 'All activity')))
      : h('div', { class: 'quiet-strip' }, h('button', { class: 'link', onclick: showActivity }, 'Recent activity ›'));

    const title = D.fmt(st.month, { month: 'long', year: 'numeric' });
    const bar = h('div', { class: 'cal-bar' + (st.view === 'list' ? ' list' : '') },
      h('button', { class: 'icon-btn', 'aria-label': 'Previous month', onclick: () => moveMonth(-1) }, '‹'),
      h('div', { class: 'cal-title' }, title),
      h('button', { class: 'icon-btn', 'aria-label': 'Next month', onclick: () => moveMonth(1) }, '›'),
      st.month.slice(0, 7) !== today.slice(0, 7) || st.sel !== today ? h('button', { class: 'btn small ghost', onclick: goToday }, 'Today') : null,
      h('div', { class: 'seg' },
        h('button', { class: st.view === 'month' ? 'on' : '', onclick: () => setView('month') }, 'Month'),
        h('button', { class: st.view === 'list' ? 'on' : '', onclick: () => setView('list') }, 'List')));

    const body = st.view === 'month' ? monthView(today) : listView(today);
    fill(root, strip, bar, body,
      h('button', { class: 'fab', 'aria-label': 'Add event', onclick: () => editor({ date: st.view === 'month' ? st.sel : today }) }, '+'));
  }

  function monthView(today) {
    const r = gridRange();
    const map = byDay(r.from, r.to);
    const ws = App.state.settings.weekStart;
    const names = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
    const head = h('div', { class: 'grid head' }, [0, 1, 2, 3, 4, 5, 6].map(i => h('div', null, names[(i + ws) % 7])));
    const cells = [];
    for (let d = r.from; d <= r.to; d = D.add(d, 1)) {
      const items = map[d] || [];
      const inMonth = d.slice(0, 7) === st.month.slice(0, 7);
      const day = d;
      cells.push(h('button', {
        class: 'cell' + (inMonth ? '' : ' out') + (d === today ? ' today' : '') + (d === st.sel ? ' sel' : ''),
        onclick: () => { st.sel = day; render(); }
      },
        h('span', { class: 'num' }, Number(d.slice(8))),
        h('span', { class: 'bars' }, items.slice(0, 3).map(o => h('span', { class: 'bar' + (o.ev.external ? ' ext' : ''), style: { background: App.colorOf(o.ev.for) } }))),
        items.length > 3 ? h('span', { class: 'more' }, '+' + (items.length - 3)) : null));
    }
    const sel = st.sel;
    const list = (byDay(sel, sel)[sel]) || [];
    return h('div', null,
      h('div', { class: 'cal-card' }, head, h('div', { class: 'grid' }, cells)),
      legend(),
      h('div', { class: 'day-head' }, D.fmt(sel, { weekday: 'long', month: 'long', day: 'numeric' }), sel === today ? h('span', { class: 'pill' }, 'Today') : null),
      list.length ? h('div', { class: 'ev-list' }, list.map(o => evRow(o)))
        : h('div', { class: 'empty' }, 'Nothing planned. ', h('button', { class: 'link', onclick: () => editor({ date: sel }) }, 'Add an event')));
  }

  function listView(today) {
    const to = D.add(today, 60);
    const map = byDay(today, to);
    const days = Object.keys(map).sort();
    if (!days.length) return h('div', { class: 'empty' }, 'Nothing in the next 60 days.');
    return h('div', null, days.map(d => h('div', null,
      h('div', { class: 'day-head' }, D.fmt(d, { weekday: 'long', month: 'short', day: 'numeric' }), d === today ? h('span', { class: 'pill' }, 'Today') : d === D.add(today, 1) ? h('span', { class: 'pill soft' }, 'Tomorrow') : null),
      h('div', { class: 'ev-list' }, map[d].map(o => evRow(o))))));
  }

  function legend() {
    const ids = App.people().map(p => p.id).concat(['all']);
    return h('div', { class: 'legend' }, ids.map(id => h('span', null, h('span', { class: 'dot', style: { background: App.colorOf(id) } }), App.nameOf(id))));
  }

  function timeLabel(o) {
    const ev = o.ev;
    if (ev.allDay) return ev.endDate && ev.endDate !== ev.date ? 'All day · ' + (D.diff(o.start, o.day) + 1) + '/' + (D.diff(ev.date, ev.endDate) + 1) : 'All day';
    return D.t12(ev.start) + (ev.endDate && ev.endDate !== ev.date ? ' → ' + D.fmt(D.add(o.start, D.diff(ev.date, ev.endDate)), { weekday: 'short' }) : '');
  }

  function evRow(o) {
    const ev = o.ev;
    return h('button', { class: 'ev', style: { borderLeftColor: App.colorOf(ev.for) }, onclick: () => details(o) },
      h('div', { class: 'ev-time' }, timeLabel(o)),
      h('div', { class: 'ev-main' },
        h('div', { class: 'ev-title' }, ev.title),
        h('div', { class: 'ev-sub' },
          ev.for !== 'all' ? h('span', { class: 'tag', style: { color: App.colorOf(ev.for), borderColor: App.colorOf(ev.for) } }, App.nameOf(ev.for)) : null,
          ev.repeat ? h('span', { class: 'muted' }, '↻ ' + REPEAT_SHORT[ev.repeat]) : null,
          ev.external ? h('span', { class: 'muted' }, ' 📱 phone calendar') : null,
          ev.location ? h('span', { class: 'muted' }, ' 📍 ' + ev.location) : null)));
  }

  /* ---------- details & editor ---------- */
  function details(o) {
    const ev = o.ev;
    const whenText = ev.allDay
      ? D.fmt(ev.date, { weekday: 'long', month: 'long', day: 'numeric' }) + (ev.endDate !== ev.date ? ' – ' + D.fmt(ev.endDate, { weekday: 'long', month: 'long', day: 'numeric' }) : '') + ' · all day'
      : D.fmt(o.start, { weekday: 'long', month: 'long', day: 'numeric' }) + ' · ' + D.t12(ev.start) + ' – ' + (ev.endDate !== ev.date ? D.fmt(D.add(o.start, D.diff(ev.date, ev.endDate)), { weekday: 'short', month: 'short', day: 'numeric' }) + ' ' : '') + D.t12(ev.end);
    const rem = (ev.allDay ? ALLDAY_REMINDERS : REMINDERS).find(r => r[0] === ev.reminder);
    const body = h('div', { class: 'details' },
      h('div', { class: 'det-title', style: { borderLeftColor: App.colorOf(ev.for) } }, ev.title),
      line('🕒', whenText),
      ev.repeat ? line('↻', REPEAT_SHORT[ev.repeat] + (ev.until ? ' until ' + D.fmt(ev.until, { month: 'short', day: 'numeric', year: 'numeric' }) : '') + (o.start !== ev.date ? ' (first: ' + D.fmt(ev.date, { month: 'short', day: 'numeric' }) + ')' : '')) : null,
      line('👤', 'For ' + App.nameOf(ev.for)),
      ev.location ? line('📍', h('a', { href: 'https://maps.apple.com/?q=' + encodeURIComponent(ev.location), target: '_blank', rel: 'noopener' }, ev.location)) : null,
      ev.notes ? line('📝', h('span', { class: 'pre' }, ev.notes)) : null,
      !ev.external ? line('🔔', rem ? rem[1] : (ev.reminder < 0 ? 'No reminder' : ev.reminder + ' min before')) : null,
      ev.external ? h('p', { class: 'note' }, 'This was added in the phone calendar, so it can only be changed there.')
        : h('p', { class: 'muted small' }, 'Added by ' + App.nameOf(ev.addedBy) + ' · ' + D.ago(ev.addedAt) +
          (ev.updatedBy && ev.updatedAt !== ev.addedAt ? ' · edited by ' + App.nameOf(ev.updatedBy) + ' ' + D.ago(ev.updatedAt) : '')),
      ev.syncError ? h('p', { class: 'note warn' }, 'The phone calendar copy of this event failed. Open it and tap Save to try again.') : null);
    let close;
    const actions = ev.external ? null : [
      h('button', { class: 'btn danger ghost', onclick: () => { close(); remove(ev); } }, 'Delete'),
      h('button', { class: 'btn primary', onclick: () => { close(); editor(ev); } }, 'Edit')];
    close = App.sheet('Event', body, { actions });
  }
  function line(icon, content) { return h('div', { class: 'det-line' }, h('span', { class: 'det-icon' }, icon), h('div', null, content)); }

  function remove(ev) {
    App.confirm(ev.repeat ? `Delete "${ev.title}" and all of its repeats?` : `Delete "${ev.title}"?`, 'Delete', true).then(ok => {
      if (!ok) return;
      App.api('eventDelete', { id: ev.id }).then(r => {
        st.events = st.events.filter(e => e.id !== ev.id);
        render(); App.toast('Deleted');
        if (r.warning) App.toast(r.warning, 'error');
      }).catch(App.fail);
    });
  }

  function opt(list, val) { return list.map(([v, label]) => h('option', { value: String(v), selected: String(v) === String(val) }, label)); }

  function editor(ev) {
    const s = App.state.settings;
    const isNew = !ev.id;
    const e = Object.assign({ title: '', for: 'all', date: D.today(), allDay: false, start: '', end: '', endDate: '', repeat: '', until: '', location: '', notes: '', reminder: null }, ev);
    if (!e.start && !e.allDay) e.start = nextHalfHour();
    if (!e.endDate) e.endDate = e.date;

    const title = h('input', { class: 'input', placeholder: 'What is it?', value: e.title, maxlength: 120 });
    let forVal = e.for;
    const forBtns = h('div', { class: 'chips' });
    const drawFor = () => fill(forBtns, App.people().map(p => p.id).concat(['all']).map(id =>
      h('button', { type: 'button', class: 'chip' + (forVal === id ? ' on' : ''), style: forVal === id ? { background: App.colorOf(id), borderColor: App.colorOf(id), color: App.textOn(App.colorOf(id)) } : { borderColor: App.colorOf(id) }, onclick: () => { forVal = id; drawFor(); } }, App.nameOf(id))));
    drawFor();
    const allDay = h('input', { type: 'checkbox', checked: e.allDay });
    const date = h('input', { type: 'date', class: 'input', value: e.date });
    const start = h('input', { type: 'time', class: 'input', value: e.start || '' });
    const end = h('input', { type: 'time', class: 'input', value: e.end || '' });
    const endDate = h('input', { type: 'date', class: 'input', value: e.endDate });
    const repeat = h('select', { class: 'input' }, opt(REPEATS, e.repeat));
    const until = h('input', { type: 'date', class: 'input', value: e.until || '' });
    const reminder = h('select', { class: 'input' });
    const location = h('input', { class: 'input', placeholder: 'Optional', value: e.location, maxlength: 200 });
    const notes = h('textarea', { class: 'input', rows: 3, placeholder: 'Optional', maxlength: 2000 }, e.notes);
    const err = h('div', { class: 'form-error' });

    const timeRow = h('div', { class: 'row2' }, field('Starts', start), field('Ends', end));
    const endDateField = field('Ends on', endDate);
    const untilField = field('Repeat until (optional)', until);
    let remVal = (e.reminder === null || e.reminder === undefined) ? (e.allDay ? s.calendar.allDayReminder : s.calendar.reminder) : e.reminder;
    const drawRem = () => {
      const list = allDay.checked ? ALLDAY_REMINDERS : REMINDERS;
      fill(reminder, opt(list.some(x => x[0] === remVal) ? list : list.concat([[remVal, remVal + ' minutes before']]), remVal));
    };
    reminder.addEventListener('change', () => { remVal = Number(reminder.value); });
    const sync = () => {
      timeRow.hidden = allDay.checked;
      untilField.hidden = !repeat.value;
      endDateField.hidden = !!repeat.value && allDay.checked;
      if (endDate.value < date.value) endDate.value = date.value;
    };
    allDay.addEventListener('change', () => { remVal = allDay.checked ? s.calendar.allDayReminder : s.calendar.reminder; drawRem(); });
    drawRem();
    allDay.addEventListener('change', sync); repeat.addEventListener('change', sync);
    date.addEventListener('change', () => { if (endDate.value < date.value || isNew) endDate.value = date.value; });
    // Moving the start time moves the end time with it, keeping the same length.
    const mins = hm => { const [H, M] = hm.split(':').map(Number); return H * 60 + M; };
    let length = e.start && e.end && e.end > e.start ? mins(e.end) - mins(e.start) : 60;
    start.addEventListener('change', () => { if (start.value) end.value = plusMinutes(start.value, length); });
    end.addEventListener('change', () => { if (start.value && end.value > start.value) length = mins(end.value) - mins(start.value); });
    if (!e.end && e.start) end.value = plusMinutes(e.start, length);
    sync();

    const body = h('div', { class: 'form' },
      field('Title', title),
      field('Who is it for?', forBtns),
      h('label', { class: 'switch-row' }, h('span', null, 'All day'), allDay, h('span', { class: 'switch' })),
      field('Date', date), timeRow, endDateField,
      field('Repeat', repeat), untilField,
      field('Phone reminder', reminder),
      field('Location', location), field('Notes', notes), err);

    let close;
    const save = h('button', { class: 'btn primary' }, isNew ? 'Add event' : 'Save changes');
    save.addEventListener('click', () => {
      err.textContent = '';
      if (!title.value.trim()) { err.textContent = 'Please give it a title.'; title.focus(); return; }
      if (!allDay.checked && !start.value) { err.textContent = 'Please pick a start time.'; return; }
      const payload = {
        id: e.id || '', title: title.value.trim(), for: forVal, date: date.value, allDay: allDay.checked,
        start: allDay.checked ? '' : start.value, end: allDay.checked ? '' : end.value, endDate: endDate.value || date.value,
        repeat: repeat.value, until: repeat.value ? until.value : '', reminder: Number(reminder.value),
        location: location.value.trim(), notes: notes.value.trim()
      };
      save.disabled = true; save.textContent = 'Saving…';
      App.api('eventSave', { event: payload }).then(r => {
        if (r.error) throw new Error(r.error);
        const i = st.events.findIndex(x => x.id === r.event.id);
        if (i >= 0) st.events[i] = r.event; else st.events.push(r.event);
        st.sel = r.event.date;
        if (st.view === 'month' && r.event.date.slice(0, 7) !== st.month.slice(0, 7)) { st.month = D.monthStart(r.event.date); ensureExternal(); }
        close(); render();
        App.toast(isNew ? 'Added' + (App.other() && App.other().email ? ' · ' + App.other().name + ' will get an email' : '') : 'Saved');
        if (r.warning) App.toast(r.warning, 'error');
      }).catch(x => { save.disabled = false; save.textContent = isNew ? 'Add event' : 'Save changes'; err.textContent = x.message; });
    });
    close = App.sheet(isNew ? 'New event' : 'Edit event', body, { actions: [h('button', { class: 'btn', onclick: () => close() }, 'Cancel'), save], full: true });
    if (isNew) setTimeout(() => title.focus(), 300);
  }

  function field(label, input) { return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), input); }
  function plusMinutes(hm, n) { const [H, M] = hm.split(':').map(Number); const t = Math.min(23 * 60 + 59, H * 60 + M + n); return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); }
  function nextHalfHour() { const p = D.nowStamp().slice(11).split(':').map(Number); let t = p[0] * 60 + p[1]; t = Math.min(23 * 60, Math.ceil((t + 1) / 30) * 30); return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); }

  /* ---------- actions ---------- */
  function moveMonth(n) { st.month = D.addMonths(st.month, n); st.sel = st.month.slice(0, 7) === D.today().slice(0, 7) ? D.today() : st.month; ensureExternal(); render(); }
  function goToday() { st.month = D.monthStart(D.today()); st.sel = D.today(); ensureExternal(); render(); }
  function setView(v) { st.view = v; App.LS.set('al_calview', v); render(); }
  function markSeen() {
    const top = st.activity.reduce((m, a) => Math.max(m, a.id), st.seen);
    st.seen = top; render();
    App.api('seen', { upTo: top }).catch(App.fail);
  }
  function showActivity() {
    App.api('activity', { n: 60 }).then(r => {
      App.sheet('Recent activity', h('div', { class: 'act-list' }, r.activity.length ? r.activity.map(a =>
        h('div', { class: 'act' + (a.who !== App.state.me && a.id > st.seen ? ' new' : '') },
          h('span', { class: 'dot', style: { background: App.colorOf(a.who) } }),
          h('div', null, h('b', null, App.nameOf(a.who) || a.whoName), ' ' + a.text, h('div', { class: 'muted small' }, (a.area === 'fitness' ? '💪 ' : '📅 ') + D.ago(a.at))))) : h('div', { class: 'empty' }, 'Nothing yet.')), { full: true });
    }).catch(App.fail);
  }

  App.register({
    id: 'calendar', label: 'Calendar', icon: '📅',
    mount(el) { root = el; st.month = D.monthStart(D.today()); st.sel = D.today(); fill(root, h('div', { class: 'loading' }, 'Loading…')); },
    show() { if (st.loaded) render(); load(); }
  });
  App.calendar = { occurrences };   // exposed for testing
})();
