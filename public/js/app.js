/* App UI: state, routing and every page. Loaded last; depends on the data/ files and migrations.js. */
/* ---- state ---- */
const GONE = new Set(
  (() => {
    try {
      return JSON.parse(localStorage.getItem('ukec_gone')) || [];
    } catch (e) {
      return [];
    }
  })(),
);
const goneSave = () => {
  try {
    localStorage.setItem('ukec_gone', JSON.stringify([...GONE]));
  } catch (e) {}
};
const COLS = ['tasks', 'sponsors', 'log', 'avail', 'inits', 'profiles', 'gloss', 'links', 'events'];
let S = {
    tasks: BAK.tasks,
    sponsors: BAK.sponsors,
    log: [],
    avail: [],
    inits: [],
    profiles: BAK.profiles,
    gloss: GLOSS,
    events: typeof EVENTS_SEED !== 'undefined' ? EVENTS_SEED.map((x) => ({ ...x })) : [],
  },
  DB = null,
  ME = rn(localStorage.getItem('ukec_me') || '');
try {
  const l = JSON.parse(localStorage.getItem('ukec_state4'));
  if (l && l.tasks) S = { ...S, ...l };
} catch (e) {}
try {
  const pr = JSON.parse(localStorage.getItem('ukec_profiles'));
  if (Array.isArray(pr)) S.profiles = pr;
} catch (e) {}
if (!S.sponsors || !S.sponsors.some((x) => x.eng)) S.sponsors = BAK.sponsors;
S.gloss = S.gloss || GLOSS;
S.avail = S.avail || [];
S.links = S.links || [];
S.inits = S.inits || [];
S.profiles = S.profiles || [];
if (!S.events || !S.events.length) {
  S.events = typeof EVENTS_SEED !== 'undefined' ? EVENTS_SEED.map((x) => ({ ...x })) : [];
}
COLS.forEach((k) => (S[k] = rn(S[k])));
S.tasks = mgT(S.tasks).list;
S.sponsors = S.sponsors.map(mgS);
S.gloss = mgG(S.gloss);
COLS.forEach((k) => (S[k] = S[k].filter((o) => !GONE.has(k + ':' + o.id))));
const INIT_MAP = new Map(),
  INIT_IDX = new Map(),
  DEFPROF_MAP = new Map(DEFPROF.map((p) => [p.id, p])),
  PPL_SET = new Set(PPL.map((p) => p[0])),
  PPL_MAP = new Map(PPL),
  TIER_IDX = new Map(TIERS.map((t, i) => [t, i]));
function rebuildInitIndex() {
  INIT_MAP.clear();
  INIT_IDX.clear();
  INITS.forEach((x, idx) => {
    INIT_MAP.set(x.id, x);
    INIT_IDX.set(x.id, idx);
  });
  (Array.isArray(OPS) ? OPS : [OPS]).forEach((x) => {
    if (x && !INIT_MAP.has(x.id)) INIT_MAP.set(x.id, x);
  });
}
const applyInits = () => {
  S.inits.forEach((o) => {
    const i = INITS.find((x) => x.id === o.id);
    if (i) Object.assign(i, o);
    else INITS.push({ lead: [], xs: [], ctx: '', ...o });
  });
  rebuildInitIndex();
};
const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' },
  RE_ESC = /[&<>"]/g,
  esc = (s) => (s == null ? '' : String(s).replace(RE_ESC, (c) => ESC_MAP[c]));
const LOG_CAP = 200;
let _mirrorTimer = null,
  _profilesDirty = false,
  _cmdIdx = null;
const mirror = () => {
    if (_mirrorTimer) {
      clearTimeout(_mirrorTimer);
      _mirrorTimer = null;
    }
    try {
      const { profiles, ...rest } = S;
      localStorage.setItem('ukec_state4', JSON.stringify(rest));
      if (_profilesDirty) {
        _profilesDirty = false;
        localStorage.setItem('ukec_profiles', JSON.stringify(profiles || []));
      }
    } catch (e) {}
  },
  mirrorSoon = (k) => {
    if (k === 'profiles') _profilesDirty = true;
    if (_mirrorTimer) return;
    _mirrorTimer = setTimeout(mirror, 300);
  },
  CN = (k) => (k === 'sponsors' ? 'sponsors3' : k);
window.addEventListener('pagehide', () => {
  if (_mirrorTimer || _profilesDirty) mirror();
});
function save(k, o) {
  _cmdIdx = null;
  if (GONE.delete(k + ':' + o.id)) goneSave();
  const a = S[k],
    ix = a.findIndex((x) => x.id === o.id);
  ix < 0 ? a.push(o) : (a[ix] = o);
  if (k === 'log' && S.log.length > LOG_CAP) {
    S.log.sort((x, y) => String(y.t || '').localeCompare(String(x.t || '')));
    S.log.length = LOG_CAP;
  }
  mirrorSoon(k);
  DB &&
    DB.collection(CN(k))
      .doc(o.id)
      .set(o)
      .catch(() => say('Could not save to the shared database'));
}
function del(k, id) {
  _cmdIdx = null;
  GONE.add(k + ':' + id);
  goneSave();
  S[k] = S[k].filter((x) => x.id !== id);
  mirrorSoon(k);
  DB &&
    DB.collection(CN(k))
      .doc(id)
      .set({ id, x: 1 })
      .catch(() => say('Deleted on this device, but could not update the shared database'));
}
function logIt(t, tid) {
  save('log', {
    id: 'l' + Date.now() + Math.random().toString(36).slice(2, 5),
    t: new Date().toISOString(),
    who: ME || 'Someone',
    text: t,
    ...(tid ? { tid } : {}),
  });
}
let _renderQueued = false;
function renderSoon() {
  if (_renderQueued) return;
  _renderQueued = true;
  queueMicrotask(() => {
    _renderQueued = false;
    render();
  });
}
async function boot() {
  render();
  try {
    DB = await window.UKECSync.connect();
  } catch (e) {
    console.error(e);
    say('Could not connect to the shared database');
  }
  if (!DB) return;
  if (DB.person && !ME) {
    ME = DB.person;
    try {
      localStorage.setItem('ukec_me', ME);
    } catch (e) {}
    renderSoon();
  }
  COLS.forEach((k) => {
    let seeded = 0;
    DB.collection(CN(k)).onSnapshot(
      (q) => {
        if (q.empty) {
          if (!seeded && !q.metadata.fromCache && S[k].length) {
            seeded = 1;
            S[k].forEach((o) =>
              DB.collection(CN(k))
                .doc(o.id)
                .set(o)
                .catch(() => {}),
            );
          }
        } else {
          let ds = q.docs.map((d) => d.data());
          ds.forEach((o) => {
            if (o.x) GONE.add(k + ':' + o.id);
          });
          goneSave();
          ds = ds.filter((o) => !o.x && !GONE.has(k + ':' + o.id));
          let fx = ds.map(rn);
          if (k === 'sponsors') fx = fx.map(mgS);
          if (k === 'gloss') fx = mgG(fx);
          if (k === 'tasks') {
            const m = mgT(fx);
            m.del.forEach((id) => {
              GONE.add('tasks:' + id);
              DB.collection('tasks')
                .doc(id)
                .set({ id, x: 1 })
                .catch(() => {});
            });
            fx = m.list;
          }
          const mp = Object.fromEntries(ds.map((o) => [o.id, JSON.stringify(o)]));
          fx.forEach((o) => {
            if (mp[o.id] !== JSON.stringify(o))
              DB.collection(CN(k))
                .doc(o.id)
                .set(o)
                .catch(() => {});
          });
          if (k === 'log' && fx.length > LOG_CAP) {
            fx.sort((x, y) => String(y.t || '').localeCompare(String(x.t || '')));
            fx = fx.slice(0, LOG_CAP);
          }
          S[k] = fx;
          if (k === 'inits') applyInits();
          mirrorSoon(k);
        }
        renderSoon();
      },
      () => {},
    );
  });
}
/* ---- helpers ---- */
const TODAY_MS = Date.parse(TODAY),
  _daysCache = new Map(),
  _fdateCache = new Map(),
  _sdateCache = new Map(),
  _pdayCache = new Map(),
  _apxCache = new Map(),
  DF_LONG = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
  DF_SHORT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }),
  DF_MONTH = new Intl.DateTimeFormat('en-GB', { month: 'short' });
let _tasksByInit = null,
  _tasksRef = null,
  _tasksLen = -1,
  _profMap = null,
  _profRef = null,
  _profLen = -1,
  _avCache = new Map();
function ensureTaskIndex() {
  if (_tasksByInit && _tasksRef === S.tasks && _tasksLen === S.tasks.length) return;
  _tasksByInit = new Map();
  for (let k = 0; k < S.tasks.length; k++) {
    const t = S.tasks[k],
      arr = _tasksByInit.get(t.i);
    if (arr) arr.push(t);
    else _tasksByInit.set(t.i, [t]);
  }
  _tasksRef = S.tasks;
  _tasksLen = S.tasks.length;
}
function ensureProfIndex() {
  if (_profMap && _profRef === S.profiles && _profLen === S.profiles.length) return;
  _profMap = new Map();
  for (let k = 0; k < S.profiles.length; k++) _profMap.set(S.profiles[k].id, S.profiles[k]);
  _profRef = S.profiles;
  _profLen = S.profiles.length;
  _avCache.clear();
}
const ini = (id) => INIT_MAP.get(id) || { n: id, lead: [], tl: '' },
  UNT = '<span class="tag un">' + UN + '</span>';
const pjoin = (v) => esc(ppl(v).join(', ')),
  elbl = (e) => (e.i ? ini(e.i).n : e.k);
// QC and external waits: the task is with someone else, so its own deadline is paused.
const qcOn = (t) => (t.links ? t.links.filter((l) => l.qc && l.qc.on) : []),
  inQC = (t) => !!(t.links && t.links.some((l) => l.qc && l.qc.on && l.qc.st === QCS[0])),
  qcFix = (t) => !inQC(t) && !!(t.links && t.links.some((l) => l.qc && l.qc.on && l.qc.st === QCS[1])),
  qcSince = (t) =>
    qcOn(t)
      .filter((l) => l.qc.st === QCS[0])
      .map((l) => l.qc.at || '')
      .sort()[0],
  pendQC = (t) => !done(t) && t.st === 'Pending QC',
  waiting = (t) => !done(t) && (inQC(t) || pendQC(t)),
  // Tasks set to Pending QC leave the action item lists and wait in the QC Panel.
  live = (t) => !done(t) && !pendQC(t);
const own = (t) => (t.o.length ? esc(t.o.join(', ')) : UNT),
  done = (t) => t.st === 'Completed',
  dueOf = (t) => t.due || pday(t.when),
  over = (t) => !done(t) && !waiting(t) && !!(dueOf(t) && dueOf(t) < TODAY),
  days = (d) => {
    let v = _daysCache.get(d);
    if (v === undefined) {
      v = Math.round((Date.parse(d) - TODAY_MS) / 864e5);
      _daysCache.set(d, v);
    }
    return v;
  },
  soon = (t) => !done(t) && !waiting(t) && !!(dueOf(t) && dueOf(t) >= TODAY && days(dueOf(t)) <= 7);
const pct = (l) => {
    if (!l.length) return 0;
    let d = 0;
    for (let k = 0; k < l.length; k++) if (l[k].st === 'Completed') d++;
    return Math.round((100 * d) / l.length);
  },
  tasksOf = (id) => {
    ensureTaskIndex();
    return _tasksByInit.get(id) || [];
  };
const gr = (t) => (done(t) ? 3 : over(t) ? 0 : dkey(t) !== '9999-z' ? 1 : 2),
  pw = { High: 0, Medium: 1, Low: 2 },
  urg = (a, b) =>
    gr(a) - gr(b) ||
    dkey(a).localeCompare(dkey(b)) ||
    pw[a.p] - pw[b.p] ||
    (INIT_IDX.get(a.i) ?? -1) - (INIT_IDX.get(b.i) ?? -1);
function urgSort(list) {
  if (list.length <= 1) return list.slice();
  const keyed = list.map((t) => {
    const dk = dkey(t),
      g = done(t) ? 3 : over(t) ? 0 : dk !== '9999-z' ? 1 : 2;
    return [t, g, dk, pw[t.p] ?? 1, INIT_IDX.get(t.i) ?? -1];
  });
  keyed.sort((a, b) => a[1] - b[1] || (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0) || a[3] - b[3] || a[4] - b[4]);
  return keyed.map((x) => x[0]);
}
// Status chip shown next to a deadline: waiting states replace the overdue highlight.
const wchip = (t) =>
  done(t)
    ? ''
    : inQC(t)
      ? ` <span class="tag warn" title="Waiting on QC reviewers">In QC since ${fdate(qcSince(t))}</span>`
      : pendQC(t)
        ? ` <span class="tag warn" title="Waiting in the QC Panel">In QC since ${fdate(t.qcAt || t.upd)}</span>`
        : qcFix(t)
          ? ' <span class="tag bad" title="QC reviewers asked for changes">Changes requested</span>'
          : over(t)
            ? ' <span class="tag bad">Overdue</span>'
            : '';
function setSt(t, st) {
  if (st === 'Completed' && t.st !== 'Completed') t.doneAt = TODAY;
  if (st !== 'Completed') delete t.doneAt;
  if (st === 'Pending QC' && t.st !== st) t.qcAt = TODAY;
  t.st = st;
  t.upd = TODAY;
}
function istat(id) {
  const l = tasksOf(id);
  if (!l.length) return 'Not Started';
  if (l.every(done)) return 'Completed';
  if (l.some((t) => t.st === 'Blocked') || l.some(over)) return 'At Risk';
  return l.some((t) => t.st !== 'Not Started') ? 'In Progress' : 'Not Started';
}
const sc = (s) =>
  s === 'Completed' ? 'ok' : s === 'At Risk' || s === 'Blocked' ? 'bad' : s === 'In Progress' ? 'go' : 'warn';
const nextM = (id) => {
  const l = urgSort(tasksOf(id).filter((t) => !done(t)))[0];
  return l ? l.n + ' (' + (l.due || l.when || 'TBC') + ')' : 'All tasks completed';
};
const fdate = (d) => {
  if (!d) return '—';
  let v = _fdateCache.get(d);
  if (v === undefined) {
    v = DF_LONG.format(new Date(d + 'T00:00'));
    _fdateCache.set(d, v);
  }
  return v;
};
function stats(l) {
  return { n: l.length, d: l.filter(done).length, o: l.filter(over).length, out: l.filter((t) => !done(t)).length };
}
function say(m, tone = '') {
  const d = $('#dlg');
  if (d.open) {
    let e = $('#dmsg');
    if (!e) {
      e = document.createElement('div');
      e.id = 'dmsg';
      e.setAttribute('role', 'alert');
      d.prepend(e);
    }
    const isErr =
      tone === 'bad' ||
      (!tone && /\b(required|invalid|unsaved|failed|error|cannot|must|only|please|missing|choose|enter)\b/i.test(m));
    e.className = `tag ${isErr ? 'bad' : 'ok'} w`;
    e.textContent = m;
  } else {
    const t = $('#toast');
    t.textContent = m;
    t.classList.add('show');
    clearTimeout(window._tt);
    window._tt = setTimeout(() => t.classList.remove('show'), 4500);
  }
}
function openDialog(html, { drawer = false, focus = '' } = {}) {
  const d = $('#dlg');
  d.classList.toggle('drawer', drawer);
  d.innerHTML = html;
  d.showModal();
  if (focus) {
    const el = typeof focus === 'string' ? d.querySelector(focus) : focus;
    if (el) el.focus();
  }
  return d;
}
function ask(m, fn) {
  const d = openDialog(
    `<h3>${esc(m)}</h3><div class="frow"><button type="button" class="p" id="a_ok">Yes, continue</button><button type="button" class="g" id="a_no">Cancel</button></div>`,
    { focus: '#a_ok' },
  );
  $('#a_ok').onclick = () => {
    d.close();
    fn();
    render();
  };
  $('#a_no').onclick = () => d.close();
}
const pf = (n) => {
  ensureProfIndex();
  const p = _profMap.get(n),
    d = DEFPROF_MAP.get(n);
  return p && (p.v >= 2 || !d) ? p : d || p;
};
const av = (n, cls = '') => {
  ensureProfIndex();
  let h = _avCache.get(n);
  if (h === undefined) {
    const p = pf(n);
    h = `<span class="av">${p ? `<img alt="" src="${p.img}" loading="lazy" decoding="async">` : esc(n[0])}</span>`;
    _avCache.set(n, h);
  }
  return cls ? h.replace('class="av"', `class="av ${cls}"`) : h;
};
function copyText(text, okMsg = 'Copied', failMsg = 'Could not copy') {
  const ok = () => say(okMsg, 'ok'),
    fb = () => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        ok();
      } catch (e) {
        say(failMsg, 'bad');
      }
      ta.remove();
    };
  navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(text).then(ok, fb) : fb();
}
const kvRow = (k, v) => (v ? `<div class="vi-r"><span class="mut sm">${k}</span><div>${v}</div></div>` : '');
function emptyState(title, sub = '', { card = false, compact = false, cta = '' } = {}) {
  const cls = `${card ? 'card ' : ''}em-state${compact ? ' em-compact' : ''}`;
  return `<div class="${cls}"><div class="em-t">${esc(title)}</div>${sub ? `<div class="mut sm">${esc(sub)}</div>` : ''}${cta}</div>`;
}
const shortDue = (t, fallback = '') =>
  apxOf(t.when) ? esc(t.when.replace(/ \d{4}$/, '')) : dueOf(t) ? sdate(dueOf(t)) : esc(t.when || fallback);
function applyTaskStatus(t, nv, { logMsg = '', toastMsg = '', skipRender = false } = {}) {
  if (!t || !nv) return;
  setSt(t, nv);
  if (nv === 'Completed')
    (t.links || []).forEach(
      (l) => l.qc && l.qc.on && (l.qc = { ...l.qc, st: 'Pass', on: false, by: ME || 'Someone', at: TODAY }),
    );
  save('tasks', t);
  logIt(logMsg || 'set status of “' + t.n + '” to ' + t.st, t.id);
  if (toastMsg) say(toastMsg, 'ok');
  else if (nv === 'Pending QC') say('Moved to QC Panel: ' + t.n, 'ok');
  else if (nv === 'Completed') say('Marked completed: ' + t.n, 'ok');
  if (!skipRender) render();
}
function upPhoto(el, n) {
  const f = el.files[0];
  el.value = '';
  if (!f) return;
  if (!/^image\//.test(f.type)) return say('Please choose an image file');
  const r = new FileReader();
  r.onload = () => {
    const im = new Image();
    im.onload = () => cropDlg(im, n);
    im.onerror = () => say('Could not read that image – try a JPG or PNG');
    im.src = r.result;
  };
  r.readAsDataURL(f);
}
function cropDlg(im, n) {
  const D = 320,
    cx = D / 2,
    cy = D / 2,
    R = D / 2 - 24,
    iw = im.naturalWidth,
    ih = im.naturalHeight,
    smin = (2 * R) / Math.min(iw, ih),
    d = $('#dlg');
  let z = 1,
    s = smin,
    ox = cx - (iw * s) / 2,
    oy = cy - (ih > iw * 1.15 ? 0.3 : 0.5) * ih * s;
  d.innerHTML = `<h3>Crop photo: ${esc(n)}</h3><div class="crp"><canvas id="cv" width="${D}" height="${D}"></canvas><input id="cz" type="range" min="1" max="6" step="0.01" value="1" aria-label="Zoom"><div class="mut sm" style="text-align:center">Drag to move, scroll or slide to zoom.<br>Fit the head and shoulders inside the circle, with a little space above the head.</div></div><div class="frow"><button class="p" id="c_ok">Save photo</button><button class="g" id="c_re">Reset</button><button class="g" id="c_no">Cancel</button></div>`;
  const cv = $('#cv'),
    g = cv.getContext('2d'),
    clamp = () => {
      ox = Math.min(cx - R, Math.max(cx + R - iw * s, ox));
      oy = Math.min(cy - R, Math.max(cy + R - ih * s, oy));
    };
  const draw = () => {
    clamp();
    g.clearRect(0, 0, D, D);
    g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--color-board').trim() || '#2b2522';
    g.fillRect(0, 0, D, D);
    g.drawImage(im, ox, oy, iw * s, ih * s);
    g.save();
    g.fillStyle = 'rgba(8,16,40,.62)';
    g.beginPath();
    g.rect(0, 0, D, D);
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.fill('evenodd');
    g.restore();
    g.strokeStyle = '#fff';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.stroke();
  };
  const setZ = (nz, px, py) => {
    const p = (px - ox) / s,
      q = (py - oy) / s;
    z = Math.min(6, Math.max(1, nz));
    s = smin * z;
    ox = px - p * s;
    oy = py - q * s;
    $('#cz').value = z;
    draw();
  };
  const P = new Map(),
    pt = (e) => {
      const r = cv.getBoundingClientRect(),
        k = D / r.width;
      return [(e.clientX - r.left) * k, (e.clientY - r.top) * k];
    };
  let last = 0;
  cv.onpointerdown = (e) => {
    cv.setPointerCapture(e.pointerId);
    P.set(e.pointerId, pt(e));
    last = 0;
  };
  cv.onpointermove = (e) => {
    if (!P.has(e.pointerId)) return;
    const a = P.get(e.pointerId),
      b = pt(e);
    if (P.size === 1) {
      ox += b[0] - a[0];
      oy += b[1] - a[1];
      P.set(e.pointerId, b);
      draw();
    } else {
      P.set(e.pointerId, b);
      const v = [...P.values()],
        dist = Math.hypot(v[0][0] - v[1][0], v[0][1] - v[1][1]);
      if (last) setZ((z * dist) / last, (v[0][0] + v[1][0]) / 2, (v[0][1] + v[1][1]) / 2);
      last = dist;
    }
  };
  cv.onpointerup = cv.onpointercancel = (e) => {
    P.delete(e.pointerId);
    last = 0;
  };
  cv.onwheel = (e) => {
    e.preventDefault();
    const [x, y] = pt(e);
    setZ(z * Math.exp(-Math.max(-300, Math.min(300, e.deltaY)) * 0.002), x, y);
  };
  $('#cz').oninput = (e) => setZ(+e.target.value, cx, cy);
  $('#c_re').onclick = () => {
    z = 1;
    s = smin;
    ox = cx - (iw * s) / 2;
    oy = cy - (ih > iw * 1.15 ? 0.3 : 0.5) * ih * s;
    $('#cz').value = 1;
    draw();
  };
  $('#c_no').onclick = () => d.close();
  $('#c_ok').onclick = () => {
    const o = document.createElement('canvas');
    o.width = o.height = 256;
    const x = o.getContext('2d');
    x.fillStyle = '#fff';
    x.fillRect(0, 0, 256, 256);
    x.imageSmoothingQuality = 'high';
    x.drawImage(im, (cx - R - ox) / s, (cy - R - oy) / s, (2 * R) / s, (2 * R) / s, 0, 0, 256, 256);
    save('profiles', { id: n, img: o.toDataURL('image/jpeg', 0.88), v: 2 });
    d.close();
    render();
  };
  draw();
  if (!d.open) d.showModal();
}
const I = (p) =>
    '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
    p +
    '</svg>',
  ICP = [
    '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
    '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6-4.5-4.2 6.1-.7z"/>',
    '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>',
    '<path d="M12 21s-7-5.2-7-11a7 7 0 0114 0c0 5.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    '<path d="M4 6h16M4 12h16M4 18h10"/>',
  ],
  INIT_CATS = {
    fair: {
      label: 'Flagship Fair',
      c: 'var(--in0)',
      ic: I('<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6-4.5-4.2 6.1-.7z"/>'),
    },
    compass: {
      label: 'Career Compass',
      c: 'var(--in1)',
      ic: I('<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>'),
    },
    program: {
      label: 'Workshop / Challenge',
      c: 'var(--in2)',
      ic: I(
        '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M6 4h12v6a6 6 0 0 1-12 0V4zM9 21h6M12 16v5"/>',
      ),
    },
    corporate: {
      label: 'Corporate & Regional',
      c: 'var(--in3)',
      ic: I('<path d="M12 21s-7-5.2-7-11a7 7 0 0114 0c0 5.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>'),
    },
    digital: {
      label: 'Digital & Research',
      c: 'var(--in4)',
      ic: I(
        '<circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8M12 3a13 13 0 0 0 0 18M12 3a13 13 0 0 1 0 18"/>',
      ),
    },
  },
  INIT_CAT_OPTS = Object.entries(INIT_CATS).map(([k, v]) => [k, v.label]);
const ci = (id) => {
  const it = INIT_MAP.get(id),
    cat = it && it.cat && INIT_CATS[it.cat];
  return cat ? { c: cat.c, ic: cat.ic } : { c: 'var(--color-muted)', ic: I('<circle cx="12" cy="12" r="3"/>') };
};
const lbl = (i) => i.n;
// Bars and rings without an initiative colour show how far along they are: red, amber, green.
const pcol = (p) => (p >= 67 ? 'var(--sage-ink)' : p >= 34 ? 'var(--butter-ink)' : 'var(--rose-ink)');
const ring = (p, c) => `<div class="ring" style="--p:${p};--c:${c || pcol(p)}"><b>${p}%</b></div>`,
  bar = (p, c) => `<div class="bar" style="--c:${c || pcol(p)}"><i style="width:${p}%"></i></div>`;
const ichip = (id) => {
  const { c, ic } = ci(id);
  return `<span class="tag w" style="background:color-mix(in oklab,${c} 14%,transparent);color:${c}">${ic} ${esc(ini(id).n)}</span>`;
};
const tcls = (t) => 'tr' + (TIER_IDX.get(t) ?? -1),
  spo = (i) => S.sponsors.filter((x) => (x.eng || []).some((e) => e.i === i.id && e.st !== 'Not proceeding')),
  EXTRA = { CASE: ['MACFIS', 'Prima Ekuiti', 'Kancil Capital'], BMS: ['BMS'] };
// Check if a team member has an Unavailable or Limited availability entry on a date (default TODAY).
function availOn(who, date = TODAY) {
  if (!who || !date) return null;
  const hit = (S.avail || []).filter((e) => e.who === who && e.av !== 'Available' && covers(e, date));
  return hit.find((e) => e.av === 'Unavailable') || hit[0] || null;
}
const availBadge = (who, date = TODAY) => {
  const a = availOn(who, date);
  if (!a) return '';
  const cls = a.av === 'Unavailable' ? 'bad' : 'warn';
  const why = a.type === 'Others' && a.oth ? a.oth : a.type;
  return `<span class="av-st av-${cls}" title="${esc(who)} is ${a.av.toLowerCase()} (${esc(why)})"><i></i>${a.av}${why ? ` · ${esc(why)}` : ''}</span>`;
};
const dlvCls = (st) =>
  st === 'Delivered' ? 'ok' : st === 'Confirmed' || st === 'In progress' ? 'go' : st === 'Not applicable' ? '' : 'warn';
function setMe(name) {
  ME = name || '';
  try {
    localStorage.setItem('ukec_me', ME);
  } catch (e) {}
  if (window.UKECSync && UKECSync.trackPresence) UKECSync.trackPresence(ME);
  render();
}
INITS.forEach((i) => {
  i.xs = EXTRA[i.id] || [];
  i.ctx = CTX[i.id] || '';
});
applyInits();
// Supporting = people named on the initiative, plus anyone on its tasks (kept live, not frozen on edit).
const supOf = (i) =>
  [...new Set([...(i.sup || []), ...tasksOf(i.id).flatMap((t) => [...t.o, ...t.s])])].filter(
    (n) => PPL_SET.has(n) && !i.lead.includes(n),
  );
const hl = (n) => '#me/' + encodeURIComponent(n);
const logo = (s) =>
  LOGOS[s.lg]
    ? `<img src="${LOGOS[s.lg]}" alt="${esc(s.n)}" loading="lazy" decoding="async">`
    : `<span class="mono">${esc((s.sh || s.n)[0])}</span>`;
/* ---- routing ---- */
const NAV = [
  ['dash', I('<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>'), 'Dashboard'],
  ['inits', I(ICP[0]), 'Initiative Tracker'],
  ['qc', I('<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>'), 'QC Panel'],
  ['spons', I(ICP[1]), 'Sponsor Tracker'],
  ['avail', I(ICP[2]), 'Calendar'],
  ['gloss', I('<path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2z"/>'), 'Resources'],
  ['me', I('<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>'), 'My Profile'],
];
const IC_EDIT_SVG = I('<path d="M4 20h4L19 9a2.1 2.1 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>'),
  IC_DEL_SVG = I('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>'),
  IC_ADD_SVG = I('<path d="M12 5v14M5 12h14"/>'),
  IC_CHEV_SVG = I('<path d="M6 9l6 6 6-6"/>');
// Shared physical sliding-switch controller for constant-size slot groups (`.seg` and `nav`)
const SLIDE_SEL = '.seg, nav';
const _slidePos = new Map();
function slideKey(el) {
  return el.getAttribute('aria-label') || el.id || (el.tagName === 'NAV' ? 'nav' : el.className);
}
function slideSync(el, animate = true) {
  if (!el || !el.isConnected) return;
  const on = el.querySelector(':scope > .on');
  let thumb = el.querySelector(':scope > .slide-thumb');
  if (!thumb) {
    thumb = document.createElement('i');
    thumb.className = 'slide-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    el.prepend(thumb);
  }
  if (!on) {
    thumb.style.opacity = '0';
    return;
  }
  const x = on.offsetLeft,
    y = on.offsetTop,
    w = on.offsetWidth,
    h = on.offsetHeight;
  if (!w && !h) return;
  const key = slideKey(el),
    prev = _slidePos.get(key),
    fresh = !thumb.dataset.x;
  // Constant physical cover size: never morph width/height during a slide.
  thumb.style.width = w + 'px';
  thumb.style.height = h + 'px';
  if (fresh) {
    if (animate && prev && (prev.x !== x || prev.y !== y)) {
      thumb.style.transition = 'none';
      thumb.style.transform = `translate3d(${prev.x}px, ${prev.y}px, 0)`;
      thumb.style.opacity = '1';
      thumb.dataset.x = '1';
      el.classList.add('slide-ready');
      _slidePos.set(key, { x, y, w, h });
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (!thumb.isConnected) return;
          thumb.style.transition = '';
          thumb.style.transform = `translate3d(${x}px, ${y}px, 0)`;
        }),
      );
      return;
    }
    thumb.style.transition = 'none';
    thumb.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    thumb.style.opacity = '1';
    void thumb.offsetWidth;
    thumb.style.transition = '';
    thumb.dataset.x = '1';
    el.classList.add('slide-ready');
    _slidePos.set(key, { x, y, w, h });
    return;
  }
  if (!animate) thumb.style.transition = 'none';
  thumb.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  thumb.style.opacity = '1';
  if (!animate) {
    void thumb.offsetWidth;
    thumb.style.transition = '';
  }
  thumb.dataset.x = '1';
  el.classList.add('slide-ready');
  _slidePos.set(key, { x, y, w, h });
}
function slideInit(root = document, animate = true) {
  if (!root) return;
  const list = root.matches && root.matches(SLIDE_SEL) ? [root] : [...root.querySelectorAll(SLIDE_SEL)];
  // Batch all DOM measurements before mutating styles to avoid read-write layout thrash.
  const specs = list.map((el) => {
    const on = el.isConnected ? el.querySelector(':scope > .on') : null;
    const rect = on ? { x: on.offsetLeft, y: on.offsetTop, w: on.offsetWidth, h: on.offsetHeight } : null;
    return [el, on, rect];
  });
  specs.forEach(([el, on, rect]) => {
    if (!el.isConnected) return;
    let thumb = el.querySelector(':scope > .slide-thumb');
    if (!thumb) {
      thumb = document.createElement('i');
      thumb.className = 'slide-thumb';
      thumb.setAttribute('aria-hidden', 'true');
      el.prepend(thumb);
    }
    if (!on || !rect || (!rect.w && !rect.h)) {
      thumb.style.opacity = '0';
      return;
    }
    const { x, y, w, h } = rect,
      key = slideKey(el),
      prev = _slidePos.get(key),
      fresh = !thumb.dataset.x;
    thumb.style.width = w + 'px';
    thumb.style.height = h + 'px';
    if (fresh) {
      if (animate && prev && (prev.x !== x || prev.y !== y)) {
        thumb.style.transition = 'none';
        thumb.style.transform = `translate3d(${prev.x}px, ${prev.y}px, 0)`;
        thumb.style.opacity = '1';
        thumb.dataset.x = '1';
        el.classList.add('slide-ready');
        _slidePos.set(key, rect);
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (!thumb.isConnected) return;
            thumb.style.transition = '';
            thumb.style.transform = `translate3d(${x}px, ${y}px, 0)`;
          }),
        );
        return;
      }
      thumb.style.transition = 'none';
      thumb.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      thumb.style.opacity = '1';
      thumb.dataset.x = '1';
      el.classList.add('slide-ready');
      _slidePos.set(key, rect);
      requestAnimationFrame(() => {
        if (thumb.isConnected) thumb.style.transition = '';
      });
      return;
    }
    if (!animate) thumb.style.transition = 'none';
    thumb.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    thumb.style.opacity = '1';
    if (!animate) {
      requestAnimationFrame(() => {
        if (thumb.isConnected) thumb.style.transition = '';
      });
    }
    thumb.dataset.x = '1';
    el.classList.add('slide-ready');
    _slidePos.set(key, rect);
  });
}
document.addEventListener(
  'click',
  (e) => {
    const el = e.target && e.target.closest && e.target.closest(SLIDE_SEL);
    if (!el) return;
    const on = el.querySelector(':scope > .on');
    if (on && (on.offsetWidth || on.offsetHeight))
      _slidePos.set(slideKey(el), { x: on.offsetLeft, y: on.offsetTop, w: on.offsetWidth, h: on.offsetHeight });
  },
  true,
);
document.addEventListener('click', (e) => {
  const el = e.target && e.target.closest && e.target.closest(SLIDE_SEL);
  if (el && el.isConnected) slideSync(el, true);
});
window.addEventListener('resize', () => slideInit(document, false));
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => slideInit(document, false));
// Standardized segmented control parent component.
function segBar(items, label) {
  return `<span class="seg" role="group" aria-label="${esc(label)}">${items
    .map(
      ({ text, active, onclick = '', attrs = '' }) =>
        `<button type="button" class="${active ? 'on' : ''}" aria-pressed="${!!active}"${onclick ? ` onclick="${onclick}"` : ''}${attrs ? ' ' + attrs : ''}><span>${esc(text)}</span></button>`,
    )
    .join('')}</span>`;
}
// Standardized flat pill-bar component for filter chips & toggle rows across pages.
function pillBar(items, opts = {}) {
  if (!items.length) return '';
  const { label = 'Filters', clearFn = '', cls = '' } = opts;
  return `<div class="pill-bar${cls ? ' ' + cls : ''}" role="group" aria-label="${esc(label)}">${items
    .map(
      ({ text, count, active, tone, onclick, cls: icls = '' }) =>
        `<button type="button" class="pill${active ? ' on' : ''}${tone ? ' ' + tone : ''}${icls ? ' ' + icls : ''}" aria-pressed="${!!active}" onclick="${onclick}"><span>${esc(text)}</span>${count != null ? `<span class="pill-n">${count}</span>` : ''}</button>`,
    )
    .join(
      '',
    )}${clearFn ? `<button type="button" class="pill-link dchip-clr" onclick="${clearFn}"><span>Clear</span></button>` : ''}</div>`;
}
// Compact dropdown menu that groups related "+ Add" actions into one control.
const addMenu = (label, items, cls = 'p') =>
  `<details class="add-menu"><summary class="am-btn ${cls}">${IC_ADD_SVG}<span>${esc(label)}</span>${IC_CHEV_SVG}</summary><div class="am-pop">${items
    .map(
      ([lbl_, fn]) =>
        `<button type="button" class="ib am-it" onclick="this.closest('details').open=false;${fn}">${esc(lbl_)}</button>`,
    )
    .join('')}</div></details>`;
document.addEventListener('click', (e) => {
  document.querySelectorAll('details.add-menu[open], details.nbm[open], details.dd[open]').forEach((m) => {
    if (!m.contains(e.target)) m.open = false;
  });
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape')
    document.querySelectorAll('details.add-menu[open], details.nbm[open], details.dd[open]').forEach((m) => {
      m.open = false;
    });
});
const _ttRest = new Map();
let _ttSeq = 0,
  _navBuilt = false,
  _navLinks = null,
  _navQc = null,
  _navDb = null,
  _navMe = null,
  _navActive = '',
  _navQcVal = -1,
  _navDbVal = null,
  _mainDelegated = false;
function syncNav(on) {
  const nav = $('nav');
  if (!_navBuilt) {
    nav.innerHTML =
      `<div class="brand"><img alt="UKECareers" src="assets/img/ukecareers-logo.webp" width="140" height="24" fetchpriority="high" decoding="async"></div><button type="button" class="nav-srch" onclick="cmdOpen()" aria-label="Search tracker">${I('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/>')}<span>Search…</span><kbd>${/Mac|iPhone|iPad/i.test(navigator.platform || '') ? '⌘K' : 'Ctrl K'}</kbd></button>` +
      NAV.map(
        ([id, ic, n]) =>
          `<a data-nav="${id}" href="#${id}">${ic} ${n}${id === 'qc' ? '<span class="nbg" hidden></span>' : ''}</a>`,
      ).join('') +
      `<div class="nb"><label class="nb-mel">${I('<circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/>')}<select class="nb-me" aria-label="Signed in as"><option value="">Guest</option>${PPL.map((p) => `<option value="${esc(p[0])}">${esc(p[0])}</option>`).join('')}</select></label><details class="nbm"><summary aria-label="More options" title="More options">${I('<circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none"/>')}</summary><div><button type="button" onclick="this.closest('details').open=false;exp('json')">Export</button><button type="button" onclick="this.closest('details').open=false;exp('csv')">Tasks CSV</button></div></details></div>`;
    _navLinks = new Map();
    nav.querySelectorAll('a[data-nav]').forEach((a) => _navLinks.set(a.dataset.nav, a));
    _navQc = nav.querySelector('.nbg');
    _navDb = nav.querySelector('.nb-db');
    _navMe = nav.querySelector('.nb-me');
    if (_navMe) _navMe.onchange = () => setMe(_navMe.value);
    _navBuilt = true;
  }
  if (_navMe && _navMe.value !== ME) _navMe.value = ME;
  if (_navActive !== on) {
    if (_navActive && _navLinks.has(_navActive)) _navLinks.get(_navActive).classList.remove('on');
    if (_navLinks.has(on)) _navLinks.get(on).classList.add('on');
    _navActive = on;
  }
  let k = 0;
  for (let i = 0; i < S.tasks.length; i++) if (waiting(S.tasks[i])) k++;
  if (k !== _navQcVal && _navQc) {
    _navQcVal = k;
    _navQc.hidden = !k;
    if (k) {
      _navQc.textContent = k;
      _navQc.title = `${k} action item${k === 1 ? '' : 's'} pending QC`;
      _navQc.setAttribute('aria-label', `${k} pending QC`);
    }
  }
  const hasDb = !!DB;
  if (hasDb !== _navDbVal && _navDb) {
    _navDbVal = hasDb;
    _navDb.hidden = hasDb;
  }
}
function ensureMainDelegation() {
  if (_mainDelegated) return;
  _mainDelegated = true;
  $('main').addEventListener('change', (ev) => {
    const e = ev.target;
    if (!e || !e.dataset) return;
    if (e.dataset.qc) {
      const [tid, ix] = e.dataset.qc.split('|'),
        v = e.value;
      v === QCS[1] ? qcNote(tid, +ix) : qcApply(tid, +ix, v);
    } else if (e.dataset.st) {
      const t = S.tasks.find((x) => x.id === e.dataset.st);
      if (!t) return;
      applyTaskStatus(t, e.value);
    } else if ('av' in e.dataset) {
      AV.who = e.value;
      render();
    }
  });
}
function render() {
  _tasksByInit = null;
  _profMap = null;
  _cmdIdx = null;
  _ttRest.clear();
  _ttSeq = 0;
  const [h, a] = (location.hash.slice(1) || 'dash').split('/'),
    arg = decodeURIComponent(a || ''),
    on = h === 'init' ? 'inits' : h === 'sp' ? 'spons' : h === 'cal' ? 'avail' : h;
  syncNav(on);
  ensureMainDelegation();
  const P =
    {
      dash,
      inits,
      init: () => initPage(arg),
      me: () => mePage(arg || ME || 'Jonathan'),
      spons,
      sp: () => spPage(arg),
      avail: availPage,
      cal: availPage,
      gloss: glossPage,
      qc: qcPage,
    }[h] || dash;
  const main = $('main');
  main.innerHTML = P();
  ttInit();
  secInit();
  calDragInit();
  kbDragInit();
  if (window.UKECSync) UKECSync.enhance();
  else if (window._icn) window._icn(main);
  slideInit(document, true);
}
const _reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let _scrollRaf = 0;
function smoothScrollTo(targetY, duration = 420) {
  const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  const endY = Math.max(0, Math.min(targetY, maxY));
  if (_scrollRaf) cancelAnimationFrame(_scrollRaf);
  if (_reducedMotion()) {
    window.scrollTo(0, endY);
    return;
  }
  const startY = window.scrollY;
  const dist = endY - startY;
  if (Math.abs(dist) < 2) return;
  const stop = () => {
    if (_scrollRaf) cancelAnimationFrame(_scrollRaf);
    _scrollRaf = 0;
  };
  const onUser = () => stop();
  window.addEventListener('wheel', onUser, { passive: true, once: true });
  window.addEventListener('touchstart', onUser, { passive: true, once: true });
  const t0 = performance.now();
  const step = (now) => {
    const p = Math.min(1, (now - t0) / duration);
    const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
    window.scrollTo(0, startY + dist * e);
    if (p < 1) _scrollRaf = requestAnimationFrame(step);
    else {
      _scrollRaf = 0;
      window.removeEventListener('wheel', onUser);
      window.removeEventListener('touchstart', onUser);
    }
  };
  _scrollRaf = requestAnimationFrame(step);
}
function smoothScrollIntoView(el, { block = 'nearest', pad = 24, duration = 420 } = {}) {
  if (!el) return;
  const scroller = el.closest('dialog[open]');
  if (scroller) {
    const r = el.getBoundingClientRect();
    const sr = scroller.getBoundingClientRect();
    const top = r.top - sr.top + scroller.scrollTop;
    const end = block === 'center' ? top - (scroller.clientHeight - r.height) / 2 : top - pad;
    const start = scroller.scrollTop;
    const dist = Math.max(0, end) - start;
    if (_reducedMotion() || Math.abs(dist) < 2) {
      scroller.scrollTop = start + dist;
      return;
    }
    const t0 = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - t0) / duration);
      const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      scroller.scrollTop = start + dist * e;
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    return;
  }
  const r = el.getBoundingClientRect();
  const vh = window.innerHeight;
  if (block === 'center') {
    smoothScrollTo(window.scrollY + r.top - (vh - r.height) / 2, duration);
  } else if (r.top < pad) {
    smoothScrollTo(window.scrollY + r.top - pad, duration);
  } else if (r.bottom > vh - pad) {
    smoothScrollTo(window.scrollY + r.bottom - vh + pad, duration);
  }
}
function animateCollapse(el, hide, onDone, duration = 320) {
  if (el._colAnim) {
    el._colAnim.cancel();
    el._colAnim = null;
  }
  const clear = () => {
    el.style.overflow = '';
    el.style.overflowAnchor = '';
    el.style.boxSizing = '';
    el.style.height = '';
    el.style.paddingTop = '';
    el.style.paddingBottom = '';
    el.style.marginTop = '';
    el.style.marginBottom = '';
    el.style.borderTopWidth = '';
    el.style.borderBottomWidth = '';
    el.style.opacity = '';
  };
  if (_reducedMotion() || typeof el.animate !== 'function') {
    el.style.display = hide ? 'none' : '';
    clear();
    if (onDone) onDone();
    return;
  }
  const easing = 'cubic-bezier(0.45, 0, 0.55, 1)';
  if (!hide) el.style.display = '';
  const cs = getComputedStyle(el);
  const full = {
    height: el.getBoundingClientRect().height + 'px',
    paddingTop: cs.paddingTop,
    paddingBottom: cs.paddingBottom,
    marginTop: cs.marginTop,
    marginBottom: cs.marginBottom,
    borderTopWidth: cs.borderTopWidth,
    borderBottomWidth: cs.borderBottomWidth,
    opacity: 1,
  };
  const zero = {
    height: '0px',
    paddingTop: '0px',
    paddingBottom: '0px',
    marginTop: '0px',
    marginBottom: '0px',
    borderTopWidth: '0px',
    borderBottomWidth: '0px',
    opacity: 0,
  };
  el.style.overflow = 'hidden';
  el.style.overflowAnchor = 'none';
  el.style.boxSizing = 'border-box';
  const anim = el.animate(hide ? [full, zero] : [zero, full], { duration, easing, fill: 'none' });
  el._colAnim = anim;
  anim.onfinish = () => {
    if (el._colAnim !== anim) return;
    el._colAnim = null;
    if (hide) el.style.display = 'none';
    clear();
    if (onDone) onDone();
  };
  anim.oncancel = () => {
    if (el._colAnim === anim) el._colAnim = null;
    clear();
  };
}
document.addEventListener('click', (e) => {
  const sum = e.target.closest('details.gsec > summary');
  if (!sum) return;
  const det = sum.parentElement;
  const body = sum.nextElementSibling;
  if (!det || !body || _reducedMotion() || typeof body.animate !== 'function') return;
  e.preventDefault();
  if (det.open) {
    animateCollapse(body, true, () => {
      det.open = false;
      body.style.display = '';
    });
  } else {
    det.open = true;
    if (typeof glossRenderGroup === 'function') glossRenderGroup(det);
    animateCollapse(body, false);
  }
});
function secInit() {
  const pg = location.hash.slice(1) || 'dash',
    root = pg.split('/')[0];
  // Only show section collapse toggles on multi-section pages where collapsing actually saves scrolling.
  if (!['dash', 'me', 'sp', 'init'].includes(root)) return;
  let st = {};
  try {
    st = JSON.parse(localStorage.getItem('ukec_sec_hide') || '{}') || {};
  } catch (e) {}
  $('main')
    .querySelectorAll('.sec')
    .forEach((h) => {
      const b = h.nextElementSibling;
      if (h.closest('.gsec') || !b || b.matches('.sec')) return;
      const countEl = h.querySelector('.sec-n');
      if (countEl && +countEl.textContent < 3) return;
      const t = h.firstElementChild ? h.firstElementChild.firstChild.textContent.trim() : h.textContent.trim(),
        k = pg + '|' + t;
      // Keep primary Action Items toolbars uncluttered (Table/Board, All/Mine, + Add item).
      if (t === 'Action Items') return;
      let r = h.querySelector(':scope > .row');
      if (!r) {
        r = document.createElement('span');
        r.className = 'row';
        r.style.gap = '8px';
        const n = h.lastElementChild;
        if (n && n.classList.contains('sec-n')) r.appendChild(n);
        h.appendChild(r);
      }
      const btn = document.createElement('button');
      btn.className = 'g';
      btn.type = 'button';
      btn.setAttribute('aria-label', 'Show or hide ' + t);
      const set = (hid, animate = false) => {
        btn.classList.add('ib', 'ibx');
        btn.innerHTML =
          I(hid ? '<path d="M6 9l6 6 6-6"/>' : '<path d="M6 15l6-6 6 6"/>').replace('class="i"', 'class="i ibi"') +
          '<span class="bl">' +
          (hid ? 'Show' : 'Hide') +
          '</span>';
        btn.setAttribute('aria-expanded', String(!hid));
        if (!animate) {
          if (b._colAnim) {
            b._colAnim.cancel();
            b._colAnim = null;
          }
          b.style.display = hid ? 'none' : '';
          return;
        }
        animateCollapse(b, hid);
      };
      set(!!st[k], false);
      btn.onclick = () => {
        const hid = btn.getAttribute('aria-expanded') === 'true';
        set(hid, true);
        try {
          const o = JSON.parse(localStorage.getItem('ukec_sec_hide') || '{}') || {};
          if (hid) o[k] = 1;
          else delete o[k];
          localStorage.setItem('ukec_sec_hide', JSON.stringify(o));
        } catch (e) {}
      };
      r.insertBefore(btn, r.firstChild);
    });
}
window.addEventListener('hashchange', () => {
  window.scrollTo(0, 0);
  render();
});
/* ---- dashboard ---- */
let DASH_MINE = false,
  DASH_CHIP = '',
  TASK_VIEW = (() => {
    try {
      return localStorage.getItem('ukec_task_view') === 'board' ? 'board' : 'table';
    } catch (e) {
      return 'table';
    }
  })(),
  INIT_VIEW = (() => {
    try {
      return localStorage.getItem('ukec_init_view') === 'roadmap' ? 'roadmap' : 'list';
    } catch (e) {
      return 'list';
    }
  })(),
  SP_VIEW = (() => {
    try {
      return localStorage.getItem('ukec_sp_view') === 'matrix' ? 'matrix' : 'cards';
    } catch (e) {
      return 'cards';
    }
  })();
function setInitView(v) {
  INIT_VIEW = v === 'roadmap' ? 'roadmap' : 'list';
  try {
    localStorage.setItem('ukec_init_view', INIT_VIEW);
  } catch (e) {}
  render();
}
function setSpView(v) {
  SP_VIEW = v === 'matrix' ? 'matrix' : 'cards';
  try {
    localStorage.setItem('ukec_sp_view', SP_VIEW);
  } catch (e) {}
  render();
}
function dashFilter(mode) {
  DASH_CHIP = DASH_CHIP === mode ? '' : mode;
  render();
  const box = $('main .sec + .card, main .dchips + .card');
  if (DASH_CHIP && box) smoothScrollIntoView(box, { block: 'nearest' });
}
const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 },
  p2 = (n) => (n < 10 ? '0' + n : String(n)),
  RE_PDAY =
    /\b(\d{1,2})\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b(?:\s+(\d{4}))?/gi,
  RE_APX = /^(Early|Mid|Late) ([A-Z][a-z]{2}) (\d{4})$/,
  RE_DKEY =
    /(?:(\d{1,2})\s+)?\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b(?:\s+(\d{4}))?/gi;
// An exact date in a free-text timing note ("Wed, 18 Nov 2026", "QC ready 20 Nov"), else ''. Last date wins.
function pday(w) {
  if (!w) return '';
  let cached = _pdayCache.get(w);
  if (cached !== undefined) return cached;
  RE_PDAY.lastIndex = 0;
  let m,
    L = null;
  while ((m = RE_PDAY.exec(w))) L = m;
  if (!L || +L[1] < 1 || +L[1] > 31) {
    _pdayCache.set(w, '');
    return '';
  }
  const mo = MON[L[2].slice(0, 3).toLowerCase()];
  cached = (L[3] || (mo >= 6 ? '2026' : '2027')) + '-' + p2(mo + 1) + '-' + p2(+L[1]);
  _pdayCache.set(w, cached);
  return cached;
}
// Approximate deadlines: Early = last day of week 1 (7th), Mid = middle day, Late = first day of the last week.
const APX = ['Early', 'Mid', 'Late'],
  apxDay = (k, ym) => {
    const [y, m] = ym.split('-').map(Number),
      n = new Date(y, m, 0).getDate();
    return ym + '-' + p2(k === 'Early' ? 7 : k === 'Mid' ? Math.ceil(n / 2) : n - 6);
  },
  apxOf = (w) => {
    if (!w) return null;
    let c = _apxCache.get(w);
    if (c !== undefined) return c;
    const m = RE_APX.exec(w);
    c = m ? { k: m[1], ym: m[3] + '-' + p2(MON[m[2].toLowerCase()] + 1) } : null;
    _apxCache.set(w, c);
    return c;
  },
  apxLabel = (k, ym) => k + ' ' + DF_MONTH.format(new Date(ym + '-01T00:00')).slice(0, 3) + ' ' + ym.slice(0, 4);
// Guess a picker value from an old free-text timing note ("1st week Nov 2026", "Mid Jan").
function apxGuess(w) {
  const m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b(?:\s+(\d{4}))?/i.exec(w || ''),
    k = /early|1st week|beginning/i.test(w || '')
      ? 'Early'
      : /mid|2nd week/i.test(w || '')
        ? 'Mid'
        : /late|end/i.test(w || '')
          ? 'Late'
          : '';
  if (!m || !k) return null;
  const mo = MON[m[1].toLowerCase()];
  return { k, ym: (m[2] || (mo >= 6 ? '2026' : '2027')) + '-' + p2(mo + 1) };
}
function dlMode(v) {
  $('#fdue').hidden = v !== 'Exact';
  $('#fmo').hidden = !APX.includes(v);
}
function dkey(t) {
  const pd = dueOf(t);
  if (pd) return pd;
  const w = t.when || '';
  if (!w || /biweekly|ongoing|throughout/i.test(w)) return '9999-z';
  RE_DKEY.lastIndex = 0;
  let m,
    L = null,
    Y = null,
    c = 0;
  while ((m = RE_DKEY.exec(w))) {
    L = m;
    c++;
    if (m[3]) Y = m[3];
  }
  if (!L) return '9999-z';
  const mo = MON[L[2].slice(0, 3).toLowerCase()],
    y = L[3] || Y || (mo >= 6 ? '2026' : '2027'),
    dd = L[1]
      ? +L[1]
      : c > 1
        ? 28
        : /1st week/i.test(w)
          ? 7
          : /2nd week/i.test(w)
            ? 14
            : /early/i.test(w)
              ? 10
              : /mid/i.test(w)
                ? 15
                : /late/i.test(w)
                  ? 25
                  : 28;
  return y + '-' + p2(mo + 1) + '-' + p2(dd);
}
const dlt = (t) => (apxOf(t.when) ? esc(t.when) : t.due ? fdate(t.due) : esc(t.when || 'TBC'));
function markDone(id) {
  const t = S.tasks.find((x) => x.id === id);
  if (!t) return;
  applyTaskStatus(t, 'Completed', { logMsg: 'completed “' + t.n + '”', toastMsg: 'Marked completed: ' + t.n });
}
/* Sponsor follow-ups (discussion log "next follow-up") and open deliverables, as work items for their people. */
function spItems(n) {
  return S.sponsors
    .flatMap((s) => [
      ...(s.log || [])
        .filter((e) => e.nd && !e.done)
        .map((e) => ({ s, id: e.id, k: 'Follow-up', who: ppl(e.nr), due: e.nd, n: e.com || e.sum || 'Follow up' })),
      ...(s.dlv || [])
        .filter((d) => !['Delivered', 'Not applicable'].includes(d.st))
        .map((d) => ({ s, id: d.id, k: 'Deliverable', who: ppl(d.who), due: d.due, n: d.n, st: d.st })),
    ])
    .filter((x) => !n || x.who.includes(n))
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
}
function spTable(l) {
  const fc = (d) => (!d ? '' : d < TODAY ? 'redt' : days(d) <= 7 ? 'soont' : '');
  return `<div class="wrap tt" data-tk="sp"><table><tr><th>Sponsor</th><th>Item</th><th>Responsible</th><th>Due</th><th>Status</th></tr>${
    l
      .map(
        (x) =>
          `<tr class="click" onclick="location.hash='sp/${x.s.id}'" data-q="${esc([x.s.n, x.n, x.k, x.who.join(' ')].join(' ').toLowerCase())}"><td><b>${esc(x.s.n)}</b></td><td><span class="tag">${x.k}</span> ${esc(x.n)}</td><td>${towner({ o: x.who })}</td><td class="${fc(x.due)}">${fdate(x.due)}${x.due && x.due < TODAY ? ' <span class="tag bad">Overdue</span>' : ''}</td><td onclick="event.stopPropagation()">${
            x.k === 'Follow-up'
              ? `<label class="row sm"><input type="checkbox" onchange="flDone('${x.s.id}','${x.id}',this.checked)"> Done</label>`
              : `<select class="ss ${dlvCls(x.st)}" aria-label="Deliverable status" onchange="dlvSt('${x.s.id}','${x.id}',this.value)">${DST.map((s) => `<option ${s === x.st ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>`
          }</td></tr>`,
      )
      .join('') || '<tr class="tnone"><td colspan=5 class="mut">Nothing open.</td></tr>'
  }</table></div>`;
}
function dash() {
  const out = [],
    liveOut = [];
  let nDone = 0,
    nSoon = 0,
    nOver = 0,
    nqc = 0;
  const byOwner = new Map();
  for (let k = 0; k < S.tasks.length; k++) {
    const t = S.tasks[k];
    if (t.o) {
      for (let j = 0; j < t.o.length; j++) {
        const nm = t.o[j],
          arr = byOwner.get(nm);
        if (arr) arr.push(t);
        else byOwner.set(nm, [t]);
      }
    }
    if (done(t)) {
      nDone++;
      continue;
    }
    out.push(t);
    if (waiting(t)) {
      nqc++;
      if (!pendQC(t)) liveOut.push(t);
    } else {
      liveOut.push(t);
      const dd = dueOf(t);
      if (dd) {
        if (dd < TODAY) nOver++;
        else if (days(dd) <= 7) nSoon++;
      }
    }
  }
  const spByLia = new Map();
  for (let k = 0; k < S.sponsors.length; k++) {
    const x = S.sponsors[k],
      ls = ppl(x.lia);
    for (let j = 0; j < ls.length; j++) {
      const arr = spByLia.get(ls[j]);
      if (arr) arr.push(x);
      else spByLia.set(ls[j], [x]);
    }
  }
  const initByLead = new Map();
  for (let k = 0; k < INITS.length; k++) {
    const i = INITS[k];
    for (let j = 0; j < i.lead.length; j++) {
      const arr = initByLead.get(i.lead[j]);
      if (arr) arr.push(i);
      else initByLead.set(i.lead[j], [i]);
    }
  }
  const spw = spItems('').filter((x) => x.due && days(x.due) <= 7),
    hr = new Date().getHours(),
    ovPct = S.tasks.length ? Math.round((100 * nDone) / S.tasks.length) : 0;
  const pcardFast = (n, r) => {
    const l = byOwner.get(n) || [],
      p = pct(l),
      mine = spByLia.get(n) || [],
      sp = mine.filter((x) => x.tier !== TIERS[6]),
      ex = mine.length - sp.length,
      is = initByLead.get(n) || [];
    return `<div class="pr" data-q=""><div class="pr-who">${av(n)}<div class="pr-nm"><a class="l" href="${hl(n)}">${esc(n)}</a><div class="mut sm">${esc(r)}</div>${availBadge(n)}</div></div>
 <div class="pr-in">${
   is
     .map((i) => {
       const q = pct(tasksOf(i.id)),
         { c, ic } = ci(i.id);
       return `<a class="ir ir-lnk" href="#init/${i.id}" style="--c:${c}"><span>${ic}<span>${esc(i.n)}</span></span><b>${q}%</b></a>${bar(q, c)}`;
     })
     .join('') || '<span class="mut sm">None</span>'
 }</div>
 <div class="pr-sp">${mine.length ? `${sp.map((x) => `<a class="tag ${tcls(x.tier)}" href="#sp/${x.id}">${esc(x.n)}</a>`).join('')}${ex ? `<a class="tag" href="#spons">+${ex} potential sponsors</a>` : ''}` : '<span class="mut sm">None</span>'}</div>
 <div class="pr-p"><div class="row"><div style="flex:1">${bar(p)}</div><b>${p}%</b></div></div></div>`;
  };
  const scopedTasks = DASH_MINE && ME ? liveOut.filter((t) => t.o.includes(ME) || t.s.includes(ME)) : liveOut,
    cSoon = scopedTasks.filter(soon).length,
    cOver = scopedTasks.filter(over).length,
    cUn = scopedTasks.filter((t) => !t.o.length).length,
    cHigh = scopedTasks.filter((t) => t.p === 'High').length,
    shownTasks =
      DASH_CHIP === 'soon'
        ? scopedTasks.filter(soon)
        : DASH_CHIP === 'over'
          ? scopedTasks.filter(over)
          : DASH_CHIP === 'unassigned'
            ? scopedTasks.filter((t) => !t.o.length)
            : DASH_CHIP === 'high'
              ? scopedTasks.filter((t) => t.p === 'High')
              : scopedTasks,
    chips = [
      ['soon', 'Due this week', cSoon],
      ['over', 'Overdue', cOver],
      ['unassigned', 'Unassigned', cUn],
      ['high', 'High priority', cHigh],
    ].filter(([k, , n]) => n > 0 || DASH_CHIP === k),
    nAct = actUnread();
  return `<section class="welcome"><div><h1>Good ${hr < 12 ? 'morning' : hr < 18 ? 'afternoon' : 'evening'}${ME ? ', ' + esc(ME) : ''}!</h1></div><div class="row wel-act"><button type="button" class="g" data-ic="label" onclick="weeklyDigest()">${I('<path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M9 12h6M9 16h4"/>')}<span>Weekly update</span></button><button type="button" class="g act-btn" data-ic="label" onclick="activityOpen()">${I('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>')}<span>Activity</span>${nAct ? `<span class="act-dot">${nAct}</span>` : ''}</button></div></section><div class="tiles"><div class="tl"><b>${ovPct}%</b><span>Overall progress</span></div><button type="button" class="tl tl-btn" title="View completed tasks" onclick="viewLogs('')"><b>${nDone}</b><span>Completed</span></button><button type="button" class="tl tl-btn${DASH_CHIP === 'soon' ? ' active' : ''}" title="Filter tasks due this week" onclick="dashFilter('soon')"><b>${nSoon}</b><span>Due this week</span></button><button type="button" class="tl tl-btn${nOver ? ' late' : ''}${DASH_CHIP === 'over' ? ' active' : ''}" title="Filter overdue tasks" onclick="${nOver || DASH_CHIP === 'over' ? "dashFilter('over')" : nqc ? "location.hash='qc'" : ''}"><b>${nOver}</b><span>Overdue${nqc ? ` · <span class="l" onclick="event.stopPropagation();location.hash='qc'">${nqc} in QC</span>` : ''}</span></button></div><div class="sec"><span>Action Items <span class="sec-n">${shownTasks.length}</span></span><span class="row">${taskViewToggle()}${
    ME
      ? segBar(
          [
            { text: 'All', active: !DASH_MINE, onclick: 'DASH_MINE=false;render()' },
            { text: 'Mine', active: DASH_MINE, onclick: 'DASH_MINE=true;render()' },
          ],
          'Task scope',
        )
      : ''
  }<button class="p" onclick="edit('','','${DASH_MINE && ME ? esc(ME).replace(/'/g, '’') : ''}')">+ Add item</button></span></div>${pillBar(
    chips.map(([k, lbl_, n]) => ({
      text: lbl_,
      count: n,
      active: DASH_CHIP === k,
      tone: k === 'over' ? 'bad' : '',
      cls: 'dchip',
      onclick: `dashFilter('${k}')`,
    })),
    { label: 'Quick filters', cls: 'dchips', clearFn: DASH_CHIP ? "DASH_CHIP='';render()" : '' },
  )}<div class="card np">${taskViewRender(shownTasks, 1, 1, DASH_CHIP ? 'No tasks match this filter.' : DASH_MINE ? 'None of your tasks are outstanding.' : 'Nothing outstanding.', DASH_MINE && ME ? S.tasks.filter((t) => done(t) && (t.o.includes(ME) || t.s.includes(ME))) : S.tasks.filter(done))}</div>${
    spw.length
      ? `<div class="sec"><span>Sponsor follow-ups due this week <span class="sec-n">${spw.length}</span></span></div><div class="card np">${spTable(spw)}</div>`
      : ''
  }<div class="sec"><span>Team Progress <span class="sec-n">${PPL.length}</span></span></div><div class="team"><div class="pr pr-h" aria-hidden="true"><span>Person</span><span>Initiatives led</span><span>Sponsors</span><span>Their tasks done</span></div><div class="tt" data-tk="team">${PPL.map(([n, r]) => pcardFast(n, r)).join('')}</div></div>`;
}
/* ---- initiatives ---- */
// Initiative table row: name + sponsors, team avatars (supporting faded), progress, next step, status dot.
const icard = (i) => {
  const t = tasksOf(i.id),
    { c, ic } = ci(i.id),
    st = istat(i.id),
    nx = urgSort(t.filter((x) => !done(x)))[0],
    no = t.filter(over).length,
    sp = [
      ...new Set(
        spo(i)
          .map((x) => x.n)
          .concat(i.xs || []),
      ),
    ],
    sps = sp.slice(0, 3).join(' · ') + (sp.length > 3 ? ` +${sp.length - 3}` : '');
  return `<a class="itr" style="--c:${c}" href="#init/${i.id}"><span class="ico">${ic}</span><span class="itn"><b>${esc(i.n)}</b>${sp.length ? `<small>${esc(sps)}</small>` : ''}</span><span class="avs">${i.lead.map(av).join('')}${supOf(
    i,
  )
    .map((n) => av(n, 'sup'))
    .join(
      '',
    )}</span><span class="itp">${bar(pct(t), c)}<b>${t.filter(done).length}/${t.length}</b></span><span class="itx">${
    nx
      ? `<span>${esc(nx.n)}</span><small${over(nx) ? ' class="late"' : ''}>${esc(nx.due ? sdate(nx.due) : nx.when || 'TBC')}${no ? ` · ${no} overdue` : ''}</small>`
      : '<span class="mut">All tasks completed</span>'
  }</span><span class="dst d-${sc(st)}">${st}</span></a>`;
};
// At-risk initiatives first, finished ones last.
const IRANK = { 'At Risk': 0, 'In Progress': 1, 'Not Started': 2, Completed: 3 };
// Default 2026/27 tenure windows & flagship milestones for the Roadmap view.
const RM_SPAN = {
  SSD: ['2026-08-01', '2026-09-20', '2026-09-10'],
  SOC: ['2026-07-01', '2027-03-31'],
  TAB: ['2026-07-01', '2027-08-31'],
  TOWN: ['2026-09-15', '2026-11-20', '2026-11-05'],
  BMS: ['2026-11-01', '2027-03-15', '2026-11-20'],
  FINLIT: ['2026-12-01', '2027-02-28'],
  CASE: ['2026-07-15', '2027-04-15'],
  RCE: ['2026-12-01', '2027-03-31'],
  CCBF: ['2027-01-15', '2027-03-31'],
  CCLC: ['2027-01-15', '2027-03-31'],
  CCET: ['2027-01-15', '2027-03-31'],
  TMCF: ['2026-11-01', '2027-04-10', '2027-04-02'],
  SMCS: ['2027-01-10', '2027-04-20', '2027-04-10'],
  EXP: ['2027-05-15', '2027-08-31'],
};
function initRoadmap() {
  const startMs = Date.parse('2026-07-01T00:00:00Z'),
    endMs = Date.parse('2027-08-31T00:00:00Z'),
    totMs = endMs - startMs,
    pos = (isoStr) => Math.max(0, Math.min(100, ((Date.parse(isoStr + 'T00:00:00Z') - startMs) / totMs) * 100));
  const months = [
    ['Jul', '2026-07-01'],
    ['Aug', '2026-08-01'],
    ['Sep', '2026-09-01'],
    ['Oct', '2026-10-01'],
    ['Nov', '2026-11-01'],
    ['Dec', '2026-12-01'],
    ['Jan ’27', '2027-01-01'],
    ['Feb', '2027-02-01'],
    ['Mar', '2027-03-01'],
    ['Apr', '2027-04-01'],
    ['May', '2027-05-01'],
    ['Jun', '2027-06-01'],
    ['Jul', '2027-07-01'],
    ['Aug', '2027-08-01'],
  ];
  const todayX = pos(TODAY);
  const rows = INITS.map((i) => {
    const t = tasksOf(i.id),
      p = pct(t),
      { c, ic } = ci(i.id),
      st = istat(i.id),
      def = RM_SPAN[i.id] || ['2026-10-01', '2027-04-30'];
    let sD = def[0],
      eD = def[1];
    t.forEach((x) => {
      const dd = dueOf(x);
      if (!dd) return;
      if (dd < sD) sD = dd;
      if (dd > eD) eD = dd;
    });
    const left = pos(sD),
      width = Math.max(3, pos(eD) - left),
      ms = def[2] ? pos(def[2]) : null;
    return `<div class="rm-r"><a class="rm-lbl" href="#init/${i.id}" style="--c:${c}"><span class="ico">${ic}</span><span class="rm-nm"><b>${esc(i.n)}</b><small class="mut">${p}% · <span class="d-${sc(st)}">${st}</span></small></span></a><div class="rm-trk"><a class="rm-bar" href="#init/${i.id}" style="left:${left.toFixed(2)}%;width:${width.toFixed(2)}%;--c:${c}" title="${esc(i.n)} (${esc(i.tl || sD + ' – ' + eD)}) · ${p}% done"><i style="width:${p}%"></i><span>${esc(i.id)}</span></a>${ms !== null ? `<span class="rm-ms" style="left:${ms.toFixed(2)}%;--c:${c}" title="Key date: ${fdate(def[2])}"></span>` : ''}<span class="rm-now" style="left:${todayX.toFixed(2)}%"></span></div></div>`;
  }).join('');
  // Team availability heatband across 28 half-month buckets
  const heatCells = [];
  for (let mIdx = 0; mIdx < months.length; mIdx++) {
    const ym = months[mIdx][1].slice(0, 7);
    [
      [ym + '-01', ym + '-15'],
      [ym + '-16', ym + '-31'],
    ].forEach(([a, b]) => {
      const hits = (S.avail || []).filter((e) => e.av !== 'Available' && e.start <= b && (e.end || e.start) >= a),
        whoU = new Set(hits.filter((e) => e.av === 'Unavailable').map((e) => e.who)),
        whoL = new Set(hits.filter((e) => e.av === 'Limited').map((e) => e.who)),
        cls = whoU.size >= 3 ? 'r' : whoU.size ? 'a' : whoL.size ? 'y' : '',
        tip = hits.length
          ? `${fdate(a)} – ${b.slice(8)}: ${[...whoU].length ? [...whoU].join(', ') + ' unavailable' : ''}${whoU.size && whoL.size ? '; ' : ''}${whoL.size ? [...whoL].join(', ') + ' limited' : ''}`
          : 'Everyone free';
      heatCells.push(`<span class="rm-hc ${cls}" title="${esc(tip)}"></span>`);
    });
  }
  return `<div class="card np rm-wrap"><div class="rm"><div class="rm-r rm-h"><div class="rm-lbl mut sm">Initiative</div><div class="rm-trk rm-ms-h">${months.map(([l]) => `<span>${l}</span>`).join('')}<span class="rm-now rm-now-lbl" style="left:${todayX.toFixed(2)}%">Today</span></div></div>${rows}<div class="rm-r rm-av"><div class="rm-lbl mut sm"><b>Team availability</b><small>Exam / travel heatband</small></div><div class="rm-trk rm-heat">${heatCells.join('')}<span class="rm-now" style="left:${todayX.toFixed(2)}%"></span></div></div></div></div>`;
}
const inits = () => {
  const ranked = INITS.map((i) => [i, IRANK[istat(i.id)]]).sort((a, b) => a[1] - b[1]);
  const toggle = segBar(
    [
      { text: 'List', active: INIT_VIEW === 'list', onclick: "setInitView('list')" },
      { text: 'Roadmap', active: INIT_VIEW === 'roadmap', onclick: "setInitView('roadmap')" },
    ],
    'Initiative view',
  );
  return `<div class="hd"><h2>Initiative Tracker</h2><span class="row">${toggle}<button class="p" onclick="initForm()">+ Add initiative</button></span></div>${
    INIT_VIEW === 'roadmap'
      ? initRoadmap()
      : `<div class="card np itb"><div class="itr ith" aria-hidden="true"><span></span><span>Initiative</span><span>Team</span><span>Progress</span><span>Next step</span><span>Status</span></div>${ranked.map(([i]) => icard(i)).join('')}</div>`
  }`;
};
function initPage(id) {
  const i = ini(id),
    l = tasksOf(id),
    p = pct(l),
    { c, ic } = ci(id),
    s = istat(id),
    sup = supOf(i),
    sps = spo(i),
    isCustom = /^i\d+$/.test(id),
    dlvs = S.sponsors.flatMap((sp) =>
      (sp.dlv || [])
        .filter((d) => d.i === id && !['Delivered', 'Not applicable'].includes(d.st))
        .map((d) => ({ s: sp, id: d.id, k: 'Deliverable', who: ppl(d.who), due: d.due, n: d.n, st: d.st })),
    );
  const spTag = (x) => {
    const e = (x.eng || []).find((q) => q.i === id && q.st !== 'Not proceeding');
    return `<a class="tag ${tcls(x.tier)}" href="#sp/${x.id}">${esc(x.n)}${e ? ` · ${esc(e.st)}` : ''}</a>`;
  };
  return `<a class="l back" href="#inits">${I('<path d="M15 18l-6-6 6-6"/>')}Initiative Tracker</a><div class="ban" style="--c:${c}">${ring(p, c)}<div class="ban-m"><h2>${esc(i.n)}</h2><span class="tag w ${sc(s)}">${s}</span></div><div class="ban-act"><button class="g" data-ic="edit" aria-label="Edit initiative" title="Edit initiative" onclick="initForm('${id}')">${IC_EDIT_SVG}</button>${isCustom ? `<button class="g bad" data-ic="del" aria-label="Delete initiative" title="Delete initiative" onclick="ask('Delete this initiative?',()=>{del('inits','${id}');const ix=INITS.findIndex(x=>x.id==='${id}');if(ix>=0)INITS.splice(ix,1);rebuildInitIndex();location.hash='inits'})">${IC_DEL_SVG}</button>` : ''}</div></div>
 <div class="grid g2"><div class="card"><h3>Purpose & objectives</h3><p>${esc(i.pur)}</p><h3>Expected outcomes</h3><p>${esc(i.out)}</p><h3>Timeline</h3><p>${esc(i.tl)}</p>${i.ctx ? `<h3>Latest update</h3><p>${esc(i.ctx)}</p>` : ''}</div>
 <div class="card"><h3>Team</h3><p><b>PIC:</b> ${i.lead.length ? i.lead.map((n) => `<a class="l" href="${hl(n)}">${esc(n)}</a>`).join(', ') : UNT}</p>${sup.length ? `<p><b>Supporting:</b> ${sup.map((n) => `<a class="l" href="${hl(n)}">${esc(n)}</a>`).join(', ')}</p>` : ''}<h3>Sponsors & partners</h3><div>${sps.map(spTag).join('')}${(
   i.xs || []
 )
   .filter((x) => !sps.some((sp) => sp.n === x))
   .map((x) => `<span class="tag">${esc(x)}</span>`)
   .join('')}${sps.length || (i.xs || []).length ? '' : '—'}</div></div></div>
 <div class="sec"><span>Action Items <span class="sec-n">${l.filter(live).length}</span></span><span class="row">${taskViewToggle()}<button class="g" onclick="viewLogs('','${id}')">Show completed</button><button class="p" onclick="edit('','${id}')">+ Add item</button></span></div><div class="card np">${taskViewRender(
   l.filter(live),
   0,
   true,
   l.length ? 'All tasks completed.' : 'No tasks yet.',
   l.filter(done),
 )}</div>${
   dlvs.length
     ? `<div class="sec"><span>Sponsor Deliverables <span class="sec-n">${dlvs.length}</span></span></div><div class="card np">${spTable(dlvs)}</div>`
     : ''
 }`;
}
// Task row: title with initiative/priority underneath, owner avatars, short deadline, status, actions on hover.
const sdate = (d) => {
  if (!d) return '';
  let v = _sdateCache.get(d);
  if (v === undefined) {
    v = Math.abs(days(d)) > 300 ? fdate(d) : DF_SHORT.format(new Date(d + 'T00:00'));
    _sdateCache.set(d, v);
  }
  return v;
};
const wsub = (t) => {
  if (done(t)) return '';
  if (inQC(t)) return `<small class="tw">In QC since ${sdate(qcSince(t))}</small>`;
  if (pendQC(t)) return `<small class="tw">In QC since ${sdate(t.qcAt || t.upd || TODAY)}</small>`;
  if (qcFix(t)) return '<small class="tw late">Changes requested</small>';
  if (over(t)) {
    const n = -days(dueOf(t));
    return `<small class="tw late">${n} day${n === 1 ? '' : 's'} overdue</small>`;
  }
  return '';
};
const towner = (t) =>
  t.o.length
    ? `<span class="tow" title="${esc(t.o.join(', '))}"><span class="avs">${t.o
        .slice(0, 3)
        .map(av)
        .join(
          '',
        )}</span><span>${esc(t.o[0])}${t.o.length > 1 ? ` <span class="mut">+${t.o.length - 1}</span>` : ''}</span></span>`
    : `<span class="tow mut"><span class="av av0">${I('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>')}</span>Unassigned</span>`;
const trow = (t, full) => {
  const { c, ic } = ci(t.i),
    ov = over(t),
    dn = done(t),
    iname = ini(t.i).n,
    meta = [
      full ? `<span class="tini" style="--c:${c}">${ic}<span>${esc(iname)}</span></span>` : '',
      t.p === 'Medium' ? '' : `<span class="tpri ${t.p === 'High' ? 'hi' : ''}">${t.p} priority</span>`,
    ].filter(Boolean);
  return `<tr class="click ${ov ? 'ov' : ''} ${dn ? 'dn' : ''}" data-q="${esc([t.n, t.note, t.d, t.o.join(' '), t.i, iname, t.st, t.p].join(' ').toLowerCase())}" data-fs="${esc(t.st)}" data-fp="${esc(t.p)}" data-fo="${esc('|' + t.o.join('|') + '|')}" data-fi="${esc(t.i)}" onclick="viewItem('${t.id}')"><td><div class="tnm" title="${esc(t.n)}">${esc(t.n)}</div>${meta.length ? `<div class="tmeta">${meta.join('')}</div>` : ''}</td><td>${towner(t)}</td><td class="tdue ${ov ? 'redt' : ''}">${shortDue(t, 'TBC')}${wsub(t)}</td><td><select class="ss ${sc(t.st)}" data-st="${t.id}" aria-label="Task status" onclick="event.stopPropagation()">${ST.map((x) => `<option ${x === t.st ? 'selected' : ''}>${x}</option>`).join('')}</select></td><td class="tact"><button type="button" class="g" data-ic="edit" aria-label="Edit" title="Edit" onclick="event.stopPropagation();edit('${t.id}')">${IC_EDIT_SVG}</button> <button type="button" class="g bad" data-ic="del" aria-label="Delete" title="Delete" onclick="event.stopPropagation();ask('Delete this task?',()=>del('tasks','${t.id}'))">${IC_DEL_SVG}</button></td></tr>`;
};
const tfbar = (l, ini_, own_) => {
  const opt = (a, all) =>
      `<option value="">${all}</option>` + a.map((x) => `<option value="${esc(x)}">${esc(x)}</option>`).join(''),
    own = [...new Set(l.flatMap((t) => t.o))].sort(),
    ins = [...new Set(l.map((t) => t.i))],
    liveSt = ST.filter((x) => x !== 'Completed' && x !== 'Pending QC');
  return `<div class="tfb"><input type="search" class="tq" placeholder="Search tasks…" aria-label="Search tasks"><select class="tf" data-k="fs" aria-label="Filter by status">${opt(liveSt, 'All statuses')}</select><select class="tf" data-k="fp" aria-label="Filter by priority">${opt(['High', 'Medium', 'Low'], 'All priorities')}</select>${ini_ ? `<select class="tf" data-k="fi" aria-label="Filter by initiative">${opt(ins, 'All initiatives')}</select>` : ''}${own_ ? `<select class="tf" data-k="fo" aria-label="Filter by assignee">${opt(own, 'All assignees')}</select>` : ''}<label class="tf-od"><input type="checkbox" class="tod"> Overdue only</label><span class="mut sm tcnt"></span></div>`;
};
function ttMaterialize(w) {
  if (!w || !w.dataset.ttid) return;
  const tid = +w.dataset.ttid,
    rest = _ttRest.get(tid);
  if (!rest) return;
  _ttRest.delete(tid);
  const miss = w.querySelector('.tmiss'),
    html = rest.list.map((t) => trow(t, rest.full)).join('');
  if (miss) miss.insertAdjacentHTML('beforebegin', html);
  else {
    const tb = w.querySelector('tbody') || w.querySelector('table');
    if (tb) tb.insertAdjacentHTML('beforeend', html);
  }
  if (window.UKECSync && window.matchMedia('(max-width: 820px)').matches) UKECSync.enhance();
}
const ttable = (l, full, own_ = !full, empty = 'No tasks yet.') => {
  // Short lists skip search and filters: you can see every row anyway.
  const sorted = urgSort(l);
  let head = sorted,
    ttAttr = '';
  if (sorted.length > TT_N) {
    const tid = ++_ttSeq;
    head = sorted.slice(0, TT_N);
    _ttRest.set(tid, { list: sorted.slice(TT_N), full });
    ttAttr = ` data-ttid="${tid}"`;
  }
  return (
    (l.length >= 8 ? tfbar(l, full, own_) : '') +
    `<div class="wrap tt tk"${ttAttr}><table><tr><th>Task</th><th>Assigned</th><th>Deadline</th><th>Status</th><th></th></tr>${
      head.map((t) => trow(t, full)).join('') || `<tr class="tnone"><td colspan=5 class="mut">${empty}</td></tr>`
    }<tr class="tnone tmiss" hidden><td colspan=5 class="mut">No tasks match your filters.</td></tr></table></div>`
  );
};
function ttFilter(box) {
  const q = (box.querySelector('.tq') ? box.querySelector('.tq').value : '').trim().toLowerCase(),
    f = {};
  box.querySelectorAll('select.tf').forEach((e) => {
    if (e.value) f[e.dataset.k] = e.value;
  });
  const od = !!(box.querySelector('.tod') && box.querySelector('.tod').checked),
    hasFilter = !!(q || od || Object.keys(f).length),
    w = box.querySelector('.tt');
  if (hasFilter && w) ttMaterialize(w);
  let n = 0,
    tot = 0;
  const fKeys = Object.keys(f);
  box.querySelectorAll('[data-q]').forEach((r) => {
    tot++;
    const ok =
      (!q || r.dataset.q.includes(q)) &&
      (!fKeys.length ||
        fKeys.every((k) => (k === 'fo' ? r.dataset.fo.includes('|' + f.fo + '|') : r.dataset[k] === f[k]))) &&
      (!od || r.classList.contains('ov'));
    r.hidden = !ok;
    if (ok) n++;
  });
  const m = box.querySelector('.tmiss');
  if (m) m.hidden = !(tot && !n);
  const tcnt = box.querySelector('.tcnt');
  if (tcnt) tcnt.textContent = n < tot ? `${n} of ${tot}` : '';
  ttFit(box);
}
// Long lists show their first TT_N rows and a "Show all" button instead of scrolling inside the page.
const TT_N = 10,
  TT_ALL = new Set();
function ttFit(box) {
  const w = box.querySelector('.tt');
  if (!w) return;
  const all = (location.hash || '#dash') + '|' + (w.dataset.tk || [...$('main').querySelectorAll('.tt')].indexOf(w)),
    open = TT_ALL.has(all);
  if (open) ttMaterialize(w);
  const rest = w.dataset.ttid ? _ttRest.get(+w.dataset.ttid) : null,
    restCount = rest ? rest.list.length : 0,
    rs = [...w.querySelectorAll('[data-q]')].filter((r) => !r.hidden),
    total = rs.length + restCount;
  w.querySelectorAll('.tcut').forEach((r) => r.classList.remove('tcut'));
  if (!open && rs.length > TT_N) {
    for (let k = TT_N; k < rs.length; k++) rs[k].classList.add('tcut');
  }
  let b = w.nextElementSibling && w.nextElementSibling.classList.contains('tmore') ? w.nextElementSibling : null;
  if (total <= TT_N) return b && b.remove();
  if (!b) {
    b = document.createElement('button');
    b.type = 'button';
    b.className = 'g tmore';
    w.after(b);
  }
  b.textContent = open ? 'Show fewer' : `Show all ${total}`;
  b.onclick = () => {
    open ? TT_ALL.delete(all) : TT_ALL.add(all);
    ttFit(box);
  };
}
const _glossGroups = new Map();
function glossRenderGroup(sec) {
  if (!sec || sec.dataset.built) return;
  const g = sec.dataset.g,
    l = _glossGroups.get(g);
  if (!l) return;
  sec.dataset.built = '1';
  const box = sec.querySelector(':scope > div');
  if (!box) return;
  box.innerHTML = `<div class="wrap tt" data-tk="g-${esc(g)}"><table><tr><th>Full Name</th><th>Preferred Name (Short Form)</th><th>University</th><th>Email</th><th>Contact Number</th><th></th></tr>${l
    .map((x) => {
      const pMatch = PPL.find(
        (p) =>
          p[0].toLowerCase() === (x.pref || '').toLowerCase() ||
          x.name.toLowerCase().startsWith(p[0].toLowerCase() + ' '),
      );
      return `<tr data-q="${esc((x.name + ' ' + x.pref + ' ' + x.uni + ' ' + x.email + ' ' + (x.phone || '') + ' ' + x.grp).toLowerCase())}"><td><b>${pMatch ? `<a class="l" href="${hl(pMatch[0])}">${esc(x.name)}</a>` : esc(x.name)}</b></td><td>${esc(x.pref)}</td><td>${esc(x.uni)}</td><td>${x.email ? `<a class="l" href="mailto:${esc(x.email)}">${esc(x.email)}</a>` : ''}</td><td style="white-space:nowrap">${esc(x.phone || '').replace(/\n/g, '<br>')}</td><td class="tact"><button class="g" data-ic="edit" aria-label="Edit" title="Edit" onclick="gForm('${x.id}')">${IC_EDIT_SVG}</button> <button class="g bad" data-ic="del" aria-label="Delete" title="Delete" onclick="gDel('${x.id}')">${IC_DEL_SVG}</button></td></tr>`;
    })
    .join('')}</table></div>`;
  ttFit(sec);
  if (window.UKECSync && window.matchMedia('(max-width: 820px)').matches) UKECSync.enhance();
}
function gdRun(card) {
  const q = card.querySelector('.tq').value.trim().toLowerCase(),
    role = card.querySelector('select.tf').value;
  if (!q && !role) {
    card.querySelectorAll('.gsec').forEach((sec) => {
      sec.hidden = false;
      if (sec.dataset.built) {
        sec.querySelectorAll('[data-q]').forEach((r) => (r.hidden = false));
        ttFit(sec);
      }
    });
    card.querySelector('.gmiss').hidden = true;
    card.querySelector('.tcnt').textContent = '';
    return;
  }
  let n = 0,
    tot = 0;
  card.querySelectorAll('.gsec').forEach((sec) => {
    const g = sec.dataset.g,
      roleOk = !role || g === role;
    if (roleOk) glossRenderGroup(sec);
    const rs = sec.dataset.built ? [...sec.querySelectorAll('[data-q]')] : [];
    const totalInGrp = (_glossGroups.get(g) || rs).length;
    let v = 0;
    if (roleOk) {
      rs.forEach((r) => {
        const ok = !q || r.dataset.q.includes(q);
        r.hidden = !ok;
        if (ok) v++;
      });
    }
    const show = roleOk && (!q || v > 0);
    sec.hidden = !show;
    sec.open = show; // groups start collapsed; searching opens the matches
    if (show) {
      n += v;
      ttFit(sec);
    }
    tot += totalInGrp;
  });
  card.querySelector('.gmiss').hidden = n > 0;
  card.querySelector('.tcnt').textContent = `${n} of ${tot}`;
}
function ttInit() {
  document.querySelectorAll('.tfb:not(.gtb)').forEach((b) => {
    const box = b.parentElement;
    const run = () => ttFilter(box);
    b.addEventListener('input', run);
    b.addEventListener('change', run);
    run();
  });
  document.querySelectorAll('.gtb').forEach((b) => {
    const c = b.parentElement,
      run = () => gdRun(c);
    b.addEventListener('input', run);
    b.addEventListener('change', run);
    c.querySelectorAll('.gsec').forEach((sec) => {
      if (sec.open) glossRenderGroup(sec);
      sec.addEventListener('toggle', () => {
        if (sec.open) glossRenderGroup(sec);
      });
    });
  });
  document.querySelectorAll('.tt').forEach((w) => {
    if (!w.parentElement.querySelector('.tfb') && !w.closest('.gsec')) ttFit(w.parentElement);
  });
}
/* ---- my tasks ---- */
function mePage(n) {
  const sel = `<select aria-label="Switch profile" onchange="location.hash='me/'+encodeURIComponent(this.value)">${PPL.map((p) => `<option ${p[0] === n ? 'selected' : ''}>${p[0]}</option>`).join('')}</select>`;
  if (!n)
    return `<div class="hd"><h2>My Profile</h2>${sel}</div><div class="card">Choose your name under “Signed in as” in the sidebar.</div>`;
  const isMe = !ME || ME === n,
    l = S.tasks.filter((t) => t.o.includes(n) || t.s.includes(n)),
    s = stats(l),
    pp = PPL.find((p) => p[0] === n) || ['', ''],
    mine = S.sponsors.filter((x) => ppl(x.lia).includes(n)),
    sp = mine.filter((x) => x.tier !== TIERS[6]),
    ex = mine.length - sp.length,
    is = INITS.filter((i) => i.lead.includes(n) || l.some((t) => t.i === i.id)),
    spi = spItems(n),
    dir = (S.gloss || []).find(
      (x) =>
        x.k === 'person' &&
        ((x.pref || '').toLowerCase() === n.toLowerCase() ||
          (x.name || '').toLowerCase().startsWith(n.toLowerCase() + ' ')),
    ),
    contact = dir
      ? [
          dir.uni ? esc(dir.uni) : '',
          dir.email ? `<a class="l" href="mailto:${esc(dir.email)}">${esc(dir.email)}</a>` : '',
          dir.phone ? esc(dir.phone.split('\n')[0]) : '',
        ]
          .filter(Boolean)
          .join(' · ')
      : '';
  return `<div class="hd"><h2>${isMe ? 'My Profile' : esc(n) + '’s Profile'}</h2><div class="row">${!isMe ? `<button class="g" onclick="setMe('${esc(n).replace(/'/g, '’')}')">Sign in as ${esc(n)}</button>` : ''}${sel}</div></div><div class="hero">${av(n)}<div class="hero-info"><h2>${esc(n)}${availBadge(n)}</h2><div>${esc(pp[1])}</div>${contact ? `<div class="sm mut hero-ct">${contact}</div>` : ''}<label class="upb">${pf(n) ? 'Change' : 'Upload'} photo<input type="file" accept="image/*" hidden onchange="upPhoto(this,'${esc(n)}')"></label>${S.profiles.find((x) => x.id === n) ? ` <button class="upb" onclick="del('profiles','${esc(n)}');render()">Remove photo</button>` : ''}</div><div class="hero-stats">${ring(pct(l))}<span class="mut sm">${s.out} left</span><div class="hbar"><span>${s.out} left<b>${pct(l)}%</b></span>${bar(pct(l))}</div></div></div>
 <div class="sec"><span>${isMe ? 'My' : esc(n) + '’s'} Initiatives <span class="sec-n">${is.length}</span></span></div><div class="grid g3 hs3">${is
   .map((i) => {
     const t = tasksOf(i.id),
       m = t.filter((x) => x.o.includes(n) || x.s.includes(n)),
       st = istat(i.id),
       { c, ic } = ci(i.id);
     return `<a class="ic" style="--c:${c}" href="#init/${i.id}"><div class="ich"><span class="ico">${ic}</span><span>${esc(i.n)}</span></div><div class="icb"><div class="row"><div style="flex:1">${bar(pct(t), c)}</div><b style="color:${c}">${pct(t)}%</b></div><div class="ic-ft mut sm"><span>${m.filter(done).length}/${m.length} tasks done</span><span class="dst d-${sc(st)}">${st}</span></div></div></a>`;
   })
   .join('')}</div>
 ${mine.length ? `<div class="sec"><span>${isMe ? 'My' : esc(n) + '’s'} Sponsors <span class="sec-n">${mine.length}</span></span></div><div class="grid ${sp.length + (ex ? 1 : 0) === 3 ? 'g3' : 'g4'} hs4">${sp.map((x) => `<a class="sc ${tcls(x.tier)}" href="#sp/${x.id}"><div class="lg">${logo(x)}</div><b>${esc(x.n)}</b><div><span class="tag ${tcls(x.tier)}">${esc(x.tier)}</span></div></a>`).join('')}${ex ? `<a class="sc sc-more tr6" href="#spons"><b>+${ex}</b><span class="mut sm">Potential Sponsors</span></a>` : ''}</div>` : ''}
 ${spi.length ? `<div class="sec"><span>Sponsor follow-ups & deliverables <span class="sec-n">${spi.length}</span></span></div><div class="card np">${spTable(spi)}</div>` : ''}
 <div class="sec"><span>Action Items <span class="sec-n">${l.filter(live).length}</span></span><span class="row">${taskViewToggle()}<button class="g" onclick="viewLogs('${esc(n).replace(/'/g, '’')}')">Show completed</button><button class="p" onclick="edit('','','${esc(n).replace(/'/g, '’')}')">+ Add item</button></span></div><div class="card np">${taskViewRender(
   l.filter(live),
   1,
   false,
   'No tasks yet.',
   l.filter(done),
 )}</div>`;
}
// Label/value table, two pairs per row; empty values are left out.
const vtab = (kv) => {
  const l = kv.filter((x) => x[1]),
    rs = [];
  for (let k = 0; k < l.length; k += 2) rs.push(l.slice(k, k + 2));
  return `<table class="vi-t">${rs.map((r) => `<tr>${r.map(([k, v]) => `<th>${k}</th><td>${v}</td>`).join('')}</tr>`).join('')}</table>`;
};
function viewItem(id) {
  const t = S.tasks.find((x) => x.id === id);
  if (!t) return;
  const d = $('#dlg'),
    row = kvRow,
    copyUrl = (u) => copyText(u, 'Link copied');
  // History: newest first, without repeating the task title; older entries fold away.
  const hl = (S.log || [])
      .filter((x) => x.tid === id || (!x.tid && String(x.text || '').includes('“' + t.n + '”')))
      .sort((a, b) => String(b.t).localeCompare(String(a.t)))
      .slice(0, 12)
      .map(
        (x) =>
          `<li><span class="mut">${fdate(String(x.t).slice(0, 10))} · ${esc(x.who)}</span> ${esc(
            String(x.text || '')
              .replace(new RegExp('( of| on| for)? “' + t.n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '”'), '')
              .replace('Pending External Response', 'Pending QC'),
          )}</li>`,
      ),
    hist = hl.length
      ? `<ul class="vi-h">${hl.slice(0, 2).join('')}</ul>${hl.length > 2 ? `<details class="vi-hm"><summary>Show all ${hl.length}</summary><ul class="vi-h">${hl.slice(2).join('')}</ul></details>` : ''}`
      : '',
    viLinks = (t.links || []).length
      ? (t.links || [])
          .map(
            (l, ix) =>
              `<div class="vi-lk"><a class="l" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(lkName(l))}</a><span class="vi-lka"><label class="qcb sm"><input type="checkbox" data-vilk="${ix}" ${l.qc && l.qc.on ? 'checked' : ''}> QC</label>${qcShown(l) ? `<span class="tag ${qcCls(l.qc.st)}">${esc(l.qc.st)}</span>` : ''}<button type="button" class="g" data-vicp="${ix}" aria-label="Copy link" title="Copy link"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg></button></span></div>`,
          )
          .join('')
      : '';
  d.innerHTML = `<h3 tabindex="-1" autofocus style="max-width:none;outline:none">${esc(t.n)}</h3>${vtab([
    ['Initiative', t.i ? `<a href="#init/${t.i}" onclick="$('#dlg').close()">${ichip(t.i)}</a>` : ''],
    [
      'Status',
      `<select id="vi_st" class="ss ${sc(t.st)}" aria-label="Task status">${ST.map((x) => `<option ${x === t.st ? 'selected' : ''}>${x}</option>`).join('')}</select>`,
    ],
    ['Owner(s)', own(t)],
    ['Supporting', esc((t.s || []).join(', '))],
    ['Priority', `<span class="tag ${t.p === 'High' ? 'bad' : t.p === 'Low' ? '' : 'warn'}">${esc(t.p)}</span>`],
    ['Deadline', dlt(t) + wchip(t)],
    ['Completed', t.doneAt && done(t) ? fdate(t.doneAt) : ''],
    ['Last updated', t.upd ? fdate(t.upd) : ''],
  ])}${row('Description', esc(t.d).replace(/\n/g, '<br>'))}${row(
    'Notes',
    `${t.note ? `<div class="vi-nt">${esc(t.note).replace(/\n/g, '<br>')}</div>` : ''}<div class="vi-qn"><input id="vi_note" placeholder="Add a quick update…" aria-label="Quick progress note"><button type="button" class="g" id="vi_nadd">Add</button></div>`,
  )}${viLinks ? row('Links', viLinks) : ''}${row('History', hist)}<div class="frow">${!done(t) ? '<button class="p" id="vi_dn">Mark completed</button>' : ''}<button class="${done(t) ? 'p' : 'g'}" id="vi_e">Edit details</button><button class="g" id="vi_x">Close</button></div>`;
  $('#vi_x').onclick = () => d.close();
  $('#vi_e').onclick = () => edit(id);
  if ($('#vi_dn'))
    $('#vi_dn').onclick = () => {
      d.close();
      markDone(id);
    };
  $('#vi_st').onchange = (e) => {
    applyTaskStatus(t, e.target.value);
    viewItem(id);
  };
  const addQuickNote = () => {
    const inp = $('#vi_note'),
      v = inp ? inp.value.trim() : '';
    if (!v) return;
    t.note = t.note ? t.note + '\n' + v : v;
    t.upd = TODAY;
    save('tasks', t);
    logIt('added note on “' + t.n + '”', t.id);
    render();
    viewItem(id);
  };
  $('#vi_nadd').onclick = addQuickNote;
  $('#vi_note').onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addQuickNote();
    }
  };
  d.querySelectorAll('[data-vilk]').forEach(
    (cb) =>
      (cb.onchange = () => {
        const l = (t.links || [])[+cb.dataset.vilk];
        if (!l) return;
        l.qc = cb.checked ? qcNew() : { ...(l.qc || {}), on: false };
        if (cb.checked && !done(t)) setSt(t, 'Pending QC');
        t.upd = TODAY;
        save('tasks', t);
        logIt(`${cb.checked ? 'flagged' : 'removed QC flag from'} “${lkName(l)}” on “${t.n}”`, t.id);
        render();
        viewItem(id);
      }),
  );
  d.querySelectorAll('[data-vicp]').forEach(
    (b) =>
      (b.onclick = () => {
        const l = (t.links || [])[+b.dataset.vicp];
        if (l) copyUrl(l.url);
      }),
  );
  if (!d.open) d.showModal();
}
function viewLogs(n, ini_) {
  const l = S.tasks
      .filter((t) => (!n || t.o.includes(n) || t.s.includes(n)) && (!ini_ || t.i === ini_) && done(t))
      .sort((x, y) => (y.doneAt || y.upd || '').localeCompare(x.doneAt || x.upd || '')),
    d = $('#dlg');
  d.innerHTML = `<h3>Completed items (${l.length})</h3>${
    l.length
      ? `<div class="wrap tk tkd"><table><tr><th>Task</th><th>Assigned</th><th>Completed</th><th></th></tr>${l
          .map((t) => {
            const { c, ic } = ci(t.i);
            return `<tr><td><div class="tnm" title="${esc(t.n)}">${esc(t.n)}</div><div class="tmeta"><span class="tini" style="--c:${c}">${ic}<span>${esc(ini(t.i).n)}</span></span></div></td><td>${towner(t)}</td><td style="white-space:nowrap">${t.doneAt || t.upd ? sdate(t.doneAt || t.upd) : '–'}</td><td class="tact"><button class="g" data-ro="${t.id}">Reopen</button></td></tr>`;
          })
          .join('')}</table></div>`
      : '<div class="mut">No completed items yet.</div>'
  }<div class="frow"><button class="g" id="lg_x">Close</button></div>`;
  $('#lg_x').onclick = () => d.close();
  d.querySelectorAll('[data-ro]').forEach(
    (b) =>
      (b.onclick = () => {
        const t = S.tasks.find((x) => x.id === b.dataset.ro);
        setSt(t, 'In Progress');
        save('tasks', t);
        logIt('reopened “' + t.n + '”', t.id);
        d.close();
        render();
      }),
  );
  d.showModal();
}
/* ---- sponsors ---- */
const MX_SHORT = {
  TMCF: 'TMCF',
  SMCS: 'SMCS',
  CCBF: 'CC: B&F',
  CCLC: 'CC: L&C',
  CCET: 'CC: E&T',
  CASE: 'Case',
  FINLIT: 'FinLit',
  RCE: 'RCE',
  EXP: 'IEP',
};
const ENG_SHORT = {
  'Potential engagement': 'Potential',
  'Under discussion': 'Discussing',
  Agreed: 'Agreed',
  Confirmed: 'Confirmed',
  Completed: 'Done',
  'Not proceeding': 'Declined',
};
function spMatrix(main, oth) {
  const coreIds = ['TMCF', 'SMCS', 'CCBF', 'CCLC', 'CCET', 'CASE', 'FINLIT', 'RCE'],
    extraIds = [
      ...new Set(S.sponsors.flatMap((s) => (s.eng || []).map((e) => e.i)).filter((id) => id && !coreIds.includes(id))),
    ],
    cols = [...coreIds, ...extraIds].filter((id) => INIT_MAP.has(id));
  const allSp = [...main, ...oth];
  const confCounts = cols.map(
    (cid) =>
      allSp.filter((s) => (s.eng || []).some((e) => e.i === cid && ['Agreed', 'Confirmed', 'Completed'].includes(e.st)))
        .length,
  );
  const rowHtml = (s) => {
    const byInit = new Map();
    (s.eng || []).forEach((e) => {
      if (e.i && !byInit.has(e.i)) byInit.set(e.i, e);
    });
    return `<tr><td class="mx-sp"><a class="l" href="#sp/${s.id}"><b>${esc(s.sh || s.n)}</b></a><div class="mut sm">${esc(s.tier)} · ${esc(s.lia)}</div></td>${cols
      .map((cid) => {
        const e = byInit.get(cid);
        if (e) {
          const col = ECOL[e.st] || 'var(--color-muted)';
          return `<td class="mx-c"><button type="button" class="mx-st" style="--st:${col}" title="${esc(s.n)} × ${esc(ini(cid).n)}: ${esc(e.st)}" onclick="engForm('${s.id}','${e.id}')">${esc(ENG_SHORT[e.st] || e.st)}</button></td>`;
        }
        return `<td class="mx-c"><button type="button" class="mx-add" data-ic="none" aria-label="Add ${esc(s.n)} engagement for ${esc(ini(cid).n)}" title="Add engagement" onclick="engForm('${s.id}','','${cid}')">+</button></td>`;
      })
      .join('')}</tr>`;
  };
  return `<div class="card np"><div class="wrap mx-wrap"><table class="mx"><thead><tr><th>Sponsor</th>${cols
    .map(
      (cid, ix) =>
        `<th title="${esc(ini(cid).n)}"><a href="#init/${cid}">${esc(MX_SHORT[cid] || cid)}</a><div class="mx-cnt mut">${confCounts[ix]} confirmed</div></th>`,
    )
    .join('')}</tr></thead><tbody>${main.map(rowHtml).join('')}${
    oth.length
      ? `<tr class="mx-div"><td colspan="${cols.length + 1}" class="mut sm">Potential Sponsors (${oth.length})</td></tr>${oth.map(rowHtml).join('')}`
      : ''
  }</tbody></table></div></div>`;
}
function spons() {
  const main = S.sponsors.filter((s) => s.tier !== TIERS[6]),
    oth = S.sponsors.filter((s) => s.tier === TIERS[6]);
  const card = (s, showTier) => {
    const eng = s.eng || [];
    return `<a class="sc ${tcls(s.tier)}" href="#sp/${s.id}"><div class="lg">${logo(s)}</div>${showTier ? `<span class="sc-tier">${esc(s.tier)}</span>` : ''}<b title="${esc(s.n)}">${esc(s.n)}</b><div class="sm mut">PIC: ${esc(s.lia)}</div>${
      eng.length
        ? `<ul class="sc-ev">${eng
            .slice(0, 3)
            .map((e) => `<li title="${esc(elbl(e))}">${esc(elbl(e))}</li>`)
            .join('')}</ul>`
        : ''
    }${eng.length > 3 ? `<div class="sm mut">+${eng.length - 3} more</div>` : ''}</a>`;
  };
  main.sort((a, b) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier));
  // tiers with one sponsor share a "Partners" section so single cards don't each get a row
  const groups = [],
    singles = [];
  for (const t of new Set(main.map((s) => s.tier))) {
    const g = main.filter((s) => s.tier === t);
    if (g.length > 1) groups.push([t, g]);
    else singles.push(...g);
  }
  if (singles.length) groups.push(['Partners', singles, true]);
  const pic1 = new Set(oth.map((s) => s.lia)).size === 1 ? oth[0].lia : ''; // same PIC for all: say it once
  const toggle = segBar(
    [
      { text: 'Cards', active: SP_VIEW === 'cards', onclick: "setSpView('cards')" },
      { text: 'Matrix', active: SP_VIEW === 'matrix', onclick: "setSpView('matrix')" },
    ],
    'Sponsor view',
  );
  return `<div class="hd"><h2>Sponsor Tracker</h2><span class="row">${toggle}<button class="p" onclick="addOrg()">+ Add sponsor</button></span></div>${
    SP_VIEW === 'matrix'
      ? spMatrix(main, oth)
      : `${groups
          .map(
            ([t, g, mixed]) =>
              `<div class="sec"><span>${esc(t)} <span class="sec-n">${g.length}</span></span></div><div class="grid ${g.length === 3 ? 'g3' : 'g4'}">${g.map((s) => card(s, mixed)).join('')}</div>`,
          )
          .join('')}
 <div class="sec"><span>Potential sponsors <span class="sec-n">${oth.length}</span>${pic1 ? ` <span class="mut sm">· PIC: ${esc(pic1)}</span>` : ''}</span></div><div class="grid g4">${oth.map((s) => `<a class="sc tr6" href="#sp/${s.id}"><div class="row"><div class="lg" style="width:48px;height:48px;margin:0">${logo(s)}</div><div><b>${esc(s.n)}</b>${pic1 ? '' : `<div class="sm mut">PIC: ${esc(s.lia)}</div>`}</div></div></a>`).join('')}</div>`
  }`;
}
function addOrg() {
  form(
    'Add sponsor',
    [
      ['n', 'Organisation name'],
      ['tier', 'Tier', 'sel', TIERS],
    ],
    { n: '', tier: TIERS[6] },
    (r) => {
      if (!r.n.trim()) return say('Name required'), false;
      const s = { ...mkS(r.n.trim(), r.n.trim(), r.tier, [], ''), id: 's' + Date.now(), v: 3 };
      save('sponsors', s);
      location.hash = 'sp/' + s.id;
    },
  );
}
const sget = (id) => S.sponsors.find((x) => x.id === id),
  mut = (id, f) => {
    const s = sget(id);
    f(s);
    save('sponsors', s);
    render();
  };
const setF = (id, k, v, r) => {
    const s = sget(id);
    s[k] = v;
    if (k === 'n') s.sh = v;
    save('sponsors', s);
    if (r) render();
  },
  ECOL = {
    'Potential engagement': 'var(--color-muted)',
    'Under discussion': 'var(--butter-ink)',
    Agreed: 'var(--lavender-ink)',
    Confirmed: 'var(--sage-ink)',
    Completed: 'var(--color-paid)',
    'Not proceeding': 'var(--color-error)',
  };
function engSt(id, e, v) {
  mut(id, (s) => (s.eng.find((x) => x.id === e).st = v));
}
function dlvSt(id, d, v) {
  const s = sget(id),
    x = s.dlv.find((q) => q.id === d);
  if (!x) return;
  if (['Confirmed', 'In progress', 'Delivered'].includes(v) && !x.ev) {
    const dlg = $('#dlg');
    let saved = false;
    dlg.innerHTML = `<h3>Evidence required</h3><p class="mut sm">${esc(s.n)} · ${esc(x.n)} → <b>${esc(v)}</b></p><label for="dlv_ev">Evidence of agreement</label><input id="dlv_ev" placeholder="e.g. Signed MoU, email confirmation on 12 Nov"><div class="frow"><button class="p" id="de_ok">Save &amp; mark ${esc(v)}</button><button class="g" id="de_no">Cancel</button></div>`;
    $('#de_ok').onclick = () => {
      const ev = $('#dlv_ev').value.trim();
      if (!ev) return say('Please enter evidence of the agreement');
      saved = true;
      x.ev = ev;
      x.st = v;
      save('sponsors', s);
      dlg.close();
      render();
    };
    $('#de_no').onclick = () => dlg.close();
    dlg.addEventListener(
      'close',
      () => {
        if (!saved) render();
      },
      { once: true },
    );
    dlg.showModal();
    $('#dlv_ev').focus();
    return;
  }
  x.st = v;
  save('sponsors', s);
  render();
}
function orgForm(id) {
  const s = sget(id);
  form(
    'Edit organisation',
    [
      ['n', 'Name'],
      ['tier', 'Tier', 'sel', TIERS],
      ['lia', 'PIC', 'sel', PEOPLE()],
    ],
    s,
    (r) => {
      if (!r.n.trim()) return say('Name required'), false;
      mut(id, (x) => Object.assign(x, { n: r.n.trim(), sh: r.n.trim(), tier: r.tier, lia: r.lia }));
    },
  );
}
function flDone(id, l, v) {
  mut(id, (s) => (s.log.find((x) => x.id === l).done = v));
}
const PEOPLE = () => [...PPL.map((p) => p[0]), WA],
  NAMES = () => PPL.map((p) => p[0]),
  IOPT = (none) => [['', none], ...INITS.map((i) => [i.id, i.n])];
function form(title, Fs, v, cb, dl) {
  const MV = (k, ty) =>
      Array.isArray(v[k])
        ? v[k]
        : String(v[k] || '')
            .split(/\s*,\s*/)
            .filter(Boolean),
    h = Fs.map(([k, l, ty, o]) =>
      /^ms/.test(ty) ? ((o = [...o, ...MV(k, ty).filter((x) => !o.includes(x))]), [k, l, ty, o]) : [k, l, ty, o],
    )
      .map(
        ([k, l, ty, o]) =>
          `<label>${l}</label>` +
          (ty === 'ms' || ty === 'msx' || ty === 'mss' || ty === 'mssx'
            ? `<details class="dd" id="f_${k}"><summary>${esc(MV(k, ty).join(', ')) || 'Select…'}</summary><div class="ddl">${o.map((x) => `<label><input type="checkbox" value="${esc(x)}" ${MV(k, ty).includes(x) ? 'checked' : ''}>${esc(x)}</label>`).join('')}${ty === 'msx' || ty === 'mssx' ? `<label class="ddo"><input type="checkbox" class="oth">Others…</label><div class="ddn" hidden><input type="text" class="nn" placeholder="New name" aria-label="New name"><button type="button" class="p nb">Add</button></div>` : ''}</div></details>`
            : ty === 'pill'
              ? `<div class="fpills" id="f_${k}" data-val="${esc(v[k] || o[0])}">${o.map((x) => `<button type="button" class="fpill${x === (v[k] || o[0]) ? ' on' : ''}" data-v="${esc(x)}"><span>${esc(x)}</span></button>`).join('')}</div>`
              : ty === 'ta'
                ? `<textarea id="f_${k}" rows=2>${esc(v[k])}</textarea>`
                : ty === 'selv'
                  ? `<select id="f_${k}">${o.map(([x, n]) => `<option value="${esc(x)}" ${x === (v[k] || '') ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`
                  : ty === 'sel'
                    ? `<select id="f_${k}">${o.map((x) => `<option ${x === v[k] ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>`
                    : ty === 'dl'
                      ? `<input id="f_${k}" list="dl_${k}" value="${esc(v[k])}"><datalist id="dl_${k}">${o.map((x) => `<option>${esc(x)}`).join('')}</datalist>`
                      : `<input id="f_${k}" type="${ty || 'text'}" value="${esc(v[k])}">`),
      )
      .join('');
  $('#dlg').innerHTML =
    `<h3>${title}</h3>${h}<div class="frow"><button class="p" id="f_ok">Save</button>${dl ? '<button class="g bad" id="f_del">Delete</button>' : ''}<button class="g" onclick="$(\'#dlg\').close()">Cancel</button></div>`;
  $('#f_ok').onclick = () => {
    const r = { ...v };
    Fs.forEach(
      ([k, , ty]) =>
        (r[k] = /^ms/.test(ty)
          ? ((a) => (/^mss/.test(ty) ? a.join(', ') : a))(
              [...$('#f_' + k).querySelectorAll('input[type=checkbox]:checked:not(.oth)')]
                .map((x) => x.value)
                .concat(
                  /x$/.test(ty) && $('#f_' + k + ' .nn').value.trim() ? [$('#f_' + k + ' .nn').value.trim()] : [],
                ),
            )
          : ty === 'pill'
            ? $('#f_' + k).dataset.val
            : $('#f_' + k).value),
    );
    if (cb(r) === false) return;
    $('#dlg').close();
    render();
  };
  if (dl) $('#f_del').onclick = () => ask('Delete this entry?', dl);
  $('#dlg')
    .querySelectorAll('details.dd')
    .forEach((d) => {
      const sm = () => {
        d.querySelector('summary').textContent =
          [...d.querySelectorAll('input[type=checkbox]:checked:not(.oth)')].map((x) => x.value).join(', ') || 'Select…';
      };
      d.addEventListener('change', (e) => {
        if (e.target.classList.contains('oth')) {
          const n = d.querySelector('.ddn');
          n.hidden = !e.target.checked;
          if (e.target.checked) d.querySelector('.nn').focus();
        }
        sm();
      });
      const nn = d.querySelector('.nn');
      if (nn) {
        const add = () => {
          const t = nn.value.trim();
          if (!t) return;
          const ex = [...d.querySelectorAll('input[type=checkbox]:not(.oth)')].find(
            (x) => x.value.toLowerCase() === t.toLowerCase(),
          );
          if (ex) ex.checked = true;
          else {
            const l = document.createElement('label'),
              c = document.createElement('input');
            c.type = 'checkbox';
            c.value = t;
            c.checked = true;
            l.append(c, t);
            d.querySelector('.ddo').before(l);
          }
          nn.value = '';
          sm();
        };
        d.querySelector('.nb').onclick = add;
        nn.onkeydown = (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            add();
          }
        };
      }
    });
  $('#dlg')
    .querySelectorAll('.fpills')
    .forEach((p) => {
      p.addEventListener('click', (e) => {
        const b = e.target.closest('.fpill');
        if (!b) return;
        p.dataset.val = b.dataset.v;
        p.querySelectorAll('.fpill').forEach((x) => x.classList.toggle('on', x === b));
        p.dispatchEvent(new Event('change', { bubbles: true }));
      });
    });
  $('#dlg').showModal();
}
function engForm(sid, eid, defInit) {
  const s = sget(sid),
    e = s.eng.find((x) => x.id === eid) || {
      id: 'e' + Date.now(),
      i: defInit || '',
      k: defInit ? ini(defInit).n : '',
      st: ENG[0],
      nature: '',
      int: '',
      latest: '',
      out: '',
      next: '',
      pic: ppl(s.lia),
      tl: defInit ? ini(defInit).tl || '' : '',
    };
  form(
    eid ? 'Edit initiative engagement' : 'Add initiative engagement',
    [
      ['i', 'Initiative', 'selv', IOPT('Other (not a tracked initiative)')],
      ['k', 'Name, if not a tracked initiative'],
      ['st', 'Discussion status', 'sel', ENG],
      ['nature', 'Nature of proposed engagement', 'ta'],
      ['int', 'What the organisation is interested in', 'ta'],
      ['latest', 'Latest discussion / agreement', 'ta'],
      ['out', 'Outstanding matters', 'ta'],
      ['next', 'Next steps', 'ta'],
      ['pic', 'Assigned PIC(s)', 'ms', NAMES()],
      ['tl', 'Expected timeline'],
    ],
    e,
    (r) => {
      if (!r.i && !r.k.trim()) return say('Choose an initiative or enter a name'), false;
      if (r.i) r.k = ini(r.i).n;
      const z = sget(sid), // re-read: the record may have changed while the form was open
        i = z.eng.findIndex((x) => x.id === r.id);
      i < 0 ? z.eng.push(r) : (z.eng[i] = r);
      save('sponsors', z);
    },
    eid
      ? () => {
          const z = sget(sid);
          z.eng = z.eng.filter((x) => x.id !== eid);
          save('sponsors', z);
        }
      : 0,
  );
}
function logForm(sid, lid) {
  const s = sget(sid),
    e = s.log.find((x) => x.id === lid) || {
      id: 'l' + Date.now(),
      d: TODAY,
      ch: 'Meeting',
      ppl: '',
      sum: '',
      kp: '',
      dec: '',
      com: '',
      oq: '',
      nd: '',
      nr: ppl(s.lia),
      done: false,
    };
  form(
    lid ? 'Edit discussion entry' : 'Log a discussion',
    [
      ['d', 'Date', 'date'],
      ['ch', 'Channel', 'sel', ['Email', 'Meeting', 'Call', 'WhatsApp', 'Other']],
      ['ppl', 'People involved', 'msx', NAMES()],
      ['sum', 'Discussion summary', 'ta'],
      ['kp', 'Key points raised', 'ta'],
      ['dec', 'Decisions made', 'ta'],
      ['com', 'Commitments / agreements', 'ta'],
      ['oq', 'Outstanding questions', 'ta'],
      ['nd', 'Next follow-up date', 'date'],
      ['nr', 'Person(s) responsible for next action', 'ms', NAMES()],
    ],
    e,
    (r) => {
      if (!r.d) return say('Date required'), false;
      const z = sget(sid),
        i = z.log.findIndex((x) => x.id === r.id);
      i < 0 ? z.log.push(r) : (z.log[i] = r);
      save('sponsors', z);
    },
    lid
      ? () => {
          const z = sget(sid);
          z.log = z.log.filter((x) => x.id !== lid);
          save('sponsors', z);
        }
      : 0,
  );
}
function dlvForm(sid, did) {
  const s = sget(sid),
    e = s.dlv.find((x) => x.id === did) || {
      id: 'd' + Date.now(),
      n: '',
      i: '',
      who: ppl(s.lia),
      due: '',
      st: DST[0],
      ev: '',
      notes: '',
    };
  form(
    did ? 'Edit deliverable' : 'Add deliverable',
    [
      [
        'n',
        'Deliverable',
        'dl',
        [
          'Sponsorship agreement and confirmation',
          'Logo and branding materials',
          'Sponsorship payment',
          'Speaker nomination',
          'Panellist confirmation',
          'Event participation',
          'Booth arrangements',
          'Marketing and publicity materials',
          'Social media exposure',
          'Job / internship opportunities',
          'CV collection and talent engagement',
          'Event passes and invitations',
          'Post-event report',
          'Sponsorship acknowledgement and appreciation',
        ],
      ],
      ['i', 'Related initiative', 'selv', IOPT('None')],
      ['who', 'Responsible person(s)', 'ms', NAMES()],
      ['due', 'Deadline', 'date'],
      ['st', 'Status', 'sel', DST],
      ['ev', 'Evidence of agreement (required for Confirmed / In progress / Delivered)'],
      ['notes', 'Notes', 'ta'],
    ],
    e,
    (r) => {
      if (!r.n.trim()) return say('Deliverable required'), false;
      if (['Confirmed', 'In progress', 'Delivered'].includes(r.st) && !r.ev.trim())
        return say('Add evidence of the agreement first.'), false;
      const z = sget(sid),
        i = z.dlv.findIndex((x) => x.id === r.id);
      i < 0 ? z.dlv.push(r) : (z.dlv[i] = r);
      save('sponsors', z);
    },
    did
      ? () => {
          const z = sget(sid);
          z.dlv = z.dlv.filter((x) => x.id !== did);
          save('sponsors', z);
        }
      : 0,
  );
}
function spPage(id) {
  const s = sget(id);
  if (!s) return '<div class="card">Not found. <a class="l" href="#spons">Back</a></div>';
  const lg = (s.log || []).slice().sort((a, b) => b.d.localeCompare(a.d)),
    meet = lg.filter((e) => e.ch === 'Meeting'),
    fu = s.log.filter((e) => e.nd && !e.done).sort((a, b) => a.nd.localeCompare(b.nd)),
    last = lg.filter((e) => e.d <= TODAY)[0],
    o = (a, v) => a.map((x) => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join(''),
    fc = (d) => (d < TODAY ? 'redt' : days(d) <= 7 ? 'soont' : ''),
    kv = (l) =>
      (l = l.filter((x) => x[1])).length
        ? `<dl class="kv">${l.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`
        : '';
  const spAdd = addMenu('Add', [
    ['Log discussion', `logForm('${s.id}')`],
    ['Initiative engagement', `engForm('${s.id}')`],
    ['Deliverable', `dlvForm('${s.id}')`],
  ]);
  const upMeet = meet.filter((e) => e.d >= TODAY),
    prevMeet = meet.filter((e) => e.d < TODAY);
  return `<a class="l back" href="#spons">${I('<path d="M15 18l-6-6 6-6"/>')}Sponsor Tracker</a><div class="sban ${tcls(s.tier)}"><div class="lg">${logo(s)}</div><div style="flex:1"><h2>${esc(s.n)}</h2><span class="tag ${tcls(s.tier)}">${esc(s.tier)}</span> PIC: <b>${esc(s.lia)}</b></div><div class="ban-act">${spAdd}<button class="g" data-ic="edit" aria-label="Edit organisation" title="Edit organisation" onclick="orgForm('${s.id}')">${IC_EDIT_SVG}</button><button class="g bad" data-ic="del" aria-label="Delete organisation" title="Delete organisation" onclick="ask('Delete this organisation record?',()=>{del('sponsors','${s.id}');location.hash='spons'})">${IC_DEL_SVG}</button></div></div>
 ${
   last || fu.length || meet.length
     ? `<div class="sp-strip"><div class="sp-meta"><span><b>Last contact:</b> ${last ? fdate(last.d) + ' (' + esc(last.ch) + ')' : '—'}</span><span><b>Next follow-up:</b> <span class="${fu[0] ? fc(fu[0].nd) : ''}">${fu[0] ? fdate(fu[0].nd) : '—'}</span></span>${upMeet.length ? `<span><b>Upcoming:</b> ${upMeet.map((e) => fdate(e.d)).join(', ')}</span>` : ''}${prevMeet.length ? `<span><b>Past meetings:</b> ${prevMeet.map((e) => fdate(e.d)).join(', ')}</span>` : ''}</div>${fu.length ? `<div class="sp-fu">${fu.map((e) => `<label class="sm fu1" title="${esc(e.com || e.sum)}"><input type="checkbox" onchange="flDone('${s.id}','${e.id}',this.checked)"> <span class="${fc(e.nd)}">${fdate(e.nd)}</span>: ${pjoin(e.nr)}, ${esc(e.com || e.sum)}</label>`).join('')}</div>` : ''}</div>`
     : ''
 }
 <div class="sec"><span>Initiative engagements <span class="sec-n">${s.eng.length}</span></span><span class="row"></span></div>
 <div class="card"><div class="mut sm sp-sub">Listed engagements are potential areas of interest, not confirmed commitments.</div>${
   s.eng.length
     ? `<div class="elist">${s.eng
         .map(
           (e) =>
             `<div class="erow"><div class="erow-m">${e.i ? `<a class="erow-t golnk" href="#init/${e.i}">${esc(elbl(e))}</a>` : `<b class="erow-t">${esc(elbl(e))}</b>`}${kv(
               [
                 ['Timeline', e.tl],
                 ['Nature', e.nature],
                 ['Interested in', e.int],
                 ['Latest', e.latest],
                 ['Outstanding', e.out],
                 ['Next steps', e.next],
                 ['PIC', ppl(e.pic).join(', ')],
               ],
             )}</div><select class="ss est" style="--st:${ECOL[e.st] || 'var(--color-muted)'}" aria-label="Engagement status" onchange="engSt('${s.id}','${e.id}',this.value)">${o(ENG, e.st)}</select><span class="ract"><button class="g" data-ic="edit" aria-label="Edit engagement" title="Edit" onclick="engForm('${s.id}','${e.id}')">${IC_EDIT_SVG}</button><button class="g bad" data-ic="del" aria-label="Delete engagement" title="Delete" onclick="ask('Delete this engagement?',()=>{const z=sget('${s.id}');z.eng=z.eng.filter(x=>x.id!=='${e.id}');save('sponsors',z)})">${IC_DEL_SVG}</button></span></div>`,
         )
         .join('')}</div>`
     : emptyState('No engagements recorded yet', 'Add an initiative engagement to track partnership interest.', {
         compact: true,
         cta: `<button type="button" class="g sm" data-ic="label" onclick="engForm('${s.id}')">+ Add engagement</button>`,
       })
 }</div>
 <div class="sec"><span>Engagement &amp; discussion log <span class="sec-n">${lg.length}</span></span><span class="row">${lg.length ? '' : `<button type="button" class="g sm" data-ic="label" onclick="logForm('${s.id}')">+ Log discussion</button>`}</span></div>
 <div class="card${lg.length ? '' : ' card-em'}">${
   lg.length
     ? `<ol class="tline">${lg
         .map((e) => {
           const [dd, mm, yy] = fdate(e.d).split(' ');
           return `<li class="tl-i"><time class="tl-d" datetime="${esc(e.d)}"><b>${dd}</b>${mm} ${yy}</time><div class="tl-b"><div class="tl-h"><span class="tl-ch">${esc(e.ch)}${e.slot ? ` · ${esc(e.slot)}` : ''}</span>${e.ppl && ppl(e.ppl).length ? `<span class="mut">with ${esc(ppl(e.ppl).join(', '))}</span>` : ''}<span class="ract"><button class="g" data-ic="edit" aria-label="Edit entry" title="Edit" onclick="logForm('${s.id}','${e.id}')">${IC_EDIT_SVG}</button><button class="g bad" data-ic="del" aria-label="Delete entry" title="Delete" onclick="ask('Delete this discussion entry?',()=>{const z=sget('${s.id}');z.log=z.log.filter(x=>x.id!=='${e.id}');save('sponsors',z)})">${IC_DEL_SVG}</button></span></div>${e.sum ? `<p class="tl-s">${esc(e.sum)}</p>` : ''}${kv(
             [
               ['Key points', e.kp],
               ['Decisions', e.dec],
               ['Commitments', e.com],
               ['Open questions', e.oq],
               ['Follow up', e.nd ? fdate(e.nd) + (ppl(e.nr).length ? ' · ' + ppl(e.nr).join(', ') : '') : ''],
             ],
           )}</div></li>`;
         })
         .join('')}</ol>`
     : emptyState('No discussions logged yet', 'Log meetings, calls, or email updates here.', { compact: true })
 }</div>
 <div class="sec"><span>Sponsorship deliverables <span class="sec-n">${s.dlv.length}</span></span><span class="row">${s.dlv.length ? '' : `<button type="button" class="g sm" data-ic="label" onclick="dlvForm('${s.id}')">+ Add deliverable</button>`}</span></div>
 <div class="card${s.dlv.length ? '' : ' card-em'}">${s.dlv.length ? `<div class="wrap tt" data-tk="dlv"><table><tr><th>Deliverable</th><th>Initiative</th><th>Responsible</th><th>Deadline</th><th>Status</th><th></th></tr>${s.dlv.map((d) => `<tr><td><b>${esc(d.n)}</b>${d.notes ? `<div class="mut sm">${esc(d.notes)}</div>` : ''}</td><td>${d.i ? `<a class="l" href="#init/${d.i}">${esc(ini(d.i).n)}</a>` : '—'}</td><td>${towner({ o: ppl(d.who) })}</td><td class="${d.due && d.st !== 'Delivered' ? fc(d.due) : ''}">${fdate(d.due)}${d.due && d.st !== 'Delivered' && d.due < TODAY ? ' <span class="tag bad">Overdue</span>' : ''}</td><td><select class="ss ${dlvCls(d.st)}" aria-label="Deliverable status" onchange="dlvSt('${s.id}','${d.id}',this.value)">${o(DST, d.st)}</select></td><td class="tact"><button type="button" class="g" data-ic="edit" aria-label="Edit deliverable" title="Edit" onclick="dlvForm('${s.id}','${d.id}')">${IC_EDIT_SVG}</button> <button type="button" class="g bad" data-ic="del" aria-label="Delete deliverable" title="Delete" onclick="ask('Delete this deliverable?',()=>{const z=sget('${s.id}');z.dlv=z.dlv.filter(x=>x.id!=='${d.id}');save('sponsors',z)})">${IC_DEL_SVG}</button></td></tr>`).join('')}</table></div>` : '<div class="mut sm">No deliverables recorded.</div>'}</div>
 <div class="sec"><span>Internal notes</span><span class="row"></span></div>
 <div class="card"><textarea rows=4 style="width:100%" aria-label="Internal notes" onchange="setF('${s.id}','notes',this.value)">${esc(s.notes)}</textarea></div>`;
}

/* ---- glossary ---- */
const GG = [
  'Elected-15',
  'UKECareers',
  'UKEChairs',
  'Secretariat and Strategy',
  'Treasury',
  'UKECares',
  'UKECatalyst',
  'UKEConnect',
  'Regional Chairpersons',
  'UKEC Ireland',
];
function gForm(id) {
  const e = S.gloss.find((x) => x.id === id) || {
    id: 'g' + Date.now(),
    k: 'person',
    name: '',
    pref: '',
    uni: '',
    email: '',
    phone: '',
    grp: GG[1],
  };
  form(
    id ? 'Edit team member' : 'Add team member',
    [
      ['name', 'Full name'],
      ['pref', 'Preferred name'],
      ['uni', 'University'],
      ['email', 'Email'],
      ['phone', 'Contact number (with +; for 2 numbers put the second on a new line)', 'ta'],
      ['grp', 'Group', 'sel', GG],
    ],
    e,
    (r) => {
      if (!r.name.trim()) return say('Name required'), false;
      r.name = r.name.trim();
      save('gloss', r);
    },
    id ? () => del('gloss', id) : 0,
  );
}
function gDel(id) {
  ask('Delete this glossary entry?', () => del('gloss', id));
}

function viewLink(tid, lid) {
  const t = tid ? S.tasks.find((x) => x.id === tid) : null,
    l = t ? (t.links || []).find((x) => x.id === lid) : (S.links || []).find((x) => x.id === lid);
  if (!l) return;
  const d = $('#dlg'),
    q = l.qc,
    row = kvRow;
  d.innerHTML = `<h3>${esc(lkName(l))}</h3>${row('Link', `<a class="l" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.url)}</a>`)}${t ? row('Action item', `<a class="l" href="#" id="vl_t">${esc(t.n)}</a>`) : ''}${t ? row('Initiative', t.i ? ichip(t.i) : '') : ''}${t ? row('Owner(s)', own(t)) : ''}${q && (q.on || q.st === 'Pass') ? row('QC status', `<span class="ss ${qcCls(q.st)}">${esc(q.st)}</span>`) + row('Reviewer note', esc(q.note || '').replace(/\n/g, '<br>')) + row('Last change', (q.by ? esc(q.by) + ' · ' : '') + (q.at ? fdate(q.at) : '')) : ''}<div class="frow"><button class="p" id="vl_e">Edit</button><button class="g" id="vl_x">Close</button></div>`;
  $('#vl_x').onclick = () => d.close();
  $('#vl_e').onclick = () => (t ? edit(t.id) : rlForm(l.id));
  const vt = $('#vl_t');
  if (vt)
    vt.onclick = (e) => {
      e.preventDefault();
      viewItem(t.id);
    };
  d.showModal();
}
const PINI =
  '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4h6l-1 6 3 3v2H7v-2l3-3z"/><path d="M12 15v5"/></svg>';
function lkPin(tid, lid) {
  const t = tid ? S.tasks.find((x) => x.id === tid) : null;
  if (t) {
    const l = (t.links || []).find((x) => x.id === lid);
    if (!l) return;
    l.pin = !l.pin;
    t.upd = TODAY;
    save('tasks', t);
    logIt(`${l.pin ? 'pinned' : 'unpinned'} link “${lkName(l)}” on “${t.n}”`, t.id);
  } else {
    const l = (S.links || []).find((x) => x.id === lid);
    if (!l) return;
    const o = { ...l, pin: !l.pin };
    save('links', o);
    logIt(`${o.pin ? 'pinned' : 'unpinned'} link “${lkName(o)}” in Resources`);
  }
  render();
}
function linksSec() {
  const L = [];
  (S.tasks || []).forEach((t) =>
    (t.links || []).forEach((l) => {
      if (l && l.url) L.push({ t, l });
    }),
  );
  (S.links || []).forEach((l) => {
    if (l && l.url) L.push({ t: null, l });
  });
  L.sort((a, b) => (b.l.pin ? 1 : 0) - (a.l.pin ? 1 : 0));
  const rows = L.map(
    ({ t, l }) =>
      `<tr class="click${l.pin ? ' pinned' : ''}" onclick="viewLink('${t ? t.id : ''}','${l.id}')" data-q="${esc([lkName(l), l.url, t ? t.n : '', t ? (t.o || []).join(' ') : ''].join(' ').toLowerCase())}"><td><a class="l" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()"><b>${esc(lkName(l))}</b></a></td><td class="tact"><button type="button" class="pinb${l.pin ? ' on' : ''}" data-ic="pin" aria-pressed="${l.pin ? 'true' : 'false'}" aria-label="${l.pin ? 'Unpin link' : 'Pin link'}" title="${l.pin ? 'Unpin link' : 'Pin link'}" onclick="event.stopPropagation();lkPin('${t ? t.id : ''}','${l.id}')">${PINI}</button> ${t ? `<button class="g" data-ic="edit" aria-label="Edit" title="Edit" onclick="event.stopPropagation();edit('${t.id}')">${IC_EDIT_SVG}</button>` : `<button class="g" data-ic="edit" aria-label="Edit" title="Edit" onclick="event.stopPropagation();rlForm('${l.id}')">${IC_EDIT_SVG}</button>`} ${t ? `<button class="g bad" data-ic="del" aria-label="Delete" title="Delete" onclick="event.stopPropagation();rlDelT('${t.id}','${l.id}')">${IC_DEL_SVG}</button>` : `<button class="g bad" data-ic="del" aria-label="Delete" title="Delete" onclick="event.stopPropagation();rlDel('${l.id}')">${IC_DEL_SVG}</button>`}</td></tr>`,
  ).join('');
  return `<div class="sec"><span>Links <span class="sec-n">${L.length}</span></span><span class="row"><button class="p" onclick="rlForm('')">+ Add link</button></span></div>${
    L.length
      ? `<div class="card np">${L.length >= 8 ? '<div class="tfb"><input type="search" class="tq" placeholder="Search links…" aria-label="Search links"><span class="mut sm tcnt"></span></div>' : ''}<div class="wrap tt" data-tk="links"><table>${rows}<tr class="tnone tmiss" hidden><td colspan=2 class="mut">No links match your search.</td></tr></table></div></div>`
      : '<div class="card em-state"><div class="em-t">No shared links yet</div><div class="mut sm">Links attached to action items or saved here appear automatically.</div></div>'
  }
 `;
}
function rlForm(id) {
  const e = (S.links || []).find((x) => x.id === id),
    l = e
      ? { ...e, qc: e.qc ? { ...e.qc } : undefined }
      : { id: 'rl' + Date.now() + Math.random().toString(36).slice(2, 5), label: '', url: '' },
    q = l.qc || {},
    d = $('#dlg');
  d.innerHTML = `<h3>${e ? 'Edit' : 'Add'} link</h3><label for="rl_l">Link label</label><input id="rl_l" value="${esc(l.label)}"><label for="rl_u">Link address</label><input id="rl_u" placeholder="https://…" value="${esc(l.url)}"><div class="lkq" style="margin-top:var(--space-md)"><label class="qcb"><input type="checkbox" id="rl_qc" ${q.on ? 'checked' : ''}> QC</label><span id="rl_qx" ${q.on || q.st === 'Pass' ? '' : 'hidden'}><select class="ss ${qcCls(q.st || QCS[0])}" id="rl_qs" aria-label="QC status">${QCS.map((x) => `<option ${x === (q.st || QCS[0]) ? 'selected' : ''}>${x}</option>`).join('')}</select> <input class="qcn" id="rl_qn" placeholder="Reviewer note – what needs updating?" value="${esc(q.note || '')}"></span></div><div class="frow"><button class="p" id="rl_ok">Save</button><button class="g" id="rl_no">Cancel</button></div>`;
  const qc = $('#rl_qc'),
    qx = $('#rl_qx'),
    qs = $('#rl_qs');
  qc.onchange = () => {
    qx.hidden = !qc.checked;
    if (qc.checked && qs.value === 'Pass') qs.value = QCS[0];
  };
  $('#rl_no').onclick = () => d.close();
  $('#rl_ok').onclick = () => {
    const u = lkUrl($('#rl_u').value);
    if (!u) return say('Enter a valid link (http/https)');
    const o = { id: l.id, label: $('#rl_l').value.trim(), url: u };
    if (l.pin) o.pin = true;
    if (qc.checked || (qs.value === 'Pass' && q.st === 'Pass')) {
      const st = qc.checked ? qs.value : 'Pass';
      o.qc = {
        ...q,
        st,
        on: st !== 'Pass',
        note: $('#rl_qn').value.trim(),
        by: q.st !== st || !q.by ? ME || 'Someone' : q.by,
        at: q.st !== st || !q.at ? TODAY : q.at,
      };
    } else if (q.st === 'Pass' && !qc.checked) {
      o.qc = { ...q, on: false };
    }
    save('links', o);
    logIt(`${e ? 'updated' : 'added'} link “${lkName(o)}” in Resources`);
    d.close();
    render();
  };
  d.showModal();
  $('#rl_l').focus();
}
function rlDelT(tid, lid) {
  const t = S.tasks.find((x) => x.id === tid);
  if (t)
    ask('Delete this link?', () => {
      t.links = (t.links || []).filter((x) => x.id !== lid);
      t.upd = TODAY;
      save('tasks', t);
      logIt(`removed a link from “${t.n}”`, t.id);
    });
}
function rlDel(id) {
  const l = (S.links || []).find((x) => x.id === id);
  if (l) ask('Delete this link?', () => del('links', id));
}
function glossPage() {
  _glossGroups.clear();
  const pp = [],
    byGrp = new Map();
  for (let k = 0; k < S.gloss.length; k++) {
    const x = S.gloss[k];
    if (x.k !== 'person') continue;
    pp.push(x);
    const add = (g) => {
      if (!g) return;
      let a = byGrp.get(g);
      if (!a) byGrp.set(g, (a = []));
      if (!a.includes(x)) a.push(x);
    };
    add(x.grp);
    if (x.also) x.also.forEach(add);
  }
  const gs = [...GG, ...[...byGrp.keys()].filter((g) => !GG.includes(g))].filter((g) => byGrp.has(g));
  gs.forEach((g) => _glossGroups.set(g, byGrp.get(g)));
  const grp = (g) => {
    const l = byGrp.get(g);
    return `<details class="gsec" data-g="${esc(g)}"${g === 'UKECareers' ? ' open' : ''}><summary class="sec">${esc(g)} <span class="gsec-n">${l.length}</span></summary><div class="gsec-b"></div></details>`;
  };
  return `<div class="hd"><h2>Resources</h2></div>
 ${linksSec()}
 <div class="sec"><span>Team Directory <span class="sec-n">${pp.length}</span></span><span class="row"><button class="p" onclick="gForm('','person')">+ Add team member</button></span></div><div class="card np"><div class="tfb gtb"><input type="search" class="tq" placeholder="Search team directory…" aria-label="Search team directory"><select class="tf" aria-label="Filter by role"><option value="">All roles</option>${gs.map((g) => `<option value="${esc(g)}">${esc(g)}</option>`).join('')}</select><span class="mut sm tcnt"></span></div><div class="glist">${gs.map(grp).join('')}<div class="empty gmiss" hidden>No team members match your filters.</div></div></div>`;
}
/* ---- central calendar (events, social media, meetings, tasks, team availability) ---- */
const CAL_DEF = { ev: true, soc: true, mtg: true, task: true, avail: true };
let CAL_L = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem('ukec_cal_layers') || 'null');
    return saved && typeof saved === 'object' ? { ...CAL_DEF, ...saved } : { ...CAL_DEF };
  } catch (e) {
    return { ...CAL_DEF };
  }
})();
const saveCalLayers = () => {
  try {
    localStorage.setItem('ukec_cal_layers', JSON.stringify(CAL_L));
  } catch (e) {}
};
let AV = { y: +TODAY.slice(0, 4), m: +TODAY.slice(5, 7) - 1, who: '', sel: TODAY, view: 'month' };
const AT = ['Exam', 'Travel', 'Internship', 'Others'],
  AL = ['Unavailable', 'Limited', 'Available'],
  SLOT_ORD = Object.fromEntries((typeof EV_SLOTS !== 'undefined' ? EV_SLOTS : []).map((s, i) => [s, i]));
const covers = (e, d) => e.start <= d && d <= (e.end || e.start),
  iso = (y, m, d) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
function delAv(id) {
  ask('Delete this availability entry?', () => del('avail', id));
}
function calToggle(k) {
  CAL_L[k] = !CAL_L[k];
  saveCalLayers();
  render();
}
function calToday() {
  AV.y = +TODAY.slice(0, 4);
  AV.m = +TODAY.slice(5, 7) - 1;
  AV.sel = TODAY;
  render();
}
function calShift(dir) {
  if (AV.view === 'week') {
    const base = new Date((AV.sel || TODAY) + 'T00:00:00Z');
    base.setUTCDate(base.getUTCDate() + dir * 7);
    AV.sel = base.toISOString().slice(0, 10);
    AV.y = base.getUTCFullYear();
    AV.m = base.getUTCMonth();
  } else {
    AV.m += dir;
    if (AV.m < 0) {
      AV.m = 11;
      AV.y--;
    } else if (AV.m > 11) {
      AV.m = 0;
      AV.y++;
    }
  }
  render();
}
function availForm(id, defDate, defEnd) {
  if (!id && !ME) say('Tip: choose your name under “Signed in as” in the sidebar so new entries default to you.');
  const e = S.avail.find((x) => x.id === id) || {
    id: 'a' + Date.now(),
    who: AV.who || ME || PPL[0][0],
    type: AT[0],
    oth: '',
    uni: '',
    start: defDate || AV.sel || TODAY,
    end: defEnd && defEnd !== (defDate || AV.sel) ? defEnd : '',
    det: '',
    av: AL[0],
    rem: '',
  };
  form(
    id ? 'Edit availability' : 'Add availability',
    [
      ['who', 'Name', 'sel', PPL.map((p) => p[0])],
      ['av', 'Availability during this period', 'pill', AL],
      ['type', 'Reason / Type', 'pill', AT],
      ['oth', 'Please specify what “Others” is'],
      ['start', 'Start date', 'date'],
      ['end', 'End date (blank = single day)', 'date'],
      ['det', 'Details (optional – only visible to you)'],
      ['rem', 'Remarks', 'ta'],
    ],
    e,
    (r) => {
      if (r.type === 'Others' && !(r.oth || '').trim()) return say('Please specify what “Others” is'), false;
      if (r.type !== 'Others') r.oth = '';
      if (!r.who || !r.start) return say('Name and start date are required'), false;
      if (r.end && r.end < r.start) return say('End date is before start date'), false;
      save('avail', r);
    },
    id ? () => del('avail', id) : 0,
  );
  {
    const t = $('#f_type'),
      o = $('#f_oth'),
      L = o.previousElementSibling,
      sh = () => {
        const v = t.dataset.val === 'Others';
        o.style.display = L.style.display = v ? '' : 'none';
      };
    t.addEventListener('change', sh);
    sh();
  }
}
let _calPointerUp = null;
window.addEventListener('pointerup', () => {
  if (_calPointerUp) _calPointerUp();
});
function calDragInit() {
  const cal = $('main .cal'),
    wk = $('main .wk'),
    root = cal || wk;
  if (!root) {
    _calPointerUp = null;
    return;
  }
  if (root.dataset.drag) return;
  root.dataset.drag = '1';
  // Drag-to-reschedule calendar pills (tasks, events, social posts, meetings) onto any date cell.
  let dragPayload = null;
  root.addEventListener('dragstart', (e) => {
    const pill = e.target.closest('.cp[draggable="true"]');
    if (!pill) return;
    dragPayload = { k: pill.dataset.calK, id: pill.dataset.calId, spId: pill.dataset.calSp || '' };
    pill.classList.add('dragging');
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', JSON.stringify(dragPayload));
    }
  });
  root.addEventListener('dragend', () => {
    dragPayload = null;
    root.querySelectorAll('.dragging,.drop-over').forEach((el) => el.classList.remove('dragging', 'drop-over'));
  });
  root.addEventListener('dragover', (e) => {
    const cell = e.target.closest('[data-d]');
    if (!cell || !dragPayload) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    root.querySelectorAll('.drop-over').forEach((el) => {
      if (el !== cell) el.classList.remove('drop-over');
    });
    cell.classList.add('drop-over');
  });
  root.addEventListener('dragleave', (e) => {
    const cell = e.target.closest('[data-d]');
    if (cell && !cell.contains(e.relatedTarget)) cell.classList.remove('drop-over');
  });
  root.addEventListener('drop', (e) => {
    const cell = e.target.closest('[data-d]');
    if (!cell) return;
    e.preventDefault();
    cell.classList.remove('drop-over');
    let p = dragPayload;
    if (!p && e.dataTransfer) {
      try {
        p = JSON.parse(e.dataTransfer.getData('text/plain'));
      } catch (err) {}
    }
    dragPayload = null;
    if (p && p.id && cell.dataset.d) calReschedule(p.k, p.id, p.spId, cell.dataset.d);
  });
  if (!cal) return;
  let startD = '',
    curD = '',
    dragging = false;
  const paint = (a, b) => {
    const [lo, hi] = a <= b ? [a, b] : [b, a];
    cal.querySelectorAll('.dc[data-d]').forEach((c) => {
      const d = c.dataset.d;
      c.classList.toggle('rng', !!(a && b && d >= lo && d <= hi));
    });
  };
  cal.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('.cp[draggable="true"]')) return;
    const cell = e.target.closest('.dc[data-d]');
    if (!cell) return;
    if (e.shiftKey && AV.sel && cell.dataset.d !== AV.sel) {
      e.preventDefault();
      const [lo, hi] = AV.sel <= cell.dataset.d ? [AV.sel, cell.dataset.d] : [cell.dataset.d, AV.sel];
      availForm('', lo, hi);
      return;
    }
    startD = curD = cell.dataset.d;
    dragging = false;
  });
  cal.addEventListener('pointermove', (e) => {
    if (!startD) return;
    const el = document.elementFromPoint(e.clientX, e.clientY),
      cell = el && el.closest && el.closest('.dc[data-d]');
    if (!cell || cell.dataset.d === curD) return;
    curD = cell.dataset.d;
    dragging = curD !== startD;
    if (dragging) paint(startD, curD);
  });
  const finish = () => {
    if (!startD) return;
    const a = startD,
      b = curD,
      wasDrag = dragging;
    startD = curD = '';
    dragging = false;
    paint('', '');
    if (wasDrag && a !== b) {
      const [lo, hi] = a <= b ? [a, b] : [b, a];
      AV.sel = lo;
      availForm('', lo, hi);
    }
  };
  _calPointerUp = finish;
}
function calReschedule(k, id, spId, targetD) {
  if (k === 'task') {
    const t = S.tasks.find((x) => x.id === id);
    if (!t || dueOf(t) === targetD) return;
    t.due = targetD;
    t.when = '';
    t.upd = TODAY;
    save('tasks', t);
    logIt('rescheduled “' + t.n + '” to ' + fdate(targetD), t.id);
    AV.sel = targetD;
    say('Rescheduled to ' + fdate(targetD));
    render();
    return;
  }
  if (spId) {
    const sp = sget(spId),
      l = sp && (sp.log || []).find((x) => x.id === id);
    if (!l || l.d === targetD) return;
    l.d = targetD;
    save('sponsors', sp);
    logIt('moved ' + sp.n + ' meeting to ' + fdate(targetD));
    AV.sel = targetD;
    say('Moved meeting to ' + fdate(targetD));
    render();
    return;
  }
  const ev = (S.events || []).find((x) => x.id === id);
  if (!ev || ev.start === targetD) return;
  if (ev.end && ev.end >= ev.start) {
    const span = Math.round((Date.parse(ev.end) - Date.parse(ev.start)) / 864e5);
    const nd = new Date(Date.parse(targetD) + span * 864e5);
    ev.end = nd.toISOString().slice(0, 10);
  }
  ev.start = targetD;
  save('events', ev);
  logIt('moved “' + ev.title + '” to ' + fdate(targetD));
  AV.sel = targetD;
  say('Moved to ' + fdate(targetD));
  render();
}
function evForm(id, defDate, defType) {
  const existing = (S.events || []).find((x) => x.id === id),
    e = existing || {
      id: 'ev' + Date.now(),
      title: '',
      type: defType || EV_TYPES[0],
      start: defDate || AV.sel || TODAY,
      end: '',
      slot: EV_SLOTS[0],
      ch: EV_CHANNELS[0],
      i: '',
      who: ME ? [ME] : [],
      spId: '',
      note: '',
    };
  const spOpts = [['', 'Standalone (not linked to a sponsor)'], ...S.sponsors.map((s) => [s.id, s.n])];
  form(
    existing ? 'Edit calendar item' : 'Add calendar item',
    [
      ['title', 'Title'],
      ['type', 'Category', 'sel', EV_TYPES],
      ['start', 'Date', 'date'],
      ['end', 'End date (optional, for multi-day events)', 'date'],
      ['slot', 'Time slot', 'sel', EV_SLOTS],
      ['ch', 'Social media channel', 'sel', EV_CHANNELS],
      ['spId', 'Link to Sponsor (External Meeting → syncs to Sponsor Log)', 'selv', spOpts],
      ['i', 'Related initiative (optional)', 'selv', IOPT('None')],
      ['who', 'PIC / People involved', 'ms', NAMES()],
      ['note', 'Notes', 'ta'],
    ],
    e,
    (r) => {
      if (!r.title.trim() || !r.start) return say('Title and date are required'), false;
      if (r.end && r.end < r.start) return say('End date is before start date'), false;
      if (r.type === 'External Meeting' && r.spId && !existing) {
        const sp = sget(r.spId);
        if (sp) {
          sp.log = sp.log || [];
          sp.log.push({
            id: 'l' + Date.now(),
            d: r.start,
            ch: 'Meeting',
            slot: r.slot === 'All day' ? '' : r.slot,
            ppl: r.who || [],
            sum: r.title.trim(),
            kp: r.note || '',
            dec: '',
            com: '',
            oq: '',
            nd: '',
            nr: r.who && r.who.length ? r.who : ppl(sp.lia),
            done: false,
          });
          save('sponsors', sp);
          say('Meeting added to Calendar & ' + sp.n + ' log');
          return;
        }
      }
      const clean = {
        id: r.id,
        title: r.title.trim(),
        type: r.type,
        start: r.start,
        end: r.end || '',
        slot: r.slot || '',
        ch: r.type === 'Social Media' ? r.ch : '',
        i: r.i || '',
        who: r.who || [],
        note: r.note || '',
      };
      save('events', clean);
    },
    existing ? () => del('events', existing.id) : 0,
  );
  {
    const ty = $('#f_type'),
      ch = $('#f_ch'),
      chL = ch.previousElementSibling,
      sp = $('#f_spId'),
      spL = sp.previousElementSibling,
      end = $('#f_end'),
      endL = end.previousElementSibling,
      syncVis = () => {
        const v = ty.value;
        ch.style.display = chL.style.display = v === 'Social Media' ? '' : 'none';
        sp.style.display = spL.style.display = v === 'External Meeting' && !existing ? '' : 'none';
        end.style.display = endL.style.display = v === 'Event' ? '' : 'none';
      };
    ty.onchange = syncVis;
    syncVis();
  }
}
const CAL_KORD = { ev: 0, mtg: 1, soc: 2, task: 3 };
const calSortItems = (arr) =>
  arr.sort(
    (a, b) =>
      CAL_KORD[a.k] - CAL_KORD[b.k] ||
      (SLOT_ORD[a.slot] ?? 9) - (SLOT_ORD[b.slot] ?? 9) ||
      a.title.localeCompare(b.title),
  );
// Pre-bucket all visible calendar items and availability counts in O(N) instead of scanning per day.
function calBuildRange(fromD, toD, es) {
  const itemsByDay = new Map(),
    uByDay = new Map(),
    lByDay = new Map(),
    w = AV.who,
    addItem = (D, it) => {
      if (D < fromD || D > toD) return;
      let a = itemsByDay.get(D);
      if (!a) itemsByDay.set(D, (a = []));
      a.push(it);
    },
    eachDay = (start, end, fn) => {
      const s = start < fromD ? fromD : start,
        e = (end || start) > toD ? toD : end || start;
      if (s > e) return;
      const cur = new Date(s + 'T00:00:00Z'),
        endMs = Date.parse(e + 'T00:00:00Z');
      while (cur.getTime() <= endMs) {
        fn(cur.toISOString().slice(0, 10));
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
    };
  if (CAL_L.ev || CAL_L.soc || CAL_L.mtg) {
    (S.events || []).forEach((e) => {
      if (!e.start || (e.end || e.start) < fromD || e.start > toD) return;
      const k = e.type === 'Event' ? 'ev' : e.type === 'Social Media' ? 'soc' : 'mtg';
      if (!CAL_L[k]) return;
      if (w && e.who && e.who.length && !e.who.includes(w)) return;
      const it = {
        k,
        id: e.id,
        title: e.title,
        slot: e.slot || '',
        ch: e.ch || '',
        i: e.i || '',
        who: e.who || [],
        note: e.note || '',
        raw: e,
      };
      eachDay(e.start, e.end || e.start, (D) => addItem(D, it));
    });
  }
  if (CAL_L.mtg) {
    (S.sponsors || []).forEach((s) => {
      (s.log || []).forEach((l) => {
        if (l.ch !== 'Meeting' || !l.d || l.d < fromD || l.d > toD) return;
        const people = ppl(l.ppl).length ? ppl(l.ppl) : ppl(s.lia);
        if (w && !people.includes(w)) return;
        addItem(l.d, {
          k: 'mtg',
          id: l.id,
          spId: s.id,
          title: s.sh || s.n,
          sub: l.sum || 'Sponsor meeting',
          slot: l.slot || '',
          who: people,
          raw: l,
        });
      });
    });
  }
  if (CAL_L.task) {
    (S.tasks || []).forEach((t) => {
      if (done(t)) return;
      const dd = dueOf(t);
      if (!dd || dd < fromD || dd > toD) return;
      if (w && !t.o.includes(w) && !t.s.includes(w)) return;
      addItem(dd, { k: 'task', id: t.id, title: t.n, slot: 'Due', i: t.i, who: t.o, st: t.st, ov: over(t), raw: t });
    });
  }
  itemsByDay.forEach(calSortItems);
  if (CAL_L.avail && es) {
    es.forEach((e) => {
      if (!e.start || (e.end || e.start) < fromD || e.start > toD) return;
      const target = e.av === 'Unavailable' ? uByDay : e.av === 'Limited' ? lByDay : null;
      if (!target) return;
      eachDay(e.start, e.end || e.start, (D) => {
        let s = target.get(D);
        if (!s) target.set(D, (s = new Set()));
        s.add(e.who);
      });
    });
  }
  return { itemsByDay, uByDay, lByDay };
}
function calItemsOn(D) {
  return calBuildRange(D, D, null).itemsByDay.get(D) || [];
}
function calSelectDay(D) {
  AV.sel = D;
  const cal = $('main .cal');
  if (!cal) return render();
  const prev = cal.querySelector('.dc.sel');
  if (prev) prev.classList.remove('sel');
  const next = cal.querySelector(`.dc[data-d="${D}"]`);
  if (next) next.classList.add('sel');
  const oldPanel = $('main .cal-day'),
    es = S.avail.filter((e) => !AV.who || e.who === AV.who),
    html = calDayPanel(D, es);
  if (oldPanel) oldPanel.outerHTML = html;
  else cal.parentElement.insertAdjacentHTML('beforeend', html);
  if (window.UKECSync && window.matchMedia('(max-width: 820px)').matches) UKECSync.enhance();
}
function calDayPanel(D, es) {
  const items = calItemsOn(D),
    dayAv = CAL_L.avail ? es.filter((e) => covers(e, D)) : [];
  const rowHtml = (x) => {
    if (x.k === 'task') {
      const t = x.raw;
      return `<div class="cal-it cal-k-task" onclick="viewItem('${t.id}')"><span class="cal-dot"></span><div class="cal-itm"><b>${esc(t.n)}</b><div class="mut sm">${t.i ? esc(ini(t.i).n) + ' · ' : ''}${esc(t.o.join(', ') || 'Unassigned')}</div></div><select class="ss ${sc(t.st)}" data-st="${t.id}" onclick="event.stopPropagation()">${ST.map((s) => `<option ${s === t.st ? 'selected' : ''}>${s}</option>`).join('')}</select></div>`;
    }
    if (x.spId) {
      return `<div class="cal-it cal-k-mtg" onclick="location.hash='sp/${x.spId}'"><span class="cal-dot"></span><div class="cal-itm"><b>${esc(x.title)}</b>${x.slot ? ` <span class="tag">${esc(x.slot)}</span>` : ''}<div class="mut sm">${esc(x.sub)}${x.who.length ? ' · ' + esc(x.who.join(', ')) : ''}</div></div><button type="button" class="g" data-ic="edit" aria-label="Edit meeting" title="Edit meeting" onclick="event.stopPropagation();logForm('${x.spId}','${x.id}')">${IC_EDIT_SVG}</button></div>`;
    }
    return `<div class="cal-it cal-k-${x.k}" onclick="evForm('${x.id}')"><span class="cal-dot"></span><div class="cal-itm"><b>${esc(x.title)}</b>${x.slot ? ` <span class="tag">${esc(x.slot)}</span>` : ''}${x.ch ? ` <span class="tag">${esc(x.ch)}</span>` : ''}${x.i ? ` <a class="tag" href="#init/${x.i}" onclick="event.stopPropagation()">${esc(ini(x.i).n)}</a>` : ''}${x.note ? `<div class="mut sm">${esc(x.note)}</div>` : ''}</div><button type="button" class="g" data-ic="edit" aria-label="Edit item" title="Edit" onclick="event.stopPropagation();evForm('${x.id}')">${IC_EDIT_SVG}</button></div>`;
  };
  const avTable = dayAv.length
    ? `<div class="lab">Team availability</div><div class="wrap"><table><tr><th>Name</th><th>Type</th><th>Dates</th><th>Status</th><th>Details</th><th></th></tr>${dayAv
        .map(
          (e) =>
            `<tr><td><b>${esc(e.who)}</b></td><td>${e.type === 'Others' && e.oth ? 'Others: ' + esc(e.oth) : e.type}</td><td>${fdate(e.start)}${e.end ? ' – ' + fdate(e.end) : ''}</td><td><span class="tag ${e.av === 'Unavailable' ? 'bad' : e.av === 'Limited' ? 'warn' : 'ok'}">${e.av}</span></td><td class="sm">${ME === e.who ? esc(e.det) : ''} ${esc(e.rem)}</td><td class="tact"><button class="g" data-ic="edit" aria-label="Edit" title="Edit" onclick="availForm('${e.id}')">${IC_EDIT_SVG}</button> <button class="g bad" data-ic="del" aria-label="Delete" title="Delete" onclick="delAv('${e.id}')">${IC_DEL_SVG}</button></td></tr>`,
        )
        .join('')}</table></div>`
    : '';
  const dayAdd = addMenu(
    'Add',
    [
      ['Event / social post', `evForm('','${D}')`],
      ['Team availability', `availForm('','${D}')`],
    ],
    'g',
  );
  return `<div class="cal-day"><div class="row" style="justify-content:space-between;flex-wrap:wrap"><h3 style="margin:0">${fdate(D)}</h3>${dayAdd}</div>${
    items.length ? `<div class="cal-list">${items.map(rowHtml).join('')}</div>` : ''
  }${avTable}${!items.length && !dayAv.length ? '<div class="mut sm" style="margin-top:var(--space-xs)">Nothing scheduled for the selected layers on this day.</div>' : ''}</div>`;
}
function availPage() {
  const { y, m } = AV,
    es = S.avail.filter((e) => !AV.who || e.who === AV.who),
    MN = new Date(Date.UTC(y, m, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const layers = [
    ['ev', 'Events'],
    ['soc', 'Social Media'],
    ['mtg', 'Meetings'],
    ['task', 'Tasks'],
    ['avail', 'Availability'],
  ];
  let body = '';
  if (AV.view === 'month') {
    const off = (new Date(Date.UTC(y, m, 1)).getUTCDay() + 6) % 7,
      dim = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(),
      { itemsByDay, uByDay, lByDay } = calBuildRange(iso(y, m, 1), iso(y, m, dim), es);
    let cells = '';
    for (let k = 0; k < off; k++) cells += '<div class="dc em"></div>';
    for (let d = 1; d <= dim; d++) {
      const D = iso(y, m, d),
        u = CAL_L.avail ? (uByDay.get(D) ? uByDay.get(D).size : 0) : 0,
        li = CAL_L.avail ? (lByDay.get(D) ? lByDay.get(D).size : 0) : 0,
        items = itemsByDay.get(D) || [],
        avCls = CAL_L.avail ? (u >= 3 ? 'r' : u ? 'a' : li ? 'y' : 'g') : 'n';
      const pills = items
        .slice(0, 3)
        .map(
          (x) =>
            `<div class="cp cp-${x.k}" draggable="true" data-cal-k="${x.k}" data-cal-id="${esc(x.id)}"${x.spId ? ` data-cal-sp="${esc(x.spId)}"` : ''} title="${esc(x.title + (x.slot ? ' · ' + x.slot : '') + ' (drag to reschedule)')}">${esc(x.title)}</div>`,
        )
        .join('');
      const more = items.length > 3 ? `<div class="cp-more">+${items.length - 3} more</div>` : '';
      cells += `<button type="button" class="dc ${avCls} ${D === TODAY ? 'td' : ''} ${AV.sel === D ? 'sel' : ''}" data-d="${D}" onclick="calSelectDay('${D}')"><div class="dc-h"><b>${d}</b>${u ? `<span class="dc-av">${u} off</span>` : li ? `<span class="dc-av">${li} ltd</span>` : ''}</div><div class="dc-p">${pills}${more}</div></button>`;
    }
    body = `<div class="cal">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((x) => `<div class="h">${x}</div>`).join('')}${cells}</div><div class="cal-ft">${
      CAL_L.avail
        ? '<ul class="legend sm mut"><li><i class="dc g"></i>Everyone free</li><li><i class="dc y"></i>Limited</li><li><i class="dc a"></i>1–2 unavailable</li><li><i class="dc r"></i>3+ unavailable</li></ul>'
        : '<span></span>'
    }<span class="mut sm cal-hint">Drag pills to reschedule · drag dates (or Shift+click) for availability</span></div>${AV.sel ? calDayPanel(AV.sel, es) : ''}`;
  } else if (AV.view === 'week') {
    const base = new Date((AV.sel || TODAY) + 'T00:00:00Z'),
      dow = (base.getUTCDay() + 6) % 7;
    base.setUTCDate(base.getUTCDate() - dow);
    const wkEnd = new Date(base);
    wkEnd.setUTCDate(base.getUTCDate() + 6);
    const { itemsByDay } = calBuildRange(base.toISOString().slice(0, 10), wkEnd.toISOString().slice(0, 10), es);
    const daysHtml = [];
    for (let k = 0; k < 7; k++) {
      const d = new Date(base);
      d.setUTCDate(base.getUTCDate() + k);
      const D = d.toISOString().slice(0, 10),
        items = itemsByDay.get(D) || [],
        dayAv = CAL_L.avail ? es.filter((e) => covers(e, D)) : [],
        lblD = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
      daysHtml.push(
        `<div class="wk-d${D === TODAY ? ' td' : ''}" data-d="${D}"><div class="wk-h"><b>${lblD}</b><button type="button" class="g" data-ic="add" aria-label="Add on ${lblD}" title="Add item on ${lblD}" onclick="evForm('','${D}')">${IC_ADD_SVG}</button></div>${
          items
            .map(
              (x) =>
                `<div class="cp cp-${x.k} wk-p" draggable="true" data-cal-k="${x.k}" data-cal-id="${esc(x.id)}"${x.spId ? ` data-cal-sp="${esc(x.spId)}"` : ''} onclick="${x.k === 'task' ? `viewItem('${x.id}')` : x.spId ? `location.hash='sp/${x.spId}'` : `evForm('${x.id}')`}">${x.slot ? `<span class="wk-sl">${esc(x.slot)}</span> ` : ''}<b>${esc(x.title)}</b>${x.ch ? `<div class="wk-ch">${esc(x.ch)}</div>` : ''}</div>`,
            )
            .join('') || ''
        }${dayAv.map((a) => `<div class="cp cp-avail wk-p" onclick="availForm('${a.id}')">${esc(a.who)} · ${esc(a.av)}</div>`).join('')}${!items.length && !dayAv.length ? '<div class="mut sm">—</div>' : ''}</div>`,
      );
    }
    body = `<div class="wk">${daysHtml.join('')}</div>`;
  } else {
    const dim = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(),
      { itemsByDay } = calBuildRange(iso(y, m, 1), iso(y, m, dim), es),
      rows = [];
    for (let d = 1; d <= dim; d++) {
      const D = iso(y, m, d),
        items = itemsByDay.get(D) || [],
        dayAv = CAL_L.avail ? es.filter((e) => covers(e, D) && e.av !== 'Available') : [];
      if (!items.length && !dayAv.length) continue;
      const nU = dayAv.filter((a) => a.av === 'Unavailable').length,
        nL = dayAv.filter((a) => a.av === 'Limited').length,
        avSummary = [nU ? `${nU} unavailable` : '', nL ? `${nL} limited` : ''].filter(Boolean).join(', ');
      const avGroup = dayAv.length
        ? `<details class="ag-av"><summary><span class="cal-dot"></span><span>Team availability</span><span class="mut sm">(${avSummary})</span></summary><div class="ag-avl">${dayAv
            .map(
              (a) =>
                `<div class="cal-it cal-k-avail" onclick="availForm('${a.id}')"><div class="cal-itm"><b>${esc(a.who)}</b> <span class="tag ${a.av === 'Unavailable' ? 'bad' : 'warn'}">${a.av}</span> <span class="mut sm">${a.type === 'Others' && a.oth ? esc(a.oth) : esc(a.type)}${a.rem ? ' · ' + esc(a.rem) : ''}</span></div></div>`,
            )
            .join('')}</div></details>`
        : '';
      rows.push(
        `<div class="ag-d"><div class="ag-dt${D === TODAY ? ' td' : ''}"><b>${d}</b><span>${new Date(D + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })}</span></div><div class="ag-b">${items
          .map(
            (x) =>
              `<div class="cal-it cal-k-${x.k}" onclick="${x.k === 'task' ? `viewItem('${x.id}')` : x.spId ? `location.hash='sp/${x.spId}'` : `evForm('${x.id}')`}"><span class="cal-dot"></span><div class="cal-itm"><b>${esc(x.title)}</b>${x.slot ? ` <span class="tag">${esc(x.slot)}</span>` : ''}${x.ch ? ` <span class="tag">${esc(x.ch)}</span>` : ''}</div></div>`,
          )
          .join('')}${avGroup}</div></div>`,
      );
    }
    body = rows.length
      ? `<div class="ag">${rows.join('')}</div>`
      : '<div class="empty">Nothing scheduled for the selected layers in ' + MN + '.</div>';
  }
  const calAdd = addMenu('Add', [
    ['Event / social post', "evForm('')"],
    ['Team availability', "availForm('')"],
  ]);
  return `<div class="hd"><h2>Calendar</h2><div class="cal-ctl"><select data-av aria-label="Filter by person"><option value="">Everyone</option>${PPL.map((p) => `<option ${AV.who === p[0] ? 'selected' : ''}>${p[0]}</option>`).join('')}</select>${calAdd}</div></div>
 <div class="cal-bar">
   <div class="cal-layers" role="group" aria-label="Calendar layers">${layers.map(([k, l]) => `<button type="button" class="cl-pill cl-${k}${CAL_L[k] ? ' on' : ''}" aria-pressed="${CAL_L[k]}" onclick="calToggle('${k}')"><i></i><span>${l}</span></button>`).join('')}</div>
 </div>
 <div class="card"><div class="cal-nav"><span class="row"><button type="button" class="g" aria-label="Previous" onclick="calShift(-1)">${I('<path d="M15 18l-6-6 6-6"/>')}</button><button type="button" class="g sm" onclick="calToday()">Today</button><button type="button" class="g" aria-label="Next" onclick="calShift(1)">${I('<path d="M9 18l6-6-6-6"/>')}</button></span><b>${MN}</b>${segBar(
   [
     { text: 'Month', active: AV.view === 'month', onclick: "AV.view='month';render()" },
     { text: 'Week', active: AV.view === 'week', onclick: "AV.view='week';render()" },
     { text: 'Agenda', active: AV.view === 'agenda', onclick: "AV.view='agenda';render()" },
   ],
   'Calendar view',
 )}</div>${body}</div>`;
}
/* ---- backup ---- */
function exp(k) {
  if (k === 'json') dl('ukecareers-backup-' + TODAY + '.json', JSON.stringify(S, null, 1), 'application/json');
  else {
    const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    dl(
      'ukecareers-tasks-' + TODAY + '.csv',
      ['Initiative,Task,Owner,Priority,Deadline,Timing,Status,Notes']
        .concat(
          S.tasks.map((t) =>
            [ini(t.i).n, t.n, t.o.join('; ') || UN, t.p, t.due, t.when, t.st, t.note].map(q).join(','),
          ),
        )
        .join('\n'),
      'text/csv',
    );
  }
}

function initForm(id) {
  const nw = !id;
  if (nw) id = 'i' + Date.now();
  const i = nw ? { n: '', cat: 'program', lead: [], sup: [], pur: '', out: '', tl: '', ctx: '', xs: [] } : ini(id),
    P = PPL.map((p) => p[0]);
  form(
    nw ? 'Add initiative' : 'Edit initiative',
    [
      ['n', 'Initiative name'],
      ['cat', 'Category', 'selv', INIT_CAT_OPTS],
      ['lead', 'PIC(s)', 'ms', P],
      ['sup', 'Supporting team members (people on its tasks are added automatically)', 'ms', P],
      ['pur', 'Purpose & objectives', 'ta'],
      ['out', 'Expected outcomes', 'ta'],
      ['tl', 'Timeline'],
      ['ctx', 'Latest update / context', 'ta'],
      [
        'xs',
        'Other partners (sponsors in the Sponsor Tracker are linked from their engagements)',
        'msx',
        [...new Set(INITS.flatMap((x) => x.xs || []).filter((x) => !S.sponsors.some((s) => s.n === x)))].sort((a, b) =>
          a.localeCompare(b),
        ),
      ],
    ],
    { ...i, cat: i.cat || 'program', sup: i.sup || [], xs: i.xs || [] },
    (r) => {
      if (!r.n.trim()) return say('Name required'), false;
      save('inits', {
        id,
        n: r.n.trim(),
        cat: r.cat || 'program',
        lead: r.lead,
        sup: r.sup,
        pur: r.pur,
        out: r.out,
        tl: r.tl,
        ctx: r.ctx,
        xs: r.xs,
      });
      applyInits();
    },
  );
}

function edit(id, init, own) {
  const t = S.tasks.find((x) => x.id === id) || {
    id: 't' + Date.now(),
    i: init || '',
    n: '',
    d: '',
    o: own ? [own] : [],
    s: [],
    p: 'Medium',
    due: '',
    when: '',
    st: 'Not Started',
    note: '',
    links: [],
    upd: '',
    _new: 1,
  };
  const L = (a, b, c) => `<label>${a}</label>${b}`,
    pl = PPL.map((p) => p[0]),
    ms = (v, sel) =>
      `<details class="dd" id="${v}"><summary>${esc(sel.join(', ')) || 'Select…'}</summary><div class="ddl">${pl.map((p) => `<label><input type="checkbox" value="${esc(p)}" ${sel.includes(p) ? 'checked' : ''}>${esc(p)}</label>`).join('')}</div></details>`;
  const ax = apxOf(t.when) || (!t.due && apxGuess(t.when)) || null,
    dm = ax ? ax.k : t.due || pday(t.when) ? 'Exact' : t._new ? 'Exact' : 'TBC';
  if (dm === 'Exact' && !t.due) t.due = pday(t.when);
  $('#dlg').innerHTML =
    `<h3>${t._new ? 'Add' : 'Edit'} task</h3>${L('Task name', `<input id="fn" value="${esc(t.n)}">`)}<label>Links</label><div id="flk"></div>${L('Description / expected deliverable', `<textarea id="fd" rows=2>${esc(t.d)}</textarea>`)}${L(
      'Initiative',
      `<select id="fi">${INITS.concat(OPS)
        .map((i) => `<option value="${i.id}" ${t.i === i.id ? 'selected' : ''}>${esc(i.n)}</option>`)
        .join('')}</select>`,
    )}
 <div class="grid fg fg2"><div>${L('Owner(s) – none = unassigned', ms('fo', t.o))}</div><div>${L('Supporting', ms('fs', t.s))}</div></div>
 <div class="grid fg fg2"><div>${L('Priority', `<select id="fp">${PR.map((x) => `<option ${x === t.p ? 'selected' : ''}>${x}</option>`).join('')}</select>`)}</div><div>${L('Status', `<select id="fst">${ST.map((x) => `<option ${x === t.st ? 'selected' : ''}>${x}</option>`).join('')}</select>`)}</div></div>
 ${L(
   'Deadline',
   `<div class="dlr"><select id="fdm" aria-label="Deadline type" onchange="dlMode(this.value)">${['Exact', ...APX, 'TBC'].map((x) => `<option value="${x}" ${x === dm ? 'selected' : ''}>${x === 'Exact' ? 'Exact date' : x === 'TBC' ? 'TBC' : x + ' of month'}</option>`).join('')}</select><input type="date" id="fdue" aria-label="Deadline date" value="${dm === 'Exact' ? t.due : ''}" ${dm === 'Exact' ? '' : 'hidden'}><input type="month" id="fmo" aria-label="Deadline month" value="${ax ? ax.ym : ''}" ${ax ? '' : 'hidden'}></div><div id="favw" class="tag warn w" hidden></div>${t.when && !apxOf(t.when) ? `<div class="mut sm">Previously: “${esc(t.when)}”</div>` : ''}`,
 )}${L('Progress notes / latest update', `<textarea id="fnote" rows=2>${esc(t.note)}</textarea>`)}
 <div class="frow"><button class="p" onclick="saveT('${t.id}',${t._new ? 1 : 0})">Save</button><button onclick="saveT('${t.id}',${t._new ? 1 : 0},1)">Mark completed</button>${t._new ? '' : `<button class="g bad" onclick="ask('Delete this task?',()=>del('tasks','${t.id}'))">Delete</button>`}<button class="g" onclick="$('#dlg').close()">Cancel</button></div>`;
  const checkAvailWarn = () => {
    const w = $('#favw');
    if (!w) return;
    const owners = [...$('#fo').querySelectorAll('input:checked')].map((x) => x.value),
      dd = dlVal().due;
    if (!dd || !owners.length) return (w.hidden = true);
    const hits = owners
      .map((o) => {
        const a = availOn(o, dd);
        return a ? `${o} (${a.av}: ${a.type === 'Others' && a.oth ? a.oth : a.type})` : '';
      })
      .filter(Boolean);
    w.hidden = !hits.length;
    if (hits.length) w.textContent = 'Availability notice on ' + fdate(dd) + ': ' + hits.join(', ');
  };
  $('#dlg')
    .querySelectorAll('details.dd')
    .forEach((d) =>
      d.addEventListener('change', () => {
        d.querySelector('summary').textContent =
          [...d.querySelectorAll('input:checked')].map((x) => x.value).join(', ') || 'Select…';
        checkAvailWarn();
      }),
    );
  ['fdm', 'fdue', 'fmo'].forEach((id_) => $('#' + id_) && $('#' + id_).addEventListener('change', checkAvailWarn));
  checkAvailWarn();
  LK = (t.links || []).map((l) => (l.qc ? { ...l, qc: { ...l.qc } } : { ...l }));
  T0 = JSON.parse(JSON.stringify(t));
  lkDraw();
  $('#dlg').showModal();
}
let LK = [],
  T0 = null; // the task as it was when the edit dialog opened, for merging on save
function lkUrl(u) {
  u = String(u || '').trim();
  if (!u) return '';
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  try {
    return /^https?:$/.test(new URL(u).protocol) ? u : '';
  } catch (e) {
    return '';
  }
}
function lkDraw() {
  const c = $('#flk');
  if (!c) return;
  const keep = ['lkl', 'lku'].map((i) => ($('#' + i) ? $('#' + i).value : '')),
    kq = $('#lkqc') && $('#lkqc').checked;
  c.innerHTML =
    LK.map(
      (l, i) =>
        `<div class="lkr"><a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer"><b>${esc(l.label || l.url)}</b></a><span style="flex:1"></span><button type="button" class="g" onclick="lkCopy(${i})" aria-label="Copy link" title="Copy link"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg></button><button type="button" class="g bad" onclick="lkDel(${i})" aria-label="Remove link" title="Remove link">✕</button>${qcCtl(l, i)}</div>`,
    ).join('') +
    `<div class="lkn"><input id="lkl" placeholder="Label (e.g. Event brief)" value="${esc(keep[0])}"><input id="lku" placeholder="https://…" value="${esc(keep[1])}"><label class="qcb"><input type="checkbox" id="lkqc" ${kq ? 'checked' : ''}> Needs QC</label><button type="button" onclick="lkAdd()">Add link</button></div>`;
  ['lkl', 'lku'].forEach((i) =>
    $('#' + i).addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        lkAdd();
      }
    }),
  );
}
function lkAdd(quiet) {
  const u = lkUrl($('#lku').value);
  if (!$('#lku').value.trim()) return true;
  if (!u) {
    say('Enter a valid link (http/https)');
    return false;
  }
  const nl = { id: 'l' + Date.now() + Math.random().toString(36).slice(2, 5), label: $('#lkl').value.trim(), url: u };
  if ($('#lkqc') && $('#lkqc').checked) {
    nl.qc = qcNew();
    const fst = $('#fst');
    if (fst && fst.value !== 'Completed') fst.value = 'Pending QC';
  }
  LK.push(nl);
  $('#lkl').value = '';
  $('#lku').value = '';
  if ($('#lkqc')) $('#lkqc').checked = false;
  lkDraw();
  return true;
}
function lkCopy(i) {
  const u = LK[i] && LK[i].url;
  if (u) copyText(u, 'Link copied');
}
function lkDel(i) {
  LK.splice(i, 1);
  lkDraw();
}
function linksHtml(a) {
  return (a || [])
    .map(
      (l) =>
        `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(lkName(l))}</a>${qcShown(l) ? ` <span class="tag ${qcCls(l.qc.st)}">QC: ${esc(l.qc.st)}</span>` : ''}`,
    )
    .join('<br>');
}
/* ---- Quality Check (QC): per-link flag + status ---- */
const QC_DAYS = 2, // QC turnaround agreed in the General QC Channel
  QCS = ['Pending QC', 'Reviewed – update', 'Pass'],
  qcCls = (s) => (s === 'Pass' ? 'ok' : s === QCS[1] ? 'bad' : 'warn'),
  lkName = (l) => l.label || String(l.url || '').replace(/^https?:\/\/(www\.)?/, ''),
  qcShown = (l) => !!(l.qc && (l.qc.on || l.qc.st === 'Pass')),
  qcNew = () => ({ on: true, st: QCS[0], note: '', by: ME || 'Someone', at: TODAY });
const SLT = (l) => ({ id: '~' + l.id, n: 'Resources (standalone link)', o: [], i: '' });
function qcItems() {
  const r = [];
  (S.tasks || []).forEach((t) =>
    (t.links || []).forEach((l, ix) => {
      if (l.qc && l.qc.on) r.push({ t, l, ix });
    }),
  );
  (S.links || []).forEach((l) => {
    if (l.qc && l.qc.on) r.push({ t: SLT(l), l, ix: 0 });
  });
  return r;
}
function qcFind(tid, ix) {
  if (String(tid)[0] === '~') {
    const l = (S.links || []).find((x) => x.id === tid.slice(1));
    return l ? { t: SLT(l), l, sl: l } : {};
  }
  const t = S.tasks.find((x) => x.id === tid);
  return { t, l: t && (t.links || [])[ix] };
}
function qcCtl(l, i) {
  const q = l.qc || {},
    sh = qcShown(l);
  return `<div class="lkq"><label class="qcb"><input type="checkbox" ${q.on ? 'checked' : ''} onchange="lkQc(${i},this.checked)"> QC</label>${sh ? `<select class="ss ${qcCls(q.st)}" aria-label="QC status" onchange="lkQs(${i},this.value)">${QCS.map((s) => `<option ${s === q.st ? 'selected' : ''}>${s}</option>`).join('')}</select>` : ''}${q.on ? `<input class="qcn" placeholder="Reviewer note – what needs updating?" value="${esc(q.note || '')}" oninput="lkQn(${i},this.value)">` : ''}${sh && q.by ? `<span class="mut sm">${esc(q.by)} · ${fdate(q.at)}</span>` : ''}</div>`;
}
function lkQc(i, on) {
  const l = LK[i];
  if (!l) return;
  l.qc = on ? qcNew() : { ...(l.qc || {}), on: false };
  const fst = $('#fst');
  if (on && fst && fst.value !== 'Completed') fst.value = 'Pending QC';
  lkDraw();
}
function lkQs(i, st) {
  const l = LK[i];
  if (!l) return;
  l.qc = { ...(l.qc || {}), st, on: st !== 'Pass', by: ME || 'Someone', at: TODAY };
  if (st === 'Pass') say('Pass – QC turned off for this link');
  lkDraw();
}
function lkQn(i, v) {
  const l = LK[i];
  if (l && l.qc) l.qc.note = v;
}
function qcLogDiff(old, links, tn, tid) {
  const om = {};
  ((old && old.links) || []).forEach((l) => (om[l.id] = l.qc || {}));
  (links || []).forEach((l) => {
    const q = l.qc,
      o = om[l.id] || {};
    if (!q) return;
    if (q.on && !o.on && q.st === QCS[0]) logIt(`flagged “${lkName(l)}” on “${tn}” for QC`, tid);
    else if (q.st !== o.st && (q.on || q.st === 'Pass')) logIt(`set QC of “${lkName(l)}” on “${tn}” to ${q.st}`, tid);
    else if (!q.on && o.on && q.st !== 'Pass') logIt(`removed QC flag from “${lkName(l)}” on “${tn}”`, tid);
  });
}
function qcApply(tid, ix, st, note) {
  const { t, l, sl } = qcFind(tid, ix);
  if (!l || !l.qc) return render();
  l.qc = { ...l.qc, st, on: st !== 'Pass', by: ME || 'Someone', at: TODAY };
  if (note !== undefined) l.qc.note = note;
  if (sl) save('links', sl);
  else {
    if (st === QCS[1] && t.st === 'Pending QC') setSt(t, 'In Progress');
    else t.upd = TODAY;
    save('tasks', t);
  }
  logIt(`set QC of “${lkName(l)}” on “${t.n}” to ${st}`, sl ? '' : t.id);
  render();
  say(st === 'Pass' ? 'Passed – removed from the QC list' : 'QC status updated');
  if (!sl && st === 'Pass' && !done(t) && !qcOn(t).length)
    ask(`Every document on “${t.n}” has passed QC. Mark the task completed?`, () => markDone(t.id));
}
function qcNote(tid, ix) {
  const { t, l } = qcFind(tid, ix);
  if (!l) return render();
  const d = $('#dlg');
  d.innerHTML = `<h3>Reviewed – needs update</h3><p class="mut sm">${esc(lkName(l))} · ${esc(t.n)}</p><label for="qcn">What needs updating? (optional)</label><textarea id="qcn" rows=3>${esc((l.qc && l.qc.note) || '')}</textarea><div class="frow"><button class="p" id="qc_ok">Save</button><button class="g" id="qc_no">Cancel</button></div>`;
  let done = false;
  $('#qc_ok').onclick = () => {
    const v = $('#qcn').value.trim();
    done = true;
    d.close();
    qcApply(tid, ix, QCS[1], v);
  };
  $('#qc_no').onclick = () => d.close();
  d.addEventListener(
    'close',
    () => {
      if (!done) render();
    },
    { once: true },
  );
  d.showModal();
  $('#qcn').focus();
}
// Action items whose status is Pending QC: reviewers pass them (completed) or send them back (In Progress).
const QCT = ['Pending QC', 'Changes requested', 'Pass'];
function qcTask(id, v) {
  const t = S.tasks.find((x) => x.id === id);
  if (!t || v === QCT[0]) return;
  if (v === 'Pass') return markDone(id);
  const d = $('#dlg');
  let submitted = false;
  d.innerHTML = `<h3>Request changes</h3><p class="mut sm">${esc(t.n)}</p><label for="qtn">What needs updating? (optional)</label><textarea id="qtn" rows=3 placeholder="Leave feedback for ${esc(t.o.join(', ') || 'the owner')}…"></textarea><div class="frow"><button class="p" id="qt_ok">Send back</button><button class="g" id="qt_no">Cancel</button></div>`;
  $('#qt_ok').onclick = () => {
    const note = $('#qtn').value.trim();
    submitted = true;
    d.close();
    setSt(t, 'In Progress');
    if (note) t.note = t.note ? t.note + '\n[QC feedback] ' + note : '[QC feedback] ' + note;
    save('tasks', t);
    logIt('QC requested changes on “' + t.n + '”' + (note ? ': ' + note : ''), t.id);
    say('Sent back to ' + (t.o.join(', ') || 'the owner'));
    render();
  };
  $('#qt_no').onclick = () => d.close();
  d.addEventListener(
    'close',
    () => {
      if (!submitted) render();
    },
    { once: true },
  );
  d.showModal();
  $('#qtn').focus();
}
function qcTasks() {
  // Only show tasks pending QC without QC-flagged links; tasks with QC links are managed in the Documents table below to avoid double-counting.
  const L = S.tasks
    .filter((t) => pendQC(t) && !qcOn(t).length)
    .sort((a, b) => String(a.qcAt || a.upd).localeCompare(String(b.qcAt || b.upd)));
  if (!L.length) return '';
  const rows = L.map((t) => {
    const at = t.qcAt || t.upd,
      late = at && -days(at) > QC_DAYS,
      { c, ic } = ci(t.i);
    return `<tr class="click" onclick="viewItem('${t.id}')" data-q="${esc([t.n, t.o.join(' '), ini(t.i).n].join(' ').toLowerCase())}"><td><div class="tnm" title="${esc(t.n)}">${esc(t.n)}</div><div class="tmeta">${t.i ? `<span class="tini" style="--c:${c}">${ic}<span>${esc(ini(t.i).n)}</span></span>` : ''}</div></td><td>${towner(t)}</td><td class="tdue ${late ? 'redt' : ''}">${at ? sdate(at) : '—'}${late ? `<small class="tw late" title="Past the ${QC_DAYS}-day QC turnaround">${-days(at)} days in QC</small>` : ''}</td><td><select class="ss warn" aria-label="QC decision" onclick="event.stopPropagation()" onchange="qcTask('${t.id}',this.value)">${QCT.map((x) => `<option>${x}</option>`).join('')}</select></td></tr>`;
  }).join('');
  return `<div class="sec"><span>Action items pending QC <span class="sec-n">${L.length}</span></span></div><div class="card np"><div class="wrap tt tk" data-tk="qct"><table><tr><th>Task</th><th>Assigned</th><th>In QC since</th><th>QC Decision</th></tr>${rows}</table></div></div>`;
}
function qcPage() {
  const o = { [QCS[0]]: 0, [QCS[1]]: 1 },
    L = qcItems().sort(
      (a, b) => o[a.l.qc.st] - o[b.l.qc.st] || String(a.l.qc.at || '').localeCompare(String(b.l.qc.at || '')),
    ),
    c = (s) => L.filter((x) => x.l.qc.st === s).length;
  const rows = L.map(({ t, l, ix }) => {
    const q = l.qc,
      sa = String(t.id)[0] === '~',
      { c: col, ic } = t.i ? ci(t.i) : { c: '', ic: '' };
    return `<tr class="click" onclick="${sa ? `viewLink('','${t.id.slice(1)}')` : `viewItem('${t.id}')`}" data-q="${esc([lkName(l), t.n, (t.o || []).join(' '), q.note || '', q.st, ini(t.i) ? ini(t.i).n : ''].join(' ').toLowerCase())}" data-qs="${q.st === QCS[1] ? 'u' : 'p'}"><td><a class="l" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()"><b>${esc(lkName(l))}</b></a><div class="tmeta"><span>${esc(t.n)}</span>${t.i ? `<span class="tini" style="--c:${col}">${ic}<span>${esc(ini(t.i).n)}</span></span>` : ''}</div></td><td>${towner(t)}</td><td><select class="ss ${qcCls(q.st)}" data-qc="${t.id}|${ix}" aria-label="QC status" onclick="event.stopPropagation()">${QCS.map((s) => `<option ${s === q.st ? 'selected' : ''}>${s}</option>`).join('')}</select></td><td>${esc(q.note || '').replace(/\n/g, '<br>') || '<span class="mut">—</span>'}</td><td class="sm mut" style="white-space:nowrap">${q.by ? esc(q.by) + ' · ' : ''}${fdate(q.at)}${q.st === QCS[0] && q.at && -days(q.at) > QC_DAYS ? ` <span class="tag bad" title="Past the ${QC_DAYS}-day QC turnaround">${-days(q.at)} days</span>` : ''}</td></tr>`;
  }).join('');
  const qctHtml = qcTasks();
  return `<div class="hd"><h2>QC Panel</h2></div>
 <p class="mut hd-sub">Deadlines pause while an item waits here; anything older than ${QC_DAYS} days is flagged.</p>
 ${qctHtml}${
   L.length
     ? `<div class="sec"><span>Documents <span class="sec-n">${L.length}</span></span></div><div class="card np">${L.length >= 8 ? `<div class="tfb"><input type="search" class="tq" placeholder="Search documents, action items, owners…" aria-label="Search QC list"><select class="tf" data-k="qs" aria-label="Filter by QC status"><option value="">All open (${L.length})</option><option value="p">Pending QC (${c(QCS[0])})</option><option value="u">Reviewed – update (${c(QCS[1])})</option></select><span class="tcnt mut sm"></span></div>` : ''}
 <div class="wrap tt" data-tk="qcd"><table><tr><th>Document &amp; Action Item</th><th>Owner(s)</th><th>QC Status</th><th>Reviewer Note</th><th>Last Change</th></tr>${rows}<tr class="tnone tmiss" hidden><td colspan=5 class="mut">No documents match.</td></tr></table></div></div>`
     : !qctHtml
       ? `<div class="card em-state">${I('<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>')}<div class="em-t">All clear — nothing waiting for QC</div><div class="mut sm">Set any task to Pending QC or tick the QC box on a task link to send it here for review.</div></div>`
       : ''
 }`;
}
/* unsaved-changes guard: block exit from any form with edits, scroll to Save and pulse it */
(function () {
  const d = $('#dlg'),
    SAVE = '#f_ok,#rl_ok,.frow button.p[onclick^="saveT"]',
    sig = () =>
      [...d.querySelectorAll('input,select,textarea')]
        .map((e) => (e.type === 'checkbox' ? +e.checked : e.value))
        .join('\u0001') +
      '\u0002' +
      [...d.querySelectorAll('.fpills')].map((p) => p.dataset.val || '').join('\u0001') +
      (d.querySelector('#flk') ? JSON.stringify(LK) : '');
  let base = null,
    saving = false,
    snap = null,
    undo = null;
  const sv = () => d.querySelector(SAVE);
  const dirty = () => base !== null && !saving && sv() && sig() !== base,
    fields = () => [...d.querySelectorAll('input,select,textarea')],
    val = (e) => (e.type === 'checkbox' ? e.checked : e.value),
    sync = () => {
      if (undo && undo.isConnected) undo.disabled = base === null || sig() === base;
    };
  function take() {
    snap = {
      f: new Map(fields().map((e) => [e, val(e)])),
      fp: new Map([...d.querySelectorAll('.fpills')].map((p) => [p, p.dataset.val || ''])),
      lk: d.querySelector('#flk') ? JSON.stringify(LK) : null,
    };
  }
  function revert() {
    if (!snap) return;
    if (snap.lk !== null) {
      LK = JSON.parse(snap.lk);
      lkDraw();
      ['lkl', 'lku'].forEach((i) => {
        const e = $('#' + i);
        if (e) e.value = '';
      });
    }
    if (snap.fp) {
      snap.fp.forEach((v, p) => {
        if (!p.isConnected) return;
        p.dataset.val = v;
        p.querySelectorAll('.fpill').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
      });
    }
    fields().forEach((e) => {
      if (!snap.f.has(e)) {
        if (e.type === 'checkbox' && e.closest('.ddl') && !e.classList.contains('oth')) e.closest('label').remove();
        else if (e.classList.contains('nn')) e.value = '';
        else if (e.classList.contains('oth')) e.checked = false;
      }
    });
    snap.f.forEach((v, e) => {
      if (!e.isConnected) return;
      if (e.type === 'checkbox') e.checked = v;
      else e.value = v;
      if (e.closest('details.dd')) e.dispatchEvent(new Event('change', { bubbles: true }));
    });
    d.querySelectorAll('details.dd').forEach((x) => {
      const n = x.querySelector('.ddn');
      if (n) n.hidden = !(x.querySelector('.oth') || {}).checked;
      x.querySelector('summary').textContent =
        [...x.querySelectorAll('input[type=checkbox]:checked:not(.oth)')].map((c) => c.value).join(', ') || 'Select…';
    });
    sync();
  }
  function nudge() {
    const b = sv();
    if (!b) return;
    say('You have unsaved changes — click Save or Discard changes.');
    if (!d.querySelector('.discard-btn')) {
      const db = document.createElement('button');
      db.type = 'button';
      db.className = 'g bad discard-btn';
      db.textContent = 'Discard changes';
      db.onclick = () => {
        base = null;
        cl();
      };
      (undo && undo.isConnected ? undo : b).after(db);
    }
    smoothScrollIntoView(b, { block: 'center' });
    b.classList.remove('pulse');
    void b.offsetWidth;
    b.classList.add('pulse');
    b.addEventListener('animationend', () => b.classList.remove('pulse'), { once: true });
  }
  const sm = d.showModal.bind(d),
    cl = d.close.bind(d);
  d.showModal = function () {
    if (window._icn) window._icn(d);
    if (!d.open) sm();
    slideInit(d, false);
    base = null;
    setTimeout(() => {
      base = sv() ? sig() : null;
      undo = null;
      if (base === null) return;
      take();
      const b = sv();
      undo = document.createElement('button');
      undo.type = 'button';
      undo.className = 'g undo';
      undo.textContent = 'Undo changes';
      undo.disabled = true;
      undo.onclick = revert;
      b.after(undo);
    }, 0);
  };
  d.addEventListener('click', (e) => {
    if (e.target === d) d.close();
  });
  d.close = function (...a) {
    if (dirty()) {
      nudge();
      return;
    }
    base = null;
    cl(...a);
  };
  d.addEventListener('cancel', (e) => {
    if (dirty()) {
      e.preventDefault();
      nudge();
    }
  });
  d.addEventListener('close', () => {
    base = null;
    snap = null;
    undo = null;
  });
  ['input', 'change'].forEach((ev) => d.addEventListener(ev, sync));
  d.addEventListener('click', () => setTimeout(sync, 0));
  d.addEventListener(
    'click',
    (e) => {
      if (e.target.closest('.frow button:not(.g)')) {
        saving = true;
        setTimeout(() => (saving = false), 0);
      }
    },
    true,
  );
})();
// Deadline picker → { due, when }: due is always an exact date; when keeps the "Early Dec 2026" label.
function dlVal() {
  const m = $('#fdm').value;
  if (m === 'Exact') return { due: $('#fdue').value, when: '' };
  if (APX.includes(m) && $('#fmo').value)
    return { due: apxDay(m, $('#fmo').value), when: apxLabel(m, $('#fmo').value) };
  return { due: '', when: m === 'TBC' ? 'TBC' : '' };
}
function saveT(id, isNew, fin) {
  const g = (i) => $('#' + i).value,
    ms = (i) => [...$('#' + i).querySelectorAll('input:checked')].map((o) => o.value);
  if (!g('fn').trim()) return say('Task name required');
  if (APX.includes(g('fdm')) && !g('fmo')) return say('Pick the month for the deadline');
  if (!lkAdd()) return;
  const o = {
      id,
      i: g('fi'),
      n: g('fn').trim(),
      d: g('fd'),
      o: ms('fo'),
      s: ms('fs'),
      p: g('fp'),
      ...dlVal(),
      st: fin ? 'Completed' : g('fst'),
      note: g('fnote'),
      links: LK,
      upd: TODAY,
    },
    prev = S.tasks.find((x) => x.id === id),
    eq = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  if (prev && T0 && T0.id === id) {
    // Someone may have changed this task while the dialog was open (a QC review, a status change).
    // Keep their value for every field this dialog left untouched, so it is not overwritten.
    ['i', 'n', 'd', 'o', 's', 'p', 'due', 'when', 'note'].forEach((k) => {
      if (eq(o[k], T0[k])) o[k] = prev[k];
    });
    if (!fin && eq(o.st, T0.st)) o.st = prev.st;
    const was = Object.fromEntries((T0.links || []).map((l) => [l.id, l.qc])),
      cur = new Map((prev.links || []).map((l) => [l.id, l]));
    o.links = LK.map((l) => (l.id in was && cur.has(l.id) && eq(l.qc, was[l.id]) ? { ...l, qc: cur.get(l.id).qc } : l))
      .map((l) => (l.qc === undefined ? (({ qc, ...x }) => x)(l) : l))
      .concat([...cur.values()].filter((l) => !(l.id in was)));
  }
  if (o.st === 'Completed') {
    o.doneAt = (prev && prev.st === 'Completed' && prev.doneAt) || TODAY;
    (o.links || []).forEach(
      (l) => l.qc && l.qc.on && (l.qc = { ...l.qc, st: 'Pass', on: false, by: ME || 'Someone', at: TODAY }),
    );
  }
  if (o.st === 'Pending QC') o.qcAt = (prev && prev.st === 'Pending QC' && prev.qcAt) || TODAY;
  qcLogDiff(prev, o.links, o.n, o.id);
  save('tasks', o);
  logIt((isNew ? 'added task “' : 'updated “') + o.n + '”' + (fin ? ' (completed)' : ''), o.id);
  $('#dlg').close();
  render();
}

async function dl(name, data, type) {
  try {
    const d = window.claude && (await claude.use('downloads'));
    if (d) return await d.save({ filename: name, data });
  } catch (e) {}
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.click();
}
boot();
(function () {
  const P = {
    add: IC_ADD_SVG,
    edit: IC_EDIT_SVG,
    del: IC_DEL_SVG,
  };
  function kind(t) {
    t = t.replace(/\s+/g, ' ').trim();
    if (/^\+/.test(t) || /^Add\b/i.test(t)) return 'add';
    if (/^Edit\b/i.test(t)) return 'edit';
    if (/^(Delete|Remove\b.*|✕)$/i.test(t)) return 'del';
    return '';
  }
  function icn(r) {
    if (!r || r.nodeType !== 1) return;
    const bs = r.matches('button')
      ? [r]
      : r.querySelectorAll('button:not([data-ic]):not(.ib):not(.ebm):not(.cmd-it):not(.fpill)');
    for (let i = 0; i < bs.length; i++) {
      const b = bs[i];
      if (
        b.dataset.ic ||
        b.classList.contains('ib') ||
        b.classList.contains('ebm') ||
        b.classList.contains('cmd-it') ||
        b.classList.contains('fpill')
      )
        continue;
      const t = b.textContent,
        k = kind(t);
      if (!k || b.querySelector('svg')) continue;
      const l = t
        .replace(/^\+\s*/, '')
        .replace(/^✕$/, 'Remove')
        .trim();
      b.dataset.ic = k;
      if (k === 'add') b.classList.add('p');
      if (!b.hasAttribute('aria-label')) b.setAttribute('aria-label', l);
      if (!b.hasAttribute('title')) b.setAttribute('title', l);
      b.innerHTML = P[k];
    }
  }
  window._icn = icn;
  icn(document.body);
})();
/* ---- Cmd/Ctrl + K dynamic search & command palette ---- */
function buildSearchIndex() {
  if (_cmdIdx) return _cmdIdx;
  const idx = [];
  const push = (kind, title, sub, meta, body, badge, run) =>
    idx.push({
      kind,
      title: String(title || ''),
      sub: String(sub || ''),
      tL: String(title || '').toLowerCase(),
      mL: String(meta || '').toLowerCase(),
      bL: String(body || '').toLowerCase(),
      badge: badge || '',
      run,
    });
  // Quick actions & page navigation
  push('action', 'Add task', 'Create a new action item', 'new item todo action', '', 'Action', () =>
    edit('', '', ME || ''),
  );
  push(
    'action',
    'Add event / post',
    'Add an event, social post, or external meeting',
    'calendar schedule social',
    '',
    'Action',
    () => evForm(''),
  );
  push(
    'action',
    'Add availability',
    'Record exam, travel, or internship dates',
    'calendar off unavailable limited',
    '',
    'Action',
    () => availForm(''),
  );
  push('action', 'Add sponsor', 'Add a new sponsor or partner organisation', 'org partner', '', 'Action', () =>
    addOrg(),
  );
  push('action', 'Add link', 'Save a resource link in Resources', 'url doc bookmark', '', 'Action', () => rlForm(''));
  push('action', 'Add initiative', 'Create a new tracked initiative', 'project', '', 'Action', () => initForm());
  push(
    'action',
    'View recent activity',
    'Open the live team activity feed',
    'log history updates changes',
    '',
    'Action',
    () => activityOpen(),
  );
  push(
    'action',
    'Weekly update digest',
    'Generate a copyable WhatsApp / Slack weekly summary',
    'standup report summary copy digest',
    '',
    'Action',
    () => weeklyDigest(),
  );
  push(
    'action',
    TASK_VIEW === 'board' ? 'Switch tasks to Table view' : 'Switch tasks to Board view',
    'Toggle between Kanban board and table layout',
    'kanban board table view layout tasks',
    '',
    'Action',
    () => setTaskView(TASK_VIEW === 'board' ? 'table' : 'board'),
  );
  push(
    'action',
    INIT_VIEW === 'roadmap' ? 'Switch initiatives to List view' : 'Open 2026/27 Tenure Roadmap',
    'View initiatives on the Jul 2026 – Aug 2027 timeline',
    'roadmap gantt timeline schedule initiatives',
    '',
    'Action',
    () => {
      location.hash = 'inits';
      setInitView(INIT_VIEW === 'roadmap' ? 'list' : 'roadmap');
    },
  );
  push(
    'action',
    SP_VIEW === 'matrix' ? 'Switch sponsors to Cards view' : 'Open Sponsor × Initiative Matrix',
    'Compare sponsor engagements across every initiative',
    'sponsor matrix grid engagements pipeline',
    '',
    'Action',
    () => {
      location.hash = 'spons';
      setSpView(SP_VIEW === 'matrix' ? 'cards' : 'matrix');
    },
  );
  push(
    'action',
    'View completed tasks',
    'Open the completed action items log',
    'done finished archive log completed',
    '',
    'Action',
    () => viewLogs(''),
  );
  NAV.forEach(([id, , name]) =>
    push('action', 'Go to ' + name, 'Navigate to ' + name, id + ' page nav', '', 'Page', () => {
      location.hash = id;
    }),
  );
  // Active tasks (excluding Completed)
  (S.tasks || []).forEach((t) => {
    if (done(t)) return;
    const iname = t.i ? ini(t.i).n : '',
      dd = dueOf(t),
      sub = [iname, t.o.join(', ') || 'Unassigned', dd ? sdate(dd) : t.when || ''].filter(Boolean).join(' · ');
    push(
      'task',
      t.n,
      sub,
      [iname, t.o.join(' '), (t.s || []).join(' '), t.st, t.p, dd, t.when, over(t) ? 'overdue' : ''].join(' '),
      [t.d, t.note].join(' '),
      over(t) ? 'Overdue' : t.st,
      () => viewItem(t.id),
    );
  });
  // Initiatives
  INITS.forEach((i) => {
    const cat = i.cat && INIT_CATS[i.cat] ? INIT_CATS[i.cat].label : '';
    push(
      'init',
      i.n,
      [cat, i.lead.join(', '), i.tl].filter(Boolean).join(' · '),
      [i.id, cat, i.lead.join(' '), (i.xs || []).join(' ')].join(' '),
      [i.pur, i.out, i.ctx].join(' '),
      istat(i.id),
      () => {
        location.hash = 'init/' + i.id;
      },
    );
  });
  // Sponsors
  (S.sponsors || []).forEach((s) => {
    const engs = (s.eng || []).map((e) => elbl(e)).join(' '),
      dlvs = (s.dlv || []).map((d) => d.n).join(' '),
      logs = (s.log || []).map((l) => [l.sum, l.com, l.dec].join(' ')).join(' ');
    push(
      'sponsor',
      s.n,
      [s.tier, 'PIC: ' + s.lia].filter(Boolean).join(' · '),
      [s.sh, s.tier, s.lia, engs].join(' '),
      [s.notes, dlvs, logs].join(' '),
      s.tier,
      () => {
        location.hash = 'sp/' + s.id;
      },
    );
  });
  // Calendar events & synced sponsor meetings
  (S.events || []).forEach((e) => {
    push(
      'cal',
      e.title,
      [fdate(e.start), e.slot, e.ch].filter(Boolean).join(' · '),
      [e.type, e.start, e.slot, e.ch, (e.who || []).join(' '), e.i ? ini(e.i).n : ''].join(' '),
      e.note || '',
      e.type,
      () => {
        AV.y = +e.start.slice(0, 4);
        AV.m = +e.start.slice(5, 7) - 1;
        AV.sel = e.start;
        location.hash = 'avail';
        render();
      },
    );
  });
  (S.sponsors || []).forEach((s) => {
    (s.log || []).forEach((l) => {
      if (l.ch !== 'Meeting' || !l.d) return;
      push(
        'cal',
        (s.sh || s.n) + ' — Meeting',
        [fdate(l.d), l.slot, l.sum].filter(Boolean).join(' · '),
        ['meeting sponsor', s.n, l.d, ppl(l.ppl).join(' ')].join(' '),
        [l.sum, l.kp, l.dec].join(' '),
        'Meeting',
        () => {
          AV.y = +l.d.slice(0, 4);
          AV.m = +l.d.slice(5, 7) - 1;
          AV.sel = l.d;
          location.hash = 'avail';
          render();
        },
      );
    });
  });
  // Team availability entries
  (S.avail || []).forEach((a) => {
    if (!a || !a.start) return;
    const reason = a.type === 'Others' && a.oth ? a.oth : a.type;
    push(
      'cal',
      `${a.who} — ${a.av} (${reason})`,
      `${fdate(a.start)}${a.end && a.end !== a.start ? ' – ' + fdate(a.end) : ''}`,
      ['availability off', a.who, a.av, reason, a.start, a.end || ''].join(' '),
      a.rem || '',
      a.av,
      () => {
        AV.y = +a.start.slice(0, 4);
        AV.m = +a.start.slice(5, 7) - 1;
        AV.sel = a.start;
        location.hash = 'avail';
        render();
      },
    );
  });
  // Links & QC docs
  (S.tasks || []).forEach((t) => {
    (t.links || []).forEach((l) => {
      if (!l || !l.url) return;
      push(
        'link',
        lkName(l),
        'On: ' + t.n,
        [l.url, t.n, l.qc && l.qc.on ? 'qc ' + l.qc.st : ''].join(' '),
        (l.qc && l.qc.note) || '',
        l.qc && l.qc.on ? l.qc.st : 'Link',
        () => viewLink(t.id, l.id),
      );
    });
  });
  (S.links || []).forEach((l) => {
    if (!l || !l.url) return;
    push(
      'link',
      lkName(l),
      'Resources link',
      [l.url, l.qc && l.qc.on ? 'qc ' + l.qc.st : ''].join(' '),
      (l.qc && l.qc.note) || '',
      l.qc && l.qc.on ? l.qc.st : 'Link',
      () => viewLink('', l.id),
    );
  });
  // People (team roster + directory)
  PPL.forEach(([name, role]) => {
    push('person', name, role, 'team member roster ' + role, '', 'Profile', () => {
      location.hash = 'me/' + encodeURIComponent(name);
    });
  });
  (S.gloss || []).forEach((x) => {
    if (x.k !== 'person') return;
    if (PPL_SET.has(x.pref) || PPL_SET.has(x.name)) return;
    push(
      'person',
      x.name,
      [x.grp, x.uni, x.email].filter(Boolean).join(' · '),
      [x.pref, x.grp, x.uni, x.email, x.phone].join(' '),
      '',
      'Directory',
      () => {
        location.hash = 'gloss';
        setTimeout(() => {
          const inp = $('main .gtb .tq');
          if (inp) {
            inp.value = x.name;
            inp.dispatchEvent(new Event('input', { bubbles: true }));
          }
        }, 20);
      },
    );
  });
  _cmdIdx = idx;
  return idx;
}
function cmdOpen() {
  const d = $('#dlg');
  if (d.open && d.querySelector('.cmd')) return d.close();
  d.classList.remove('drawer');
  _cmdIdx = null;
  const cats = [
    ['', 'All'],
    ['action', 'Actions'],
    ['task', 'Tasks'],
    ['init', 'Initiatives'],
    ['sponsor', 'Sponsors'],
    ['cal', 'Calendar'],
    ['link', 'Links'],
    ['person', 'People'],
  ];
  let cat = '',
    sel = 0,
    hits = [];
  d.innerHTML = `<div class="cmd"><div class="cmd-in">${I('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/>')}<input id="cmd_q" type="search" placeholder="Search tasks, sponsors, calendar, people, or type an action…" aria-label="Global search" autocomplete="off"><kbd>Esc</kbd></div><div class="cmd-cats">${cats.map(([k, l]) => `<button type="button" class="g sm${k === '' ? ' on' : ''}" data-cc="${k}">${l}</button>`).join('')}</div><div class="cmd-res" id="cmd_r" role="listbox"></div><div class="cmd-ft mut sm"><span><kbd>↑</kbd><kbd>↓</kbd> navigate · <kbd>↵</kbd> open · <kbd>Esc</kbd> close</span><span id="cmd_cnt"></span></div></div>`;
  const inp = $('#cmd_q'),
    res = $('#cmd_r'),
    cnt = $('#cmd_cnt');
  const score = (it, toks) => {
    if (!toks.length) return it.kind === 'action' ? 10 : 1;
    let sc_ = 0;
    for (let k = 0; k < toks.length; k++) {
      const tk = toks[k];
      if (it.tL.startsWith(tk)) sc_ += 100;
      else if (it.tL.includes(tk)) sc_ += 60;
      else if (it.mL.includes(tk)) sc_ += 30;
      else if (it.bL.includes(tk)) sc_ += 10;
      else return 0;
    }
    if (it.kind === 'action') sc_ += 5;
    return sc_;
  };
  const draw = () => {
    const q = inp.value.trim().toLowerCase(),
      toks = q ? q.split(/\s+/).filter(Boolean) : [],
      all = buildSearchIndex();
    hits = all
      .filter((it) => !cat || it.kind === cat)
      .map((it) => [it, score(it, toks)])
      .filter(([, s]) => s > 0)
      .sort((a, b) => b[1] - a[1] || a[0].title.localeCompare(b[0].title))
      .slice(0, q ? 20 : 12)
      .map(([it]) => it);
    sel = Math.min(sel, Math.max(0, hits.length - 1));
    cnt.textContent = hits.length ? `${hits.length} result${hits.length === 1 ? '' : 's'}` : '';
    const hi = (txt) => {
      const s = esc(txt || '');
      if (!toks.length) return s;
      const re = new RegExp('(' + toks.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi');
      return s.replace(re, '<mark class="cmd-hl">$1</mark>');
    };
    res.innerHTML = hits.length
      ? hits
          .map(
            (it, i) =>
              `<button type="button" class="cmd-it${i === sel ? ' on' : ''}" role="option" aria-selected="${i === sel}" data-ci="${i}"><div class="cmd-im"><b>${hi(it.title)}</b>${it.sub ? `<div class="mut sm">${hi(it.sub)}</div>` : ''}</div>${it.badge ? `<span class="tag">${esc(it.badge)}</span>` : ''}</button>`,
          )
          .join('')
      : emptyState('No matching items found', 'Try a different keyword or switch category.', { compact: true });
  };
  const go = (ix) => {
    const it = hits[ix];
    if (!it) return;
    d.close();
    it.run();
  };
  inp.oninput = () => {
    sel = 0;
    draw();
  };
  inp.onkeydown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (hits.length) {
        sel = (sel + 1) % hits.length;
        draw();
        res.querySelector('.cmd-it.on')?.scrollIntoView({ block: 'nearest' });
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (hits.length) {
        sel = (sel - 1 + hits.length) % hits.length;
        draw();
        res.querySelector('.cmd-it.on')?.scrollIntoView({ block: 'nearest' });
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      go(sel);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      d.close();
    }
  };
  res.onclick = (e) => {
    const b = e.target.closest('.cmd-it');
    if (b) go(+b.dataset.ci);
  };
  d.querySelector('.cmd-cats').onclick = (e) => {
    const b = e.target.closest('[data-cc]');
    if (!b) return;
    cat = b.dataset.cc;
    d.querySelectorAll('[data-cc]').forEach((x) => x.classList.toggle('on', x === b));
    sel = 0;
    draw();
    inp.focus();
  };
  draw();
  if (!d.open) d.showModal();
  inp.focus();
}
document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    cmdOpen();
  } else if (
    e.key === '/' &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.altKey &&
    !/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '') &&
    !$('#dlg').open
  ) {
    e.preventDefault();
    cmdOpen();
  } else if (
    e.key === 'c' &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.altKey &&
    !/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '') &&
    !$('#dlg').open
  ) {
    e.preventDefault();
    edit('', '', ME || '');
  }
});

/* ---- B2: Kanban Board view with drag-and-drop ---- */
function setTaskView(v) {
  TASK_VIEW = v === 'board' ? 'board' : 'table';
  try {
    localStorage.setItem('ukec_task_view', TASK_VIEW);
  } catch (e) {}
  render();
}
function taskViewToggle() {
  return segBar(
    [
      { text: 'Table', active: TASK_VIEW === 'table', onclick: "setTaskView('table')" },
      { text: 'Board', active: TASK_VIEW === 'board', onclick: "setTaskView('board')" },
    ],
    'Task view',
  );
}
function taskViewRender(list, full, own_, empty, doneList) {
  if (TASK_VIEW !== 'board') return ttable(list, full, own_, empty);
  return kbBoard(list, full, doneList || []);
}
function kbBoard(list, full, doneList) {
  // Include live tasks plus Pending QC tasks belonging to the same scope, and recent completed items.
  const cols = ST.map((st) => {
    let items = [];
    if (st === 'Completed') {
      items = (doneList || [])
        .slice()
        .sort((a, b) => (b.doneAt || b.upd || '').localeCompare(a.doneAt || a.upd || ''))
        .slice(0, 6);
    } else if (st === 'Pending QC') {
      const ids = new Set(list.map((t) => t.id));
      items = S.tasks.filter(
        (t) =>
          pendQC(t) &&
          (ids.has(t.id) ||
            (full
              ? !DASH_MINE || !ME || t.o.includes(ME) || t.s.includes(ME)
              : list.length
                ? t.i === list[0].i
                : false)),
      );
    } else {
      items = urgSort(list.filter((t) => t.st === st));
    }
    const cards = items
      .map((t) => {
        const { c, ic } = ci(t.i),
          ov = over(t),
          dl = shortDue(t),
          ws = wsub(t);
        return `<div class="kb-c${ov ? ' ov' : ''}${done(t) ? ' dn' : ''}" draggable="true" data-kb-id="${esc(t.id)}" onclick="viewItem('${esc(t.id)}')">
          <div class="kb-ct">${esc(t.n)}</div>
          ${full && t.i ? `<div class="kb-ci" style="--c:${c}">${ic}<span>${esc(ini(t.i).n)}</span></div>` : ''}
          ${ws}
          <div class="kb-ft">
            <span class="kb-av">${t.o.length ? t.o.slice(0, 2).map(av).join('') : '<span class="mut sm">Unassigned</span>'}</span>
            <span class="kb-meta">${t.p === 'High' ? '<span class="tpri hi">High</span>' : ''}${dl ? `<span class="sm${ov ? ' redt' : ' mut'}">${dl}</span>` : ''}</span>
          </div>
        </div>`;
      })
      .join('');
    return `<div class="kb-col" data-kb-st="${esc(st)}"><div class="kb-ch"><span class="dst d-${sc(st)}">${esc(st)}</span><span class="sec-n">${st === 'Completed' ? (doneList || []).length : items.length}</span></div><div class="kb-list">${cards || `<div class="kb-em mut sm">${st === 'Completed' ? 'Drop here to complete' : 'Empty'}</div>`}</div></div>`;
  }).join('');
  return `<div class="kb">${cols}</div>`;
}
function kbDragInit() {
  const kb = $('main .kb');
  if (!kb || kb.dataset.drag) return;
  kb.dataset.drag = '1';
  let dragId = '';
  kb.addEventListener('dragstart', (e) => {
    const card = e.target.closest('.kb-c[data-kb-id]');
    if (!card) return;
    dragId = card.dataset.kbId;
    card.classList.add('dragging');
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', dragId);
    }
  });
  kb.addEventListener('dragend', () => {
    dragId = '';
    kb.querySelectorAll('.dragging,.drop-over').forEach((el) => el.classList.remove('dragging', 'drop-over'));
  });
  kb.addEventListener('dragover', (e) => {
    const col = e.target.closest('.kb-col[data-kb-st]');
    if (!col || !dragId) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    kb.querySelectorAll('.drop-over').forEach((el) => {
      if (el !== col) el.classList.remove('drop-over');
    });
    col.classList.add('drop-over');
  });
  kb.addEventListener('dragleave', (e) => {
    const col = e.target.closest('.kb-col[data-kb-st]');
    if (col && !col.contains(e.relatedTarget)) col.classList.remove('drop-over');
  });
  kb.addEventListener('drop', (e) => {
    const col = e.target.closest('.kb-col[data-kb-st]');
    if (!col) return;
    e.preventDefault();
    col.classList.remove('drop-over');
    const id = dragId || (e.dataTransfer && e.dataTransfer.getData('text/plain')) || '';
    dragId = '';
    const nv = col.dataset.kbSt,
      t = S.tasks.find((x) => x.id === id);
    if (!t || !nv || t.st === nv) return;
    applyTaskStatus(t, nv, {
      logMsg: 'moved “' + t.n + '” to ' + nv,
      toastMsg: nv === 'Completed' ? 'Marked completed: ' + t.n : 'Moved to ' + nv,
    });
  });
}

/* ---- B1: Live Activity Feed Drawer ---- */
function actUnread() {
  let seen = '';
  try {
    seen = localStorage.getItem('ukec_log_seen') || '';
  } catch (e) {}
  if (!seen) return Math.min((S.log || []).length, 99);
  return (S.log || []).filter((x) => String(x.t || '') > seen && (!ME || x.who !== ME)).length;
}
function activityOpen() {
  try {
    localStorage.setItem('ukec_log_seen', new Date().toISOString());
  } catch (e) {}
  const d = $('#dlg');
  d.classList.add('drawer');
  const whoOpts = [...new Set((S.log || []).map((x) => x.who).filter(Boolean))].sort();
  d.innerHTML = `<div class="drw-h"><h3 style="margin:0">Recent Activity</h3><button type="button" class="g" id="act_x" data-ic="close" aria-label="Close" title="Close">${I('<path d="M18 6L6 18M6 6l12 12"/>')}</button></div>
    <div class="drw-f"><input type="search" id="act_q" placeholder="Filter activity…" aria-label="Filter activity"><select id="act_w" aria-label="Filter by person"><option value="">Everyone</option>${whoOpts.map((w) => `<option>${esc(w)}</option>`).join('')}</select></div>
    <div class="drw-b" id="act_b"></div>`;
  const draw = () => {
    const q = ($('#act_q').value || '').trim().toLowerCase(),
      w = $('#act_w').value,
      items = (S.log || [])
        .filter((x) => (!w || x.who === w) && (!q || ((x.who || '') + ' ' + (x.text || '')).toLowerCase().includes(q)))
        .slice()
        .sort((a, b) => String(b.t || '').localeCompare(String(a.t || '')))
        .slice(0, 80);
    if (!items.length) {
      $('#act_b').innerHTML = '<div class="empty">No activity logged yet.</div>';
      return;
    }
    const groups = new Map();
    items.forEach((x) => {
      const day = String(x.t || '').slice(0, 10) || 'Earlier';
      if (!groups.has(day)) groups.set(day, []);
      groups.get(day).push(x);
    });
    $('#act_b').innerHTML = [...groups.entries()]
      .map(([day, list]) => {
        const lbl = day === TODAY ? 'Today' : day.length === 10 ? fdate(day) : day;
        return `<div class="drw-g"><div class="drw-d">${esc(lbl)}</div>${list
          .map((x) => {
            const tm = String(x.t || '').slice(11, 16),
              hasTask = x.tid && S.tasks.some((t) => t.id === x.tid);
            return `<div class="drw-i${hasTask ? ' click' : ''}"${hasTask ? ` onclick="$('#dlg').close();viewItem('${esc(x.tid)}')"` : ''}>${PPL_SET.has(x.who) ? av(x.who) : `<span class="av av0">${esc((x.who || '?')[0])}</span>`}<div class="drw-m"><b>${esc(x.who || 'Someone')}</b> ${esc(x.text || '')}${tm ? `<div class="mut sm">${tm}</div>` : ''}</div></div>`;
          })
          .join('')}</div>`;
      })
      .join('');
  };
  $('#act_q').oninput = draw;
  $('#act_w').onchange = draw;
  $('#act_x').onclick = () => d.close();
  d.addEventListener(
    'close',
    () => {
      d.classList.remove('drawer');
      const dot = $('main .act-dot');
      if (dot) dot.remove();
    },
    { once: true },
  );
  draw();
  if (!d.open) d.showModal();
}

/* ---- B4: Weekly Update Digest Generator (WhatsApp / Markdown) ---- */
function buildWeeklyText(fmt) {
  const b = (s) => (fmt === 'md' ? `**${s}**` : `*${s}*`),
    h = (s) => (fmt === 'md' ? `### ${s}` : `*${s}*`),
    addDays = (n) => new Date(TODAY_MS + n * 864e5).toISOString().slice(0, 10),
    weekAgo = addDays(-7),
    weekAhead = addDays(7),
    done7 = S.tasks.filter((t) => done(t) && (t.doneAt || t.upd || '') >= weekAgo),
    due7 = urgSort(
      S.tasks.filter((t) => live(t) && !over(t) && dueOf(t) && dueOf(t) >= TODAY && dueOf(t) <= weekAhead),
    ),
    late = urgSort(S.tasks.filter((t) => live(t) && (over(t) || t.st === 'Blocked'))),
    inQc = S.tasks.filter(waiting),
    spDue = spItems('').filter((x) => x.due && x.due <= weekAhead),
    av7 = (S.avail || []).filter((e) => e.av !== 'Available' && e.start <= weekAhead && (e.end || e.start) >= TODAY),
    totPct = S.tasks.length ? Math.round((100 * S.tasks.filter(done).length) / S.tasks.length) : 0;
  const lines = [
    `${b('UKECareers Weekly Update')} (${fdate(TODAY)})`,
    `Overall progress: ${totPct}% (${S.tasks.filter(done).length}/${S.tasks.length} tasks done)`,
    '',
    `${h(`Completed (last 7 days) — ${done7.length}`)}`,
    ...(done7.length
      ? done7.slice(0, 12).map((t) => `• ${t.n}${t.o.length ? ` (${t.o.join(', ')})` : ''}`)
      : ['• None logged']),
    '',
    `${h(`Due this week — ${due7.length + spDue.length}`)}`,
    ...(due7.length || spDue.length
      ? [
          ...due7.slice(0, 12).map((t) => `• ${t.n} — ${sdate(dueOf(t))}${t.o.length ? ` (${t.o.join(', ')})` : ''}`),
          ...spDue.map(
            (x) => `• [Sponsor] ${x.s.n}: ${x.n} — ${sdate(x.due)}${x.who.length ? ` (${x.who.join(', ')})` : ''}`,
          ),
        ]
      : ['• Nothing due in the next 7 days']),
    '',
    `${h(`Overdue / Blocked — ${late.length}`)}`,
    ...(late.length
      ? late
          .slice(0, 10)
          .map(
            (t) =>
              `• ${t.n} — ${t.st === 'Blocked' ? 'Blocked' : -days(dueOf(t)) + 'd overdue'}${t.o.length ? ` (${t.o.join(', ')})` : ''}`,
          )
      : ['• None']),
  ];
  if (inQc.length) {
    lines.push(
      '',
      `${h(`Waiting in QC — ${inQc.length}`)}`,
      ...inQc.slice(0, 8).map((t) => {
        const at = qcSince(t) || t.qcAt || t.upd,
          age = at ? -days(at) : 0;
        return `• ${t.n}${age > QC_DAYS ? ` (${age}d in QC!)` : ''}`;
      }),
    );
  }
  if (av7.length) {
    lines.push(
      '',
      `${h('Team availability (next 7 days)')}`,
      ...av7.map(
        (e) =>
          `• ${e.who}: ${e.av} (${e.type === 'Others' && e.oth ? e.oth : e.type}, ${sdate(e.start)}${e.end && e.end !== e.start ? '–' + sdate(e.end) : ''})`,
      ),
    );
  }
  return lines.join('\n');
}
function weeklyDigest() {
  const d = $('#dlg');
  let fmt = 'wa';
  d.innerHTML = `<div class="dlg-h"><h3>Weekly Update Digest</h3>${segBar(
    [
      { text: 'WhatsApp', active: true, attrs: 'data-df="wa"' },
      { text: 'Markdown', active: false, attrs: 'data-df="md"' },
    ],
    'Digest format',
  )}</div>
    <p class="mut sm dlg-sub">Ready to paste into your committee chat. Edit below if needed before copying.</p>
    <textarea id="wd_txt" rows="14" class="wd-ta" aria-label="Weekly update text"></textarea>
    <div class="frow"><button type="button" class="p" id="wd_cp">Copy to clipboard</button><button type="button" class="g" id="wd_x">Close</button></div>`;
  const ta = $('#wd_txt');
  ta.value = buildWeeklyText(fmt);
  d.querySelectorAll('[data-df]').forEach((b) => {
    b.onclick = () => {
      fmt = b.dataset.df;
      d.querySelectorAll('[data-df]').forEach((x) => {
        x.classList.toggle('on', x === b);
        x.setAttribute('aria-pressed', String(x === b));
      });
      ta.value = buildWeeklyText(fmt);
    };
  });
  $('#wd_cp').onclick = () => copyText(ta.value, 'Weekly update copied!', 'Select the text and copy manually');
  $('#wd_x').onclick = () => d.close();
  d.showModal();
}
