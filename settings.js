/* Ayers Life — Settings: this phone, my goals, people, calendar defaults, general. */
(function () {
  'use strict';
  const { h, fill, D } = App;
  let root;

  const REM = [[-1, 'No reminder'], [0, 'At start time'], [10, '10 minutes before'], [30, '30 minutes before'], [60, '1 hour before'], [120, '2 hours before'], [1440, '1 day before']];
  const REM_ALL = [[-1, 'No reminder'], [360, 'Day before, 6 PM'], [720, 'Day before, noon'], [900, 'Day before, 9 AM'], [1800, '2 days before, 6 PM']];
  const opt = (list, val) => list.map(([v, l]) => h('option', { value: String(v), selected: String(v) === String(val) }, l));
  const field = App.field;
  const toggle = (label, checked) => { const i = h('input', { type: 'checkbox', checked }); return { el: h('label', { class: 'switch-row' }, h('span', null, label), i, h('span', { class: 'switch' })), input: i }; };

  function render() {
    const s = JSON.parse(JSON.stringify(App.state.settings));
    const me = App.state.me, mine = s.people.find(p => p.id === me), other = s.people.find(p => p.user && p.id !== me);
    const today = D.today(), unit = s.fitness.unit;

    // --- My goals ---
    const gW = h('input', { class: 'input', type: 'number', inputmode: 'numeric', min: 0, max: 21, value: App.goalAt(me, 'workouts', today) ?? '' });
    const gS = h('input', { class: 'input', type: 'number', inputmode: 'numeric', min: 0, step: 500, value: App.goalAt(me, 'steps', today) ?? '' });
    const gWt = h('input', { class: 'input', type: 'number', inputmode: 'decimal', step: '0.1', placeholder: 'Optional', value: App.goalAt(me, 'weight', today) ?? '' });
    const share = toggle(`Share my weight with ${other.name}`, mine.weightShared);

    // --- My workout rotation ---
    const rot = JSON.parse(JSON.stringify((s.fitness.rotation || {})[me] || []));
    const rotBox = h('div', { class: 'rot-edit' });
    const move = (i, d) => { const j = i + d; if (j < 0 || j >= rot.length) return; [rot[i], rot[j]] = [rot[j], rot[i]]; drawRot(); };
    const drawRot = () => fill(rotBox, rot.map((w, i) => h('div', { class: 'rot-item' },
      h('div', { class: 'row gap' }, h('span', { class: 'rot-num' }, i + 1),
        h('input', { class: 'input', value: w.name, placeholder: 'Workout name (e.g. Leg day)', maxlength: 60, oninput: e => { w.name = e.target.value; } }),
        h('button', { class: 'icon-btn small', 'aria-label': 'Move up', disabled: i === 0, onclick: () => move(i, -1) }, '↑'),
        h('button', { class: 'icon-btn small', 'aria-label': 'Move down', disabled: i === rot.length - 1, onclick: () => move(i, 1) }, '↓'),
        h('button', { class: 'icon-btn small', 'aria-label': 'Remove', onclick: () => { rot.splice(i, 1); drawRot(); } }, '🗑')),
      h('textarea', { class: 'input', rows: 2, placeholder: 'Exercises, sets and reps (optional)', maxlength: 1500, oninput: e => { w.details = e.target.value; } }, w.details || ''))),
      h('button', { class: 'btn small ghost', onclick: () => { rot.push({ name: '', details: '' }); drawRot(); } }, '+ Add workout'));
    drawRot();

    // --- People ---
    const peopleBox = h('div');
    const drawPeople = () => fill(peopleBox, s.people.map(p => {
      const name = h('input', { class: 'input', value: p.name, maxlength: 30, oninput: e => { p.name = e.target.value; } });
      const color = h('input', { type: 'color', class: 'color', value: p.color, oninput: e => { p.color = e.target.value; } });
      if (!p.user) return h('div', { class: 'person-card' },
        h('div', { class: 'row gap' }, color, name, h('button', { class: 'icon-btn', 'aria-label': 'Remove', onclick: () => { s.people = s.people.filter(x => x !== p); drawPeople(); } }, '🗑')),
        h('div', { class: 'hint' }, 'Calendar only (no sign-in)'));
      const email = h('input', { class: 'input', type: 'email', placeholder: 'Email address', value: p.email, oninput: e => { p.email = e.target.value.trim(); } });
      const t = toggle('Email when the calendar changes', p.notify);
      t.input.addEventListener('change', () => { p.notify = t.input.checked; });
      return h('div', { class: 'person-card', style: { borderLeftColor: p.color } },
        h('div', { class: 'row gap' }, color, name), email, t.el,
        h('div', { class: 'hint' }, p.id === me ? `You'll get an email when ${other.name} adds, changes or deletes an event.` : `${p.name} gets an email when you add, change or delete an event, and your nudges.`));
    }), h('button', { class: 'btn small ghost', onclick: () => { s.people.push({ name: 'New member', color: '#8C5A3C', user: false }); drawPeople(); } }, '+ Add family member (calendar only)'));
    drawPeople();
    const evName = h('input', { class: 'input', value: s.everyone.name, maxlength: 30, oninput: e => { s.everyone.name = e.target.value; } });
    const evColor = h('input', { type: 'color', class: 'color', value: s.everyone.color, oninput: e => { s.everyone.color = e.target.value; } });

    // --- Calendar & general ---
    const rem = h('select', { class: 'input' }, opt(REM.some(r => r[0] === s.calendar.reminder) ? REM : REM.concat([[s.calendar.reminder, s.calendar.reminder + ' min']]), s.calendar.reminder));
    const remAll = h('select', { class: 'input' }, opt(REM_ALL.some(r => r[0] === s.calendar.allDayReminder) ? REM_ALL : REM_ALL.concat([[s.calendar.allDayReminder, s.calendar.allDayReminder + ' min']]), s.calendar.allDayReminder));
    const appName = h('input', { class: 'input', value: s.appName, maxlength: 40 });
    const week = h('select', { class: 'input' }, opt([[0, 'Sunday'], [1, 'Monday']], s.weekStart));
    const unitSel = h('select', { class: 'input' }, opt([['lb', 'Pounds (lb)'], ['kg', 'Kilograms (kg)']], unit));

    const save = h('button', { class: 'btn primary wide' }, 'Save settings');
    save.addEventListener('click', () => {
      const num = (el, int) => el.value === '' ? null : (int ? Math.round(Number(el.value)) : Number(el.value));
      if (s.people.some(p => !p.name.trim())) return App.toast('Every person needs a name.', 'error');
      const bad = s.people.find(p => p.user && p.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email));
      if (bad) return App.toast(`Check ${bad.name}'s email address.`, 'error');
      mine.weightShared = share.input.checked;
      const payload = {
        version: App.state.settings.version,
        settings: {
          appName: appName.value.trim(), weekStart: Number(week.value), fitness: { unit: unitSel.value },
          calendar: { reminder: Number(rem.value), allDayReminder: Number(remAll.value) },
          everyone: s.everyone, people: s.people
        },
        goalsNow: { [me]: { workouts: num(gW, true), steps: num(gS, true), weight: num(gWt) } },
        rotation: { [me]: rot.filter(w => (w.name || '').trim()) }
      };
      save.disabled = true; save.textContent = 'Saving…';
      App.api('settingsSave', payload).then(r => {
        if (r.error === 'conflict') {
          App.state.settings = r.settings; render();
          return App.toast('Settings were changed on the other phone, so they were reloaded. Please make your change again.', 'error');
        }
        App.state.settings = r.settings;
        App.refreshShell(); App.tabs.forEach(t => { if (t.id !== 'settings') t.el = null; });
        render(); App.toast('Settings saved');
      }).catch(e => { save.disabled = false; save.textContent = 'Save settings'; App.fail(e); });
    });

    const otherGoals = h('div', { class: 'muted small' }, `${other.name}'s goals: ` +
      [App.goalAt(other.id, 'workouts', today) ? App.goalAt(other.id, 'workouts', today) + ' workouts/week' : null,
        App.goalAt(other.id, 'steps', today) ? App.fmtNum(App.goalAt(other.id, 'steps', today)) + ' steps/day' : null,
        other.weightShared && App.goalAt(other.id, 'weight', today) ? 'goal weight ' + App.goalAt(other.id, 'weight', today) + ' ' + unit : null].filter(Boolean).join(' · ') +
      `. Only ${other.name} can change them.`);

    fill(root,
      h('div', { class: 'page-head' }, h('button', { class: 'link', onclick: () => App.show(App.LS.get('al_tab') || 'calendar') }, '‹ Back'), h('h2', null, 'Settings')),
      h('section', { class: 'card' }, h('h3', null, 'This phone'),
        h('p', null, 'Signed in as ', h('b', null, h('span', { class: 'dot', style: { background: mine.color, marginRight: '6px' } }), mine.name), '.'),
        h('div', { class: 'row gap wrap' },
          h('button', { class: 'btn small', onclick: () => { App.LS.del('al_me'); App.boot(); } }, 'Switch person'),
          h('button', { class: 'btn small danger ghost', onclick: () => App.confirm('Sign out of this phone? You will need the household password to sign back in.', 'Sign out', true).then(ok => ok && App.signOut()) }, 'Sign out'))),
      h('section', { class: 'card' }, h('h3', null, 'My goals'),
        h('div', { class: 'row2' }, field('Workouts per week', gW), field('Steps per day', gS)),
        field('Goal weight (' + unit + ')', gWt),
        share.el,
        h('p', { class: 'hint' }, 'A new goal counts from today onward. Past weeks keep the goal they had at the time.'),
        otherGoals),
      h('section', { class: 'card' }, h('h3', null, 'My workout rotation'),
        h('p', { class: 'hint' }, 'Workouts in the order you do them. Fitness shows the next one each day. A missed day carries over, and "Rest day · skip" moves on to the next workout. It repeats from the top after the last one.'),
        rotBox),
      h('section', { class: 'card' }, h('h3', null, 'People'), peopleBox,
        h('div', { class: 'person-card' }, h('div', { class: 'row gap' }, evColor, evName), h('div', { class: 'hint' }, 'Label and color for events that are for everyone'))),
      h('section', { class: 'card' }, h('h3', null, 'Calendar'),
        field('Default reminder for timed events', rem),
        field('Default reminder for all-day events', remAll),
        h('p', { class: 'hint' }, 'Reminders pop up through the iPhone Calendar once the AYERSLife904 Google account is added to it (see the setup guide).')),
      h('section', { class: 'card' }, h('h3', null, 'General'),
        field('App name', appName), h('div', { class: 'row2' }, field('Week starts on', week), field('Weight unit', unitSel))),
      h('div', { class: 'save-bar' }, save),
      h('p', { class: 'muted small center' }, 'Version ' + App.version));
  }

  App.register({ id: 'settings', label: 'Settings', icon: '⚙', nav: false, mount(el) { root = el; }, show() { render(); } });
})();
