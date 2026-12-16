/*
 * Operator console: overview, families, problems, messages and the admin log.
 * Runs after the content page's script and reuses its globals: api(), esc(), toast(), selectTab(),
 * loadMetrics(). API: /admin/api/ops/* (server/src/routes/adminOps.ts).
 */
(() => {
  const q = (s, el = document) => el.querySelector(s);
  const qa = (s, el = document) => [...el.querySelectorAll(s)];

  const PLAN = {
    free: 'חינם',
    premium: 'פרימיום',
    founder: 'מייסדים',
    expired: 'פרימיום שפג',
  };
  const BILLING = { play: 'Google Play', manual: 'ידני (מנהל)', founder: 'מייסדים', revenuecat: 'RevenueCat' };
  const TX_TYPES = { task: 'משימה', redemption: 'הוצאה', bonus: 'בונוס', streak: 'רצף', daily: 'מתנה יומית' };
  const GRADE_NAMES = ['', "א'", "ב'", "ג'", "ד'", "ה'", "ו'"];
  const AUDIENCE = { parents: 'הורים', kids: 'ילדים', all: 'כולם' };
  const HEARD_FROM = {
    friend: 'חבר או חברה',
    class_group: 'קבוצת הורים בכיתה',
    facebook: 'פייסבוק',
    instagram: 'אינסטגרם',
    tiktok: 'טיקטוק',
    google: 'חיפוש בגוגל או ב-Play',
    school: 'מורה או בית ספר',
    other: 'אחר',
  };
  /** Family.signup: the "how did you hear" answer, the UTM tag and the platform (from 2.7.0). */
  function signupLine(s) {
    if (!s) return '—';
    const parts = [];
    if (s.heardFrom) parts.push(esc(HEARD_FROM[s.heardFrom] || s.heardFrom));
    const tag = [s.source, s.medium, s.campaign].filter(Boolean).join(' / ');
    if (tag) parts.push('<span dir="ltr">' + esc(tag) + '</span>');
    if (s.platform) parts.push(esc(s.platform));
    return parts.join(' · ') || '—';
  }

  const num = (n) => (n == null ? '—' : Number(n).toLocaleString('he-IL'));
  const date = (iso) => (iso ? new Date(iso).toLocaleDateString('he-IL') : '—');
  const dateTime = (iso) =>
    iso ? new Date(iso).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
  function since(iso) {
    if (!iso) return 'אף פעם';
    const mins = (Date.now() - Date.parse(iso)) / 60000;
    if (mins < 2) return 'עכשיו';
    if (mins < 60) return `לפני ${Math.round(mins)} דק׳`;
    const hours = mins / 60;
    if (hours < 24) return `לפני ${Math.round(hours)} שע׳`;
    const days = Math.floor(hours / 24);
    if (days === 1) return 'אתמול';
    if (days < 60) return `לפני ${days} ימים`;
    return date(iso);
  }
  const duration = (sec) => {
    const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
    return d ? `${d} ימים ${h} שע׳` : h ? `${h} שע׳ ${m} דק׳` : `${m} דק׳`;
  };
  /** Kids may have a shop avatar id instead of an emoji: show a neutral face for those. */
  const avatar = (a, role) => (a && !/^[\w-]+$/.test(a) ? a : role === 'kid' ? '🧒' : '🧑');
  const planChip = (p) => `<span class="plan plan-${esc(p)}">${esc(PLAN[p] || p || 'ללא')}</span>`;
  const loading = (el, label = 'טוען…') => { el.innerHTML = `<div class="loading">${esc(label)}</div>`; };
  const failed = (el, err) => { el.innerHTML = `<div class="loading">${esc(err.message || 'שגיאה')}</div>`; };
  const randomPin = () => String(Math.floor(1000 + Math.random() * 9000));
  function randomPassword() {
    const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    return 'kq-' + [...bytes].map((b) => abc[b % abc.length]).join('');
  }
  const ops = (path, opts = {}) =>
    api('/ops' + path, opts.body !== undefined ? { ...opts, body: JSON.stringify(opts.body) } : opts);

  // ─── dialog ──────────────────────────────────────────────────────────────────────────

  function dialogEl() {
    let d = q('#opsDlg');
    if (!d) {
      d = document.createElement('dialog');
      d.id = 'opsDlg';
      d.innerHTML = '<form class="dlg"></form>';
      document.body.appendChild(d);
    }
    return d;
  }

  function fieldHtml(f) {
    const id = 'of-' + f.name;
    const full = f.full ? ' full' : '';
    const help = f.help ? `<span class="hintx">${f.help}</span>` : '';
    if (f.type === 'checkbox') {
      return `<label class="check-row${full}"><input type="checkbox" name="${f.name}" id="${id}"${f.value ? ' checked' : ''}> ${esc(f.label)}</label>`;
    }
    let input;
    if (f.type === 'textarea') input = `<textarea name="${f.name}" id="${id}" maxlength="${f.max || 500}">${esc(f.value ?? '')}</textarea>`;
    else if (f.type === 'select') {
      input = `<select name="${f.name}" id="${id}">${f.options
        .map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(f.value ?? '') ? ' selected' : ''}>${esc(t)}</option>`)
        .join('')}</select>`;
    } else {
      input = `<input name="${f.name}" id="${id}" type="${f.type || 'text'}" value="${esc(f.value ?? '')}"${f.ltr ? ' dir="ltr"' : ''}${
        f.max ? ` maxlength="${f.max}"` : ''
      }${f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : ''} autocomplete="off"${f.required === false ? '' : ' required'}>`;
    }
    return `<label class="field${full}"><span>${esc(f.label)}</span>${input}${help}</label>`;
  }

  /**
   * Opens a form dialog. `onSubmit(values)` may throw: its message is shown in the dialog.
   * Resolves true when the form was submitted successfully.
   */
  function formDialog({ title, intro = '', fields = [], submit = 'שמירה', danger = false, onSubmit, onInput }) {
    const d = dialogEl();
    const f = q('form', d);
    f.innerHTML = `<h2>${esc(title)}</h2>${intro ? `<div class="muted" style="margin:-4px 0 12px">${intro}</div>` : ''}`
      + (fields.length ? `<div class="grid">${fields.map(fieldHtml).join('')}</div>` : '')
      + `<div class="dlg-acts"><div class="err" role="alert"></div><div style="display:flex;gap:8px">`
      + `<button class="btn" type="button" data-cancel>ביטול</button>`
      + `<button class="btn ${danger ? 'danger' : 'primary'}" type="submit">${esc(submit)}</button></div></div>`;
    const err = q('.err', f);
    const btn = q('button[type=submit]', f);
    return new Promise((resolve) => {
      let ok = false;
      q('[data-cancel]', f).onclick = () => d.close();
      f.oninput = onInput ? () => onInput(f) : null;
      f.onsubmit = async (e) => {
        e.preventDefault();
        const values = {};
        for (const el of f.elements) {
          if (!el.name) continue;
          values[el.name] = el.type === 'checkbox' ? el.checked : el.value;
        }
        btn.disabled = true;
        err.textContent = '';
        try {
          await onSubmit(values);
          ok = true;
          d.close();
        } catch (e2) {
          err.textContent = e2.message || 'שגיאה';
        } finally {
          btn.disabled = false;
        }
      };
      d.onclose = () => resolve(ok);
      if (onInput) onInput(f);
      d.showModal();
      const first = q('input:not([type=checkbox]),textarea,select', f);
      if (first) { first.focus(); if (first.select) first.select(); }
    });
  }

  // ─── routing ─────────────────────────────────────────────────────────────────────────

  const NAV = [
    ['overview', 'סקירה'],
    ['families', 'משפחות'],
    ['problems', 'תקלות'],
    ['messages', 'הודעות'],
    ['content', 'תוכן'],
    ['log', 'יומן פעולות'],
  ];

  function buildNav() {
    const nav = q('#mainNav');
    nav.innerHTML = NAV.map(([k, t]) => `<a href="#${k}" data-nav="${k}">${t}${k === 'problems' ? ' <span class="badge" id="probBadge" hidden></span>' : ''}</a>`).join('');
  }

  function show(sec) {
    qa('[data-sec]').forEach((el) => { el.hidden = el.dataset.sec !== sec; });
    const navKey = sec === 'family' ? 'families' : sec;
    qa('#mainNav a').forEach((a) => (a.dataset.nav === navKey ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
    window.scrollTo({ top: 0 });
  }

  function route() {
    const [name, arg] = (location.hash.slice(1) || 'overview').split('/');
    switch (name) {
      case 'families': show('families'); renderFamilies(); break;
      case 'family': show('family'); renderFamily(decodeURIComponent(arg || '')); break;
      case 'problems': show('problems'); renderProblems(); break;
      case 'messages': show('messages'); renderMessages(); break;
      case 'content': show('content'); selectTab(tab); break;
      case 'log': show('log'); renderLog(); break;
      default: show('overview'); renderOverview();
    }
  }

  async function refreshBadge() {
    try {
      const s = await ops('/system');
      const b = q('#probBadge');
      b.textContent = s.errors.last24h;
      b.hidden = !s.errors.last24h;
      b.title = `${s.errors.last24h} שגיאות שרת ב-24 השעות האחרונות`;
    } catch { /* the page shows its own error */ }
  }

  // ─── overview ────────────────────────────────────────────────────────────────────────

  async function renderOverview() {
    if (typeof loadMetrics === 'function') loadMetrics();
    const box = q('#sysPanel');
    const top = q('#sysAlerts');
    if (!box.children.length) loading(box);
    let s;
    try { s = await ops('/system'); } catch (e) { failed(top, e); box.innerHTML = ''; return; }
    const p = s.process, c = s.config, db = s.db;
    const alerts = [];
    if (!db.connected) alerts.push(['err', 'מסד הנתונים', 'השרת לא מחובר למסד הנתונים.']);
    if (s.errors.lastHour) alerts.push(['err', 'שגיאות', `${s.errors.lastHour} שגיאות שרת בשעה האחרונה. <a href="#problems">לפרטים</a>`]);
    else if (s.errors.last24h) alerts.push(['', 'שגיאות', `${s.errors.last24h} שגיאות שרת ב-24 השעות האחרונות. <a href="#problems">לפרטים</a>`]);
    if (c.pushDisabled) alerts.push(['err', 'התראות', 'PUSH_DISABLED פעיל: אף התראה לא נשלחת למכשירים.']);
    if (c.cronDisabled) alerts.push(['err', 'משימות מתוזמנות', 'CRON_DISABLED פעיל: תזכורות, סיכום שבועי וגיבוי לילי לא רצים.']);
    if (!c.mailer) alerts.push(['', 'מייל', 'SMTP לא מוגדר: הורים לא יקבלו קוד לאיפוס סיסמה. אפשר להגדיר להם סיסמה מדף המשפחה.']);
    if (!c.playBilling) alerts.push(['', 'תשלומים', 'Google Play Billing לא מוגדר: אי אפשר לאמת או לחדש מנויים.']);
    if (p.hostFreeMb < 120) alerts.push(['', 'זיכרון', `נשארו רק ${p.hostFreeMb} MB פנויים בשרת.`]);
    if (!alerts.length) alerts.push(['ok', 'הכול תקין', 'אין שגיאות ב-24 השעות האחרונות וכל השירותים מוגדרים.']);

    const flag = (on, yes, no) => `<span class="flag ${on ? 'good' : 'bad'}">${on ? yes : no}</span>`;
    top.innerHTML = `<div class="alerts">${alerts.map(([k, t, m]) => `<div class="alert ${k}"><b>${esc(t)}</b><span>${m}</span></div>`).join('')}</div>`;
    box.innerHTML = `
      <div class="cols">
        <div class="panel">
          <h3>השרת</h3>
          <div class="kv">
            <div><span>פועל מאז</span><b>${dateTime(p.startedAt)} (${duration(p.uptimeSec)})</b></div>
            <div><span>גרסת קוד (זמן בנייה)</span><b>${dateTime(p.builtAt)}</b></div>
            <div><span>זיכרון התהליך</span><b>${p.rssMb} MB (heap ${p.heapMb})</b></div>
            <div><span>זיכרון פנוי במכונה</span><b>${p.hostFreeMb} / ${p.hostTotalMb} MB</b></div>
            <div><span>עומס (1/5/15 דק׳)</span><b dir="ltr" style="text-align:end">${p.load.join(' · ')}</b></div>
            <div><span>Node · סביבה</span><b>${esc(p.node)} · ${esc(p.env)}</b></div>
          </div>
          <h3 style="margin-top:16px">שירותים</h3>
          <div class="kv">
            <div><span>התראות</span><b>${flag(!c.pushDisabled, 'פעילות', 'כבויות')}</b></div>
            <div><span>משימות מתוזמנות</span><b>${flag(!c.cronDisabled, 'פעילות', 'כבויות')}</b></div>
            <div><span>מייל (איפוס סיסמה)</span><b>${flag(c.mailer, 'מוגדר', 'לא מוגדר')}</b></div>
            <div><span>Google Play Billing</span><b>${flag(c.playBilling, 'מוגדר', 'לא מוגדר')}</b></div>
            <div><span>כניסה עם Google</span><b>${flag(c.googleSignIn, 'מוגדרת', 'לא מוגדרת')}</b></div>
            <div><span>גרסת אפליקציה בחנות</span><b>Android ${esc(c.storeVersionAndroid || '—')} · iOS ${esc(c.storeVersionIos || '—')}</b></div>
          </div>
        </div>
        <div class="panel">
          <h3>מסד הנתונים <small>${esc(db.name)}</small></h3>
          <div class="kv" style="margin-bottom:12px">
            <div><span>נתונים</span><b>${db.storage ? db.storage.dataMb + ' MB' : '—'}</b></div>
            <div><span>על הדיסק (+ אינדקסים)</span><b>${db.storage ? db.storage.storageMb + ' + ' + db.storage.indexMb + ' MB' : '—'}</b></div>
            <div><span>מסמכים</span><b>${db.storage ? num(db.storage.objects) : '—'}</b></div>
          </div>
          <div class="tablewrap" style="max-height:330px;overflow-y:auto"><table class="m">
            <tr><th>אוסף</th><th class="num">מסמכים</th><th class="num">גודל</th></tr>
            ${db.collections.map((x) => `<tr><td dir="ltr" style="text-align:start">${esc(x.name)}</td><td class="num">${num(x.count)}</td><td class="num">${x.sizeMb == null ? '—' : x.sizeMb + ' MB'}</td></tr>`).join('')}
          </table></div>
        </div>
      </div>`;
  }

  // ─── families list ───────────────────────────────────────────────────────────────────

  const famState = { q: '', plan: '', sort: 'new', page: 1 };
  let famTimer = 0;
  let famReq = 0;

  function initFamilies() {
    const sec = q('[data-sec=families]');
    sec.innerHTML = `
      <div class="filters">
        <input type="search" id="famQ" placeholder="חיפוש: שם משפחה, אימייל, שם ילד, שם משתמש או קוד משפחה" aria-label="חיפוש משפחות">
        <select id="famPlan" aria-label="סינון">
          <option value="">כל המשפחות</option>
          <option value="free">חינם</option>
          <option value="premium">פרימיום פעיל</option>
          <option value="play">משלמים ב-Google Play</option>
          <option value="founder">מייסדים</option>
          <option value="expired">פרימיום שפג</option>
          <option value="noKids">בלי ילדים</option>
          <option value="noParents">בלי הורים</option>
        </select>
        <select id="famSort" aria-label="מיון">
          <option value="new">חדשות קודם</option>
          <option value="active">פעילות לאחרונה</option>
          <option value="idle">לא פעילות הכי הרבה זמן</option>
          <option value="kids">הכי הרבה ילדים</option>
          <option value="old">ותיקות קודם</option>
          <option value="name">לפי שם</option>
        </select>
      </div>
      <div class="result-count" id="famCount"></div>
      <div class="list" id="famList"></div>
      <div class="pager" id="famPager"></div>`;
    q('#famQ').addEventListener('input', (e) => {
      clearTimeout(famTimer);
      famTimer = setTimeout(() => { famState.q = e.target.value.trim(); famState.page = 1; loadFamilies(); }, 300);
    });
    q('#famPlan').addEventListener('change', (e) => { famState.plan = e.target.value; famState.page = 1; loadFamilies(); });
    q('#famSort').addEventListener('change', (e) => { famState.sort = e.target.value; famState.page = 1; loadFamilies(); });
    q('#famPager').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-page]');
      if (b) { famState.page = Number(b.dataset.page); loadFamilies(); window.scrollTo({ top: 0 }); }
    });
  }

  function renderFamilies() {
    if (!q('#famList')) initFamilies();
    loadFamilies();
  }

  async function loadFamilies() {
    const list = q('#famList');
    const my = ++famReq;
    if (!list.children.length) loading(list);
    const params = new URLSearchParams({ q: famState.q, plan: famState.plan, sort: famState.sort, page: famState.page });
    let r;
    try { r = await ops('/families?' + params); } catch (e) { failed(list, e); return; }
    if (my !== famReq) return;
    q('#famCount').textContent = r.total ? `${num(r.total)} משפחות` : '';
    if (!r.items.length) {
      list.innerHTML = `<div class="empty">${famState.q ? 'לא נמצאו משפחות שמתאימות לחיפוש.' : 'אין משפחות.'}</div>`;
      q('#famPager').innerHTML = '';
      return;
    }
    list.innerHTML = r.items.map((f) => `
      <a class="fam" href="#family/${esc(f.id)}">
        <div>
          <div class="nm">${esc(f.name)} ${planChip(f.plan)}${f.billingSource === 'play' && f.plan === 'premium' ? '<span class="flag good">משלמים</span>' : ''}${!f.kids ? '<span class="flag">בלי ילדים</span>' : ''}</div>
          <div class="meta">
            <span>${f.parentEmails.map(esc).join(' · ') || 'אין הורה'}</span>
            ${f.kidNames.length ? `<span>ילדים: ${f.kidNames.map(esc).join(', ')}</span>` : ''}
          </div>
        </div>
        <div class="side">
          <b>${f.parents} הורים · ${f.kids} ילדים</b>
          <span>נרשמו ${date(f.createdAt)}</span>
          <span>פעילות אחרונה: ${since(f.lastSeen)}</span>
        </div>
      </a>`).join('');
    const pages = Math.ceil(r.total / r.pageSize);
    q('#famPager').innerHTML = pages > 1
      ? `<button class="btn small" data-page="${r.page - 1}" ${r.page <= 1 ? 'disabled' : ''}>הקודם</button><span class="muted">עמוד ${r.page} מתוך ${pages}</span><button class="btn small" data-page="${r.page + 1}" ${r.page >= pages ? 'disabled' : ''}>הבא</button>`
      : '';
  }

  // ─── one family ──────────────────────────────────────────────────────────────────────

  let current = null;

  async function renderFamily(id) {
    const sec = q('[data-sec=family]');
    if (!current || current.family.id !== id) loading(sec);
    try { current = await ops('/families/' + encodeURIComponent(id)); } catch (e) { failed(sec, e); current = null; return; }
    const { family: f, parents, kids, counts, recent, log } = current;
    const premiumLine = f.planState === 'premium' || f.planState === 'expired'
      ? (f.premiumUntil ? `עד ${date(f.premiumUntil)}` : 'ללא תאריך סיום') + (f.premiumWillRenew === true ? ' · מתחדש' : f.premiumWillRenew === false ? ' · לא יתחדש' : '')
      : '—';
    sec.innerHTML = `
      <a class="back" href="#families">→ כל המשפחות</a>
      <div class="panel">
        <div class="fhead">
          <h2>${esc(f.name)}</h2>${planChip(f.planState)}
          <span class="code" title="קוד משפחה (לכניסת ילדים)">${esc(f.inviteCode || '——')}</span>
          <span class="sp" style="flex:1"></span>
          <div class="toolbar">
            <button class="btn small" data-act="rename">שינוי שם</button>
            <button class="btn small" data-act="plan">שינוי מסלול</button>
            <button class="btn small" data-act="invite">קוד משפחה חדש</button>
            ${f.hasPlayPurchase ? '<button class="btn small" data-act="billing">רענון מ-Google Play</button>' : ''}
            <button class="btn small" data-act="push">שליחת התראה</button>
            <button class="btn small danger" data-act="delete">מחיקת המשפחה</button>
          </div>
        </div>
        <div class="kv" style="margin-top:14px">
          <div><span>נרשמו</span><b>${dateTime(f.createdAt)}</b></div>
          <div><span>מאיפה הגיעו</span><b>${signupLine(f.signup)}</b></div>
          <div><span>פרימיום</span><b>${premiumLine}</b></div>
          <div><span>מקור החיוב</span><b>${esc(BILLING[f.billingSource] || f.billingSource || '—')}${f.billingProductId ? ` · <span dir="ltr">${esc(f.billingProductId)}</span>` : ''}</b></div>
          <div><span>עדכון חיוב אחרון</span><b>${dateTime(f.billingUpdatedAt)}</b></div>
          <div><span>מזהה</span><b dir="ltr" style="text-align:end;font-size:12px">${esc(f.id)}</b></div>
          <div><span>תזכורת "הוסיפו ילד"</span><b>${f.kidReminderAt ? 'נשלחה ' + date(f.kidReminderAt) : 'לא נשלחה'}</b></div>
        </div>
        <div class="tiles" style="margin-top:14px">
          <div class="tile"><b>${counts.activeTasks}</b><span>משימות פעילות</span></div>
          <div class="tile${counts.pendingTasks ? ' hot' : ''}"><b>${counts.pendingTasks}</b><span>משימות מחכות לאישור</span></div>
          <div class="tile"><b>${num(counts.approvedTasks)}</b><span>משימות שאושרו</span></div>
          <div class="tile"><b>${counts.activeRewards}</b><span>פרסים פעילים</span></div>
          <div class="tile${counts.pendingRedemptions ? ' hot' : ''}"><b>${counts.pendingRedemptions}</b><span>פרסים מחכים לאישור</span></div>
          <div class="tile"><b>${counts.packsDone}</b><span>חבילות לימוד שהושלמו</span></div>
          <div class="tile"><b>${counts.customPacks}</b><span>חבילות שהמשפחה יצרה</span></div>
        </div>
      </div>

      <div class="panel">
        <h3>הורים <small>${parents.length}</small></h3>
        <div class="people">${parents.map(parentCard).join('') || '<div class="muted">אין הורים במשפחה.</div>'}</div>
      </div>

      <div class="panel">
        <h3>ילדים <small>${kids.length}</small></h3>
        <div class="people">${kids.map(kidCard).join('') || '<div class="muted">עוד לא נוספו ילדים.</div>'}</div>
      </div>

      <div class="cols">
        <div class="panel">
          <h3>פעילות אחרונה <small>נקודות שנצברו והוצאו</small></h3>
          ${recent.length ? `<div class="tablewrap"><table class="m">
            <tr><th>מתי</th><th>ילד/ה</th><th>מה</th><th class="num">נק׳</th></tr>
            ${recent.map((t) => `<tr><td>${dateTime(t.at)}</td><td>${esc(t.kid)}</td><td>${esc(t.description)} <small>${esc(TX_TYPES[t.type] || t.type)}</small></td><td class="num ${t.amount >= 0 ? 'pos' : 'neg'}" dir="ltr">${t.amount > 0 ? '+' : ''}${t.amount}</td></tr>`).join('')}
          </table></div>` : '<div class="muted">אין עדיין פעילות.</div>'}
        </div>
        <div class="panel">
          <h3>פעולות מנהל במשפחה</h3>
          ${log.length ? log.map((l) => `<div class="logrow"><div class="ln"><span class="muted small">${dateTime(l.at)}</span><span>${esc(l.summary)}</span></div></div>`).join('') : '<div class="muted">עוד לא בוצעו פעולות.</div>'}
        </div>
      </div>`;
  }

  const devicesText = (devs) =>
    devs.length ? devs.map((d) => `${d.platform === 'android' ? 'Android' : d.platform === 'ios' ? 'iPhone' : d.platform}`).join(', ') : 'אין (לא יקבל התראות)';

  function parentCard(p) {
    const login = [p.hasPassword ? 'סיסמה' : '', p.google ? 'Google' : ''].filter(Boolean).join(' + ') || '<span class="flag bad">אין דרך להתחבר</span>';
    return `<div class="person">
      <div class="top"><div class="av">${esc(avatar(p.avatar, 'parent'))}</div><div><div class="nm">${esc(p.displayName)}</div><div class="sub" dir="ltr" style="text-align:end">${esc(p.email || '—')}</div></div></div>
      <dl>
        <dt>כניסה</dt><dd>${login}${p.resetPending ? ' · <span class="flag">ביקש איפוס סיסמה</span>' : ''}</dd>
        <dt>התחבר לאחרונה</dt><dd>${since(p.lastLoginAt)}</dd>
        <dt>נרשם</dt><dd>${date(p.createdAt)}</dd>
        <dt>מכשירים</dt><dd>${devicesText(p.devices)}</dd>
      </dl>
      <div class="acts">
        <button class="btn small" data-act="editParent" data-id="${esc(p.id)}">עריכה</button>
        <button class="btn small" data-act="password" data-id="${esc(p.id)}">סיסמה חדשה</button>
        <button class="btn small danger" data-act="delUser" data-id="${esc(p.id)}">הסרה</button>
      </div>
    </div>`;
  }

  function kidCard(k) {
    return `<div class="person">
      <div class="top"><div class="av">${esc(avatar(k.avatar, 'kid'))}</div><div><div class="nm">${esc(k.displayName)}${k.hasPin ? '' : ' <span class="flag bad">אין PIN</span>'}</div><div class="sub">שם משתמש: <span dir="ltr">${esc(k.username || '—')}</span>${k.grade ? ` · כיתה ${GRADE_NAMES[k.grade]}` : ''}</div></div></div>
      <dl>
        <dt>נקודות</dt><dd><b>${num(k.points)}</b> · שלב ${k.level} · ${k.badges} תגים</dd>
        <dt>רצף</dt><dd>${k.streak} ימים${k.learningStreak ? ` · לימוד ${k.learningStreak}` : ''}</dd>
        <dt>צבר לאחרונה</dt><dd>${since(k.lastEarnedAt)} <span class="muted">(${num(k.transactions)} פעולות)</span></dd>
        ${k.pet ? `<dt>פיקו</dt><dd>${esc(k.pet.name)} · ${num(k.pet.xp)} XP</dd>` : ''}
        <dt>מכשירים</dt><dd>${devicesText(k.devices)}</dd>
      </dl>
      <div class="acts">
        <button class="btn small" data-act="editKid" data-id="${esc(k.id)}">עריכה</button>
        <button class="btn small" data-act="pin" data-id="${esc(k.id)}">PIN חדש</button>
        <button class="btn small" data-act="points" data-id="${esc(k.id)}">נקודות</button>
        <button class="btn small danger" data-act="delUser" data-id="${esc(k.id)}">מחיקה</button>
      </div>
    </div>`;
  }

  async function afterChange(msg) {
    toast(msg);
    await renderFamily(current.family.id);
  }

  const FAMILY_ACTIONS = {
    rename: () => formDialog({
      title: 'שינוי שם המשפחה',
      fields: [{ name: 'name', label: 'שם המשפחה', value: current.family.name, max: 60 }],
      onSubmit: async (v) => { await ops('/families/' + current.family.id, { method: 'PATCH', body: { name: v.name } }); await afterChange('השם עודכן'); },
    }),

    plan: () => {
      const f = current.family;
      const until = f.premiumUntil ? f.premiumUntil.slice(0, 10) : '';
      return formDialog({
        title: 'שינוי מסלול',
        intro: f.billingSource === 'play'
          ? '<div class="note">המשפחה משלמת ב-Google Play. פרימיום ידני גובר על המנוי בחנות עד שמחזירים ל"חינם". אחרי החזרה לחינם, רכישה או שחזור באפליקציה יפעילו שוב את המנוי.</div>'
          : 'פרימיום ידני מתאים למתנה, פיצוי או בדיקה. בלי תאריך סיום, הוא לא פג.',
        fields: [
          { name: 'plan', label: 'מסלול', type: 'select', value: f.plan === 'premium' ? 'premium' : f.plan || 'free', options: [['free', 'חינם'], ['premium', 'פרימיום (ידני)'], ['founder', 'מייסדים (פרימיום לתמיד)']] },
          { name: 'premiumUntil', label: 'פרימיום עד (לא חובה)', type: 'date', value: until, required: false },
        ],
        onInput: (form) => { form.elements.premiumUntil.closest('label').hidden = form.elements.plan.value !== 'premium'; },
        onSubmit: async (v) => {
          await ops('/families/' + f.id, { method: 'PATCH', body: { plan: v.plan, premiumUntil: v.plan === 'premium' ? v.premiumUntil || null : null } });
          await afterChange('המסלול עודכן');
        },
      });
    },

    invite: () => formDialog({
      title: 'קוד משפחה חדש',
      intro: `הקוד הנוכחי <b dir="ltr">${esc(current.family.inviteCode || '—')}</b> יפסיק לעבוד. ילדים שכבר מחוברים נשארים מחוברים, אבל בכניסה הבאה הם יצטרכו את הקוד החדש. מתאים כשקוד דלף.`,
      submit: 'יצירת קוד חדש',
      onSubmit: async () => {
        const r = await ops('/families/' + current.family.id + '/invite-code', { method: 'POST' });
        await afterChange('הקוד החדש: ' + r.inviteCode);
      },
    }),

    billing: async () => {
      try {
        const r = await ops('/families/' + current.family.id + '/billing-refresh', { method: 'POST' });
        await afterChange(`עודכן מ-Google Play: ${PLAN[r.plan] || r.plan}${r.premiumUntil ? ' עד ' + date(r.premiumUntil) : ''}`);
      } catch (e) { toast(e.message); }
    },

    push: () => formDialog({
      title: 'שליחת התראה למשפחה',
      intro: 'ההתראה מגיעה רק למכשירים שאישרו התראות (לא לאתר).',
      fields: [
        { name: 'audience', label: 'למי', type: 'select', value: 'parents', options: [['parents', 'להורים'], ['kids', 'לילדים'], ['all', 'לכולם']] },
        { name: 'title', label: 'כותרת', max: 60 },
        { name: 'body', label: 'תוכן', type: 'textarea', max: 240, full: true },
      ],
      submit: 'שליחה',
      onSubmit: async (v) => {
        const r = await ops('/families/' + current.family.id + '/push', { method: 'POST', body: v });
        await afterChange(`נשלח ל-${r.devices} מכשירים`);
      },
    }),

    delete: () => {
      const f = current.family;
      return formDialog({
        title: 'מחיקת המשפחה',
        intro: `<div class="note" style="background:#FFE1E2">זה מוחק לצמיתות את ${current.parents.length} ההורים, ${current.kids.length} הילדים וכל הנתונים שלהם (משימות, נקודות, פרסים, לימוד, פיקו). אי אפשר לבטל. אם המשפחה משלמת, המנוי ב-Google Play לא מבוטל מכאן.</div>`,
        fields: [{ name: 'confirmName', label: `כדי לאשר, הקלידו את שם המשפחה: ${f.name}`, full: true }],
        submit: 'מחיקה לצמיתות',
        danger: true,
        onSubmit: async (v) => {
          await ops('/families/' + f.id, { method: 'DELETE', body: { confirmName: v.confirmName } });
          current = null;
          toast('המשפחה נמחקה');
          location.hash = '#families';
        },
      });
    },

    editParent: (id) => {
      const p = current.parents.find((x) => x.id === id);
      return formDialog({
        title: 'עריכת הורה',
        intro: p.google ? 'ההורה מתחבר עם Google: שינוי האימייל כאן לא משנה את חשבון ה-Google שלו.' : '',
        fields: [
          { name: 'displayName', label: 'שם', value: p.displayName, max: 30 },
          { name: 'email', label: 'אימייל', type: 'email', value: p.email || '', ltr: true },
        ],
        onSubmit: async (v) => { await ops('/users/' + id, { method: 'PATCH', body: v }); await afterChange('נשמר'); },
      });
    },

    password: (id) => {
      const p = current.parents.find((x) => x.id === id);
      return formDialog({
        title: `סיסמה חדשה ל${p.displayName}`,
        intro: 'מגדירים סיסמה זמנית ומוסרים אותה להורה. הוא יכול לשנות אותה אחר כך בפרופיל. החיבורים הקיימים שלו נשארים.',
        fields: [{ name: 'password', label: 'סיסמה חדשה', value: randomPassword(), ltr: true, max: 128 }],
        submit: 'הגדרת הסיסמה',
        onSubmit: async (v) => {
          await ops('/users/' + id + '/password', { method: 'POST', body: v });
          let copied = false;
          try { await navigator.clipboard.writeText(v.password); copied = true; } catch { /* no clipboard access */ }
          await afterChange(copied ? 'הסיסמה הוגדרה והועתקה ללוח' : 'הסיסמה הוגדרה: ' + v.password);
        },
      });
    },

    editKid: (id) => {
      const k = current.kids.find((x) => x.id === id);
      return formDialog({
        title: 'עריכת ילד/ה',
        fields: [
          { name: 'displayName', label: 'שם', value: k.displayName, max: 30 },
          { name: 'grade', label: 'כיתה', type: 'select', value: k.grade || '', options: [['', 'לא הוגדרה'], ...[1, 2, 3, 4, 5, 6].map((g) => [g, 'כיתה ' + GRADE_NAMES[g]])] },
        ],
        onSubmit: async (v) => { await ops('/users/' + id, { method: 'PATCH', body: { displayName: v.displayName, grade: v.grade || null } }); await afterChange('נשמר'); },
      });
    },

    pin: (id) => {
      const k = current.kids.find((x) => x.id === id);
      return formDialog({
        title: `PIN חדש ל${k.displayName}`,
        intro: `לכניסה צריך: קוד משפחה <b dir="ltr">${esc(current.family.inviteCode || '—')}</b>, שם משתמש <b dir="ltr">${esc(k.username || '—')}</b> וה-PIN.`,
        fields: [{ name: 'pin', label: 'PIN (4 ספרות)', value: randomPin(), ltr: true, max: 8 }],
        submit: 'הגדרת PIN',
        onSubmit: async (v) => { await ops('/users/' + id + '/pin', { method: 'POST', body: v }); await afterChange('ה-PIN עודכן: ' + v.pin); },
      });
    },

    points: (id) => {
      const k = current.kids.find((x) => x.id === id);
      return formDialog({
        title: `נקודות ל${k.displayName}`,
        intro: `יש עכשיו <b>${num(k.points)}</b> נקודות. מספר חיובי מוסיף (גם XP), שלילי מוריד. הסיבה מופיעה להיסטוריה של הילד.`,
        fields: [
          { name: 'amount', label: 'כמה נקודות (למשל 50 או ‎-20)', type: 'number', ltr: true },
          { name: 'reason', label: 'סיבה', value: 'פיצוי על תקלה', max: 60 },
          { name: 'notify', label: 'לשלוח לילד התראה (רק כשמוסיפים)', type: 'checkbox', value: true, full: true },
        ],
        onSubmit: async (v) => {
          const r = await ops('/users/' + id + '/points', { method: 'POST', body: { amount: Number(v.amount), reason: v.reason, notify: v.notify } });
          await afterChange(`עודכן. יתרה חדשה: ${num(r.points)}`);
        },
      });
    },

    delUser: (id) => {
      const p = current.parents.find((x) => x.id === id);
      const k = current.kids.find((x) => x.id === id);
      const u = p || k;
      const intro = p
        ? current.parents.length < 2
          ? '<div class="note" style="background:#FFE1E2">זה ההורה היחיד במשפחה, לכן אי אפשר להסיר אותו לבד. כדי לסגור את החשבון, מחקו את המשפחה כולה.</div>'
          : `ההורה ${esc(p.displayName)} יוסר מהמשפחה והחשבון שלו יימחק. ההורה השני, הילדים והנתונים נשארים.`
        : `<div class="note" style="background:#FFE1E2">${esc(k.displayName)} יימחק/תימחק לצמיתות עם כל הנתונים: ${num(k.points)} נקודות, ההיסטוריה, המשימות שלו/ה, הלימוד ופיקו. אי אפשר לבטל.</div>`;
      return formDialog({
        title: p ? 'הסרת הורה' : 'מחיקת ילד/ה',
        intro,
        submit: p ? 'הסרה' : 'מחיקה לצמיתות',
        danger: true,
        onSubmit: async () => { await ops('/users/' + u.id, { method: 'DELETE' }); await afterChange(p ? 'ההורה הוסר' : 'נמחק'); },
      });
    },
  };

  function initFamily() {
    q('[data-sec=family]').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-act]');
      if (!b || !current) return;
      const fn = FAMILY_ACTIONS[b.dataset.act];
      if (fn) fn(b.dataset.id);
    });
  }

  // ─── problems ────────────────────────────────────────────────────────────────────────

  function initProblems() {
    const sec = q('[data-sec=problems]');
    sec.innerHTML = `
      <div class="panel">
        <h3>בדיקות תקינות הנתונים <span class="sp"></span><small id="chkAt"></small><button class="btn small" id="chkRun">בדיקה מחדש</button></h3>
        <div class="ops" id="chkList"></div>
      </div>
      <div class="panel">
        <h3>שגיאות ואזהרות מהשרת <span class="sp"></span><small id="errSince"></small><button class="btn small" id="errReload">רענון</button><button class="btn small" id="errClear">ניקוי</button></h3>
        <label class="small muted" style="display:flex;gap:6px;align-items:center;margin:-4px 0 8px"><input type="checkbox" id="errWarn"> להציג גם אזהרות</label>
        <div id="errList"></div>
      </div>`;
    q('#chkRun').onclick = loadChecks;
    q('#errReload').onclick = loadErrors;
    q('#errWarn').onchange = loadErrors;
    q('#errClear').onclick = async () => {
      if (!confirm('לנקות את רשימת השגיאות? (הלוג המלא נשאר ב-pm2)')) return;
      try { await ops('/errors', { method: 'DELETE' }); toast('נוקה'); loadErrors(); refreshBadge(); } catch (e) { toast(e.message); }
    };
    q('#chkList').addEventListener('click', async (e) => {
      const b = e.target.closest('button[data-fix]');
      if (!b) return;
      const check = (lastChecks || []).find((c) => c.id === b.dataset.fix);
      if (!check || !confirm(`${check.fix}: ${check.title} (${check.count})?\n\n${check.detail}`)) return;
      b.disabled = true;
      try { const r = await ops('/checks/' + check.id + '/fix', { method: 'POST' }); toast(`תוקנו ${num(r.fixed)} פריטים`); await loadChecks(); } catch (e2) { toast(e2.message); b.disabled = false; }
    });
  }

  let lastChecks = null;

  async function loadChecks() {
    const box = q('#chkList');
    loading(box, 'בודק את כל הנתונים… (כמה שניות)');
    let r;
    try { r = await ops('/checks'); } catch (e) { failed(box, e); return; }
    lastChecks = r.items;
    q('#chkAt').textContent = 'נבדק ' + dateTime(r.checkedAt);
    const order = { error: 0, warn: 1, info: 2 };
    const items = r.items.slice().sort((a, b) => (b.count > 0) - (a.count > 0) || order[a.severity] - order[b.severity]);
    const problems = items.filter((c) => c.count).length;
    box.innerHTML = (problems ? '' : '<div class="alert ok"><b>הכול תקין</b><span>לא נמצאו בעיות בנתונים.</span></div>')
      + items.map((c) => `
        <div class="check ${c.count ? 'sev-' + c.severity : 'clean'}">
          <div class="ttl">${esc(c.title)} <span class="count-pill${c.count && c.severity === 'error' ? ' bad' : ''}">${num(c.count)}</span><span class="sp"></span>
            ${c.count && c.fix ? `<button class="btn small" data-fix="${esc(c.id)}">${esc(c.fix)}</button>` : ''}</div>
          ${c.count ? `<div class="small muted">${esc(c.detail)}</div>
          <ul>${c.items.map((i) => `<li>${i.familyId ? `<a href="#family/${esc(i.familyId)}">${esc(i.label)}</a>` : esc(i.label)}</li>`).join('')}${c.count > c.items.length && c.id !== 'orphan-data' ? `<li class="muted">ועוד ${num(c.count - c.items.length)}…</li>` : ''}</ul>` : ''}
        </div>`).join('');
  }

  async function loadErrors() {
    const box = q('#errList');
    loading(box);
    let r;
    try { r = await ops('/errors'); } catch (e) { failed(box, e); return; }
    q('#errSince').textContent = 'מאז הפעלת השרת ' + dateTime(r.startedAt);
    const items = q('#errWarn').checked ? r.items : r.items.filter((x) => x.level === 'error');
    if (!items.length) { box.innerHTML = `<div class="muted">אין ${q('#errWarn').checked ? 'שגיאות או אזהרות' : 'שגיאות'} מאז שהשרת עלה. 🎉</div>`; return; }
    box.innerHTML = items.map((x) => {
      const [first, ...rest] = x.msg.split('\n');
      return `<div class="logrow">
        <div class="ln"><span class="lvl ${x.level}">${x.level}</span><span class="muted small">${dateTime(x.lastAt)}${x.count > 1 ? ` · ${x.count} פעמים (מאז ${dateTime(x.at)})` : ''}</span><span class="first">${esc(first)}</span></div>
        ${rest.length ? `<details><summary>פרטים</summary><pre class="stack">${esc(rest.join('\n'))}</pre></details>` : ''}
      </div>`;
    }).join('');
  }

  function renderProblems() {
    if (!q('#chkList')) initProblems();
    loadChecks();
    loadErrors();
    refreshBadge();
  }

  // ─── messages ────────────────────────────────────────────────────────────────────────

  let dryRun = null;

  function initMessages() {
    const sec = q('[data-sec=messages]');
    sec.innerHTML = `
      <div class="panel">
        <h3>הודעה לכל המשתמשים</h3>
        <p class="muted" style="margin:-4px 0 14px">התראת push לכל המכשירים שאישרו התראות. להודעה למשפחה אחת, פתחו את המשפחה ולחצו "שליחת התראה".</p>
        <div class="cols">
          <form id="bcForm" class="grid" style="grid-template-columns:1fr;align-content:start">
            <div class="field"><span>למי</span><div class="radios">
              <label><input type="radio" name="audience" value="parents" checked> כל ההורים</label>
              <label><input type="radio" name="audience" value="kids"> כל הילדים</label>
              <label><input type="radio" name="audience" value="all"> כולם</label>
            </div></div>
            <label class="field"><span>כותרת (עד 60 תווים)</span><input name="title" maxlength="60" required></label>
            <label class="field"><span>תוכן (עד 240 תווים)</span><textarea name="body" maxlength="240" required></textarea></label>
            <div class="dlg-acts" style="justify-content:flex-start">
              <button class="btn" type="button" id="bcCheck">כמה יקבלו?</button>
              <button class="btn primary" type="submit" id="bcSend" disabled>שליחה</button>
            </div>
            <div id="bcInfo" class="muted small"></div>
          </form>
          <div>
            <div class="small muted" style="margin-bottom:8px">כך זה ייראה בטלפון:</div>
            <div class="notif"><div class="ic"><svg><use href="#piko"/></svg></div><div style="min-width:0"><div class="app">KidsQuest · עכשיו</div><div class="t" id="bcPrevT">כותרת</div><div class="b" id="bcPrevB">תוכן ההודעה</div></div></div>
          </div>
        </div>
      </div>`;
    const f = q('#bcForm');
    const values = () => ({ audience: f.elements.audience.value, title: f.elements.title.value.trim(), body: f.elements.body.value.trim() });
    f.addEventListener('input', () => {
      const v = values();
      q('#bcPrevT').textContent = v.title || 'כותרת';
      q('#bcPrevB').textContent = v.body || 'תוכן ההודעה';
      dryRun = null;
      q('#bcSend').disabled = true;
      q('#bcInfo').textContent = '';
    });
    q('#bcCheck').onclick = async () => {
      const v = values();
      if (!v.title || !v.body) { q('#bcInfo').textContent = 'כתבו כותרת ותוכן.'; return; }
      try {
        const r = await ops('/broadcast', { method: 'POST', body: { ...v, send: false } });
        dryRun = { ...v, ...r };
        q('#bcInfo').textContent = `תגיע ל-${num(r.devices)} מכשירים של ${num(r.users)} ${AUDIENCE[v.audience]}${r.users > 0 && !r.devices ? ' (לאף אחד אין מכשיר רשום)' : ''}.`;
        q('#bcSend').disabled = !r.devices;
      } catch (e) { q('#bcInfo').textContent = e.message; }
    };
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = values();
      if (!dryRun || dryRun.title !== v.title || dryRun.body !== v.body || dryRun.audience !== v.audience) { q('#bcCheck').click(); return; }
      if (!confirm(`לשלוח עכשיו ל-${num(dryRun.devices)} מכשירים (${AUDIENCE[v.audience]})?\n\n${v.title}\n${v.body}\n\nאי אפשר לבטל אחרי השליחה.`)) return;
      q('#bcSend').disabled = true;
      try {
        const r = await ops('/broadcast', { method: 'POST', body: { ...v, send: true } });
        toast(`נשלח ל-${num(r.devices)} מכשירים`);
        f.reset();
        f.dispatchEvent(new Event('input'));
      } catch (e2) { q('#bcInfo').textContent = e2.message; q('#bcSend').disabled = false; }
    });
  }

  function renderMessages() {
    if (!q('#bcForm')) initMessages();
  }

  // ─── admin log ───────────────────────────────────────────────────────────────────────

  async function renderLog() {
    const sec = q('[data-sec=log]');
    sec.innerHTML = '<div class="panel"><h3>יומן פעולות מנהל <small>כל שינוי שנעשה מהמסך הזה (שנה אחורה)</small></h3><div id="logList"></div></div>';
    const box = q('#logList');
    loading(box);
    let r;
    try { r = await ops('/log'); } catch (e) { failed(box, e); return; }
    box.innerHTML = r.items.length
      ? `<div class="tablewrap"><table class="m"><tr><th>מתי</th><th>פעולה</th><th>משפחה</th></tr>${r.items.map((l) => `<tr><td style="white-space:nowrap">${dateTime(l.at)}</td><td style="text-align:start">${esc(l.summary)}</td><td>${l.familyId ? `<a href="#family/${esc(l.familyId)}">פתיחה</a>` : ''}</td></tr>`).join('')}</table></div>`
      : '<div class="muted">עוד לא בוצעו פעולות.</div>';
  }

  // ─── start ───────────────────────────────────────────────────────────────────────────

  let started = false;
  window.opsStart = () => {
    if (!started) {
      started = true;
      buildNav();
      initFamily();
      window.addEventListener('hashchange', route);
    }
    route();
    refreshBadge();
  };
})();
