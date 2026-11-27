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
const COLS = ['tasks', 'sponsors', 'log', 'avail', 'inits', 'profiles', 'gloss', 'links'];
let S = {
    tasks: BAK.tasks,
    sponsors: BAK.sponsors,
    log: [],
    avail: [],
    inits: [],
    profiles: BAK.profiles,
    gloss: GLOSS,
  },
  DB = null,
  ME = rn(localStorage.getItem('ukec_me') || '');
try {
  const l = JSON.parse(localStorage.getItem('ukec_state4'));
  if (l && l.tasks) S = { ...S, ...l };
} catch (e) {}
if (!S.sponsors || !S.sponsors.some((x) => x.eng)) S.sponsors = BAK.sponsors;
S.gloss = S.gloss || GLOSS;
S.avail = S.avail || [];
S.links = S.links || [];
S.inits = S.inits || [];
S.profiles = S.profiles || [];
COLS.forEach((k) => (S[k] = rn(S[k])));
S.tasks = mgT(S.tasks).list;
S.sponsors = S.sponsors.map(mgS);
S.gloss = mgG(S.gloss);
COLS.forEach((k) => (S[k] = S[k].filter((o) => !GONE.has(k + ':' + o.id))));
const applyInits = () =>
  S.inits.forEach((o) => {
    const i = INITS.find((x) => x.id === o.id);
    if (i) Object.assign(i, o);
    else INITS.push({ lead: [], xs: [], ctx: '', ...o });
  });
const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const mirror = () => {
    try {
      localStorage.setItem('ukec_state4', JSON.stringify(S));
    } catch (e) {}
  },
  CN = (k) => (k === 'sponsors' ? 'sponsors3' : k);
function save(k, o) {
  if (GONE.delete(k + ':' + o.id)) goneSave();
  const a = S[k],
    ix = a.findIndex((x) => x.id === o.id);
  ix < 0 ? a.push(o) : (a[ix] = o);
  mirror();
  DB &&
    DB.collection(CN(k))
      .doc(o.id)
      .set(o)
      .catch(() => say('Could not save to the shared database'));
}
function del(k, id) {
  GONE.add(k + ':' + id);
  goneSave();
  S[k] = S[k].filter((x) => x.id !== id);
  mirror();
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
    render();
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
          S[k] = fx;
          if (k === 'inits') applyInits();
          mirror();
        }
        render();
      },
      () => {},
    );
  });
}
/* ---- helpers ---- */
const ini = (id) => INITS.concat(OPS).find((x) => x.id === id) || { n: id, lead: [], tl: '' },
  UNT = '<span class="tag un">' + UN + '</span>';
const pjoin = (v) => esc(ppl(v).join(', ')),
  elbl = (e) => (e.i ? ini(e.i).n : e.k);
// QC and external waits: the task is with someone else, so its own deadline is paused.
const qcOn = (t) => (t.links || []).filter((l) => l.qc && l.qc.on),
  inQC = (t) => qcOn(t).some((l) => l.qc.st === QCS[0]),
  qcFix = (t) => !inQC(t) && qcOn(t).some((l) => l.qc.st === QCS[1]),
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
  over = (t) => !done(t) && !waiting(t) && dueOf(t) && dueOf(t) < TODAY,
  days = (d) => Math.round((new Date(d) - new Date(TODAY)) / 864e5),
  soon = (t) => !done(t) && !waiting(t) && dueOf(t) && dueOf(t) >= TODAY && days(dueOf(t)) <= 7;
const pct = (l) => (l.length ? Math.round((100 * l.filter(done).length) / l.length) : 0),
  tasksOf = (id) => S.tasks.filter((t) => t.i === id);
const gr = (t) => (done(t) ? 3 : over(t) ? 0 : dkey(t) !== '9999-z' ? 1 : 2),
  pw = { High: 0, Medium: 1, Low: 2 },
  urg = (a, b) =>
    gr(a) - gr(b) ||
    dkey(a).localeCompare(dkey(b)) ||
    pw[a.p] - pw[b.p] ||
    INITS.findIndex((i) => i.id === a.i) - INITS.findIndex((i) => i.id === b.i);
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
  const l = tasksOf(id)
    .filter((t) => !done(t))
    .sort(urg)[0];
  return l ? l.n + ' (' + (l.due || l.when || 'TBC') + ')' : 'All tasks completed';
};
const fdate = (d) =>
  d ? new Date(d + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
function stats(l) {
  return { n: l.length, d: l.filter(done).length, o: l.filter(over).length, out: l.filter((t) => !done(t)).length };
}
function say(m) {
  const d = $('#dlg');
  if (d.open) {
    let e = $('#dmsg');
    if (!e) {
      e = document.createElement('div');
      e.id = 'dmsg';
      e.className = 'tag bad w';
      d.prepend(e);
    }
    e.textContent = m;
  } else {
    const t = $('#toast');
    t.textContent = m;
    t.style.display = 'block';
    clearTimeout(window._tt);
    window._tt = setTimeout(() => (t.style.display = 'none'), 4500);
  }
}
function ask(m, fn) {
  const d = $('#dlg');
  d.innerHTML = `<h3 style="margin-top:0">${esc(m)}</h3><div class="frow"><button class="p" id="a_ok">Yes, continue</button><button class="g" id="a_no" style="margin-left:auto">Cancel</button></div>`;
  $('#a_ok').onclick = () => {
    d.close();
    fn();
    render();
  };
  $('#a_no').onclick = () => d.close();
  if (!d.open) d.showModal();
}
const pf = (n) => {
  const p = S.profiles.find((x) => x.id === n),
    d = DEFPROF.find((x) => x.id === n);
  return p && (p.v >= 2 || !d) ? p : d || p;
};
const av = (n) => {
  const p = pf(n);
  return `<span class="av">${p ? `<img alt="" src="${p.img}">` : esc(n[0])}</span>`;
};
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
  d.innerHTML = `<h3 style="margin-top:0">Crop photo: ${esc(n)}</h3><div class="crp"><canvas id="cv" width="${D}" height="${D}"></canvas><input id="cz" type="range" min="1" max="6" step="0.01" value="1" aria-label="Zoom"><div class="mut sm" style="text-align:center">Drag to move, scroll or slide to zoom.<br>Fit the head and shoulders inside the circle, with a little space above the head.</div></div><div class="frow"><button class="p" id="c_ok">Save photo</button><button class="g" id="c_re">Reset</button><button class="g" id="c_no" style="margin-left:auto">Cancel</button></div>`;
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
  ICO = Array.from({ length: 14 }, (_, k) => I(ICP[k % 6])),
  ICL = Array.from({ length: 14 }, (_, k) => 'var(--in' + (k % 7) + ')');
const ci = (id) => {
  const k = INITS.findIndex((i) => i.id === id);
  return k < 0
    ? { c: 'var(--color-muted)', ic: I('<circle cx="12" cy="12" r="3"/>') }
    : { c: ICL[k % ICL.length], ic: ICO[k % ICO.length] };
};
const CTH = { Ronan: 'Banking & Finance', Alisha: 'Legal & Consulting', Jonathan: 'Engineering & Technology (STEM)' },
  lbl = (i, n) => (i.id === 'COMP' && CTH[n] ? i.n + ' – ' + CTH[n] : i.n);
// Bars and rings without an initiative colour show how far along they are: red, amber, green.
const pcol = (p) => (p >= 67 ? 'var(--sage-ink)' : p >= 34 ? 'var(--butter-ink)' : 'var(--rose-ink)');
const ring = (p, c) => `<div class="ring" style="--p:${p};--c:${c || pcol(p)}"><b>${p}%</b></div>`,
  bar = (p, c) => `<div class="bar" style="--c:${c || pcol(p)}"><i style="width:${p}%"></i></div>`;
const ichip = (id) => {
  const { c, ic } = ci(id);
  return `<span class="tag w" style="background:color-mix(in oklab,${c} 14%,transparent);color:${c}">${ic} ${esc(ini(id).n)}</span>`;
};
const tcls = (t) => 'tr' + TIERS.indexOf(t),
  spo = (i) => S.sponsors.filter((x) => (x.eng || []).some((e) => e.i === i.id && e.st !== 'Not proceeding')),
  EXTRA = { FIN: ['MACFIS', 'Prima Ekuiti', 'Kancil Capital'], BMS: ['BMS'] };
INITS.forEach((i) => {
  i.xs = EXTRA[i.id] || [];
  i.ctx = CTX[i.id] || '';
});
applyInits();
// Supporting = people named on the initiative, plus anyone on its tasks (kept live, not frozen on edit).
const supOf = (i) =>
  [...new Set([...(i.sup || []), ...tasksOf(i.id).flatMap((t) => [...t.o, ...t.s])])].filter(
    (n) => PPL.some((p) => p[0] === n) && !i.lead.includes(n),
  );
const hl = (n) => '#me/' + encodeURIComponent(n);
const logo = (s) =>
  LOGOS[s.lg]
    ? `<img src="data:image/png;base64,${LOGOS[s.lg]}" alt="${esc(s.n)}">`
    : `<span class="mono">${esc((s.sh || s.n)[0])}</span>`;
/* ---- routing ---- */
const NAV = [
  ['dash', I('<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>'), 'Dashboard'],
  ['inits', I(ICP[0]), 'Initiative Tracker'],
  ['qc', I('<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>'), 'QC Panel'],
  ['spons', I(ICP[1]), 'Sponsor Tracker'],
  ['avail', I(ICP[2]), 'Team Availability'],
  ['gloss', I('<path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2z"/>'), 'Resources'],
  ['me', I('<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>'), 'My Profile'],
];
function render() {
  const [h, a] = (location.hash.slice(1) || 'dash').split('/'),
    arg = decodeURIComponent(a || ''),
    on = h === 'init' ? 'inits' : h === 'sp' ? 'spons' : h;
  $('nav').innerHTML =
    `<div class="brand"><img alt="UKECareers" src="assets/img/ukecareers-logo.png"><small>Operations Tracker 2026/27</small></div>` +
    NAV.map(([id, ic, n]) => {
      const k = id === 'qc' ? S.tasks.filter(waiting).length : 0;
      return `<a class="${on === id ? 'on' : ''}" href="#${id}">${ic} ${n}${k ? `<span class="nbg" title="${k} action item${k === 1 ? '' : 's'} pending QC" aria-label="${k} pending QC">${k}</span>` : ''}</a>`;
    }).join('') +
    `<div class="nb">${DB ? '' : '<span class="nb-db">Local-only mode</span>'}<details class="nbm"><summary>⋯ More</summary><div><button onclick="exp('json')">Export</button><button onclick="exp('csv')">Tasks CSV</button></div></details></div>`;
  const P =
    {
      dash,
      inits,
      init: () => initPage(arg),
      me: () => {
        if (arg && arg !== ME) {
          ME = arg;
          try {
            localStorage.setItem('ukec_me', ME);
          } catch (e) {}
        }
        return mePage(ME || 'Jonathan');
      },
      spons,
      sp: () => spPage(arg),
      avail: availPage,
      gloss: glossPage,
      qc: qcPage,
    }[h] || dash;
  $('main').innerHTML = P();
  bind();
  ttInit();
  secInit();
  window.UKECSync && UKECSync.enhance();
}
document.addEventListener('click', (e) => {
  const g = e.target.closest && e.target.closest('.eng > .row > b.golnk');
  if (g && matchMedia('(hover:hover)').matches) {
    location.hash = g.dataset.go;
    return;
  }
  const r = e.target.closest && e.target.closest('.eng > .row');
  if (r && r.querySelector(':scope > b') && !e.target.closest('button,select,a'))
    r.parentElement.classList.toggle('open');
});
function secInit() {
  let st = {};
  try {
    st = JSON.parse(localStorage.getItem('ukec_sec_hide') || '{}') || {};
  } catch (e) {}
  const pg = location.hash.slice(1) || 'dash';
  $('main')
    .querySelectorAll('.sec')
    .forEach((h) => {
      const b = h.nextElementSibling;
      if (h.closest('.gsec') || !b || b.matches('.sec')) return;
      const t = h.firstElementChild ? h.firstElementChild.firstChild.textContent.trim() : h.textContent.trim(),
        k = pg + '|' + t;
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
      const set = (hid) => {
        b.style.display = hid ? 'none' : '';
        btn.classList.add('ib', 'ibx');
        btn.innerHTML =
          I(hid ? '<path d="M6 9l6 6 6-6"/>' : '<path d="M6 15l6-6 6 6"/>').replace('class="i"', 'class="i ibi"') +
          '<span class="bl">' +
          (hid ? 'Show' : 'Hide') +
          '</span>';
        btn.setAttribute('aria-expanded', String(!hid));
      };
      set(!!st[k]);
      btn.onclick = () => {
        const hid = b.style.display !== 'none';
        set(hid);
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
function bind() {
  document.querySelectorAll('[data-qc]').forEach(
    (e) =>
      (e.onchange = () => {
        const [tid, ix] = e.dataset.qc.split('|'),
          v = e.value;
        v === QCS[1] ? qcNote(tid, +ix) : qcApply(tid, +ix, v);
      }),
  );
  document.querySelectorAll('[data-st]').forEach(
    (e) =>
      (e.onchange = () => {
        const t = S.tasks.find((x) => x.id === e.dataset.st);
        setSt(t, e.value);
        save('tasks', t);
        logIt('set status of “' + t.n + '” to ' + t.st, t.id);
        render();
      }),
  );
  document.querySelectorAll('[data-av]').forEach(
    (e) =>
      (e.onchange = () => {
        AV.who = e.value;
        render();
      }),
  );
}
window.addEventListener('hashchange', () => {
  render();
  window.scrollTo(0, 0);
});
/* ---- dashboard ---- */
const pcard = (n, r) => {
  const l = S.tasks.filter((t) => t.o.includes(n)),
    p = pct(l),
    mine = S.sponsors.filter((x) => ppl(x.lia).includes(n)),
    sp = mine.filter((x) => x.tier !== TIERS[6]),
    ex = mine.length - sp.length,
    is = INITS.filter((i) => i.lead.includes(n));
  return `<div class="pr" data-q=""><div class="pr-who">${av(n)}<div><a class="l" href="${hl(n)}">${esc(n)}</a><div class="mut sm">${esc(r)}</div></div></div>
 <div class="pr-in">${
   is
     .map((i) => {
       const q = pct(tasksOf(i.id)),
         c = ci(i.id).c;
       return `<div class="ir" style="--c:${c}"><span>${ci(i.id).ic}<span>${esc(lbl(i, n))}</span></span><b>${q}%</b></div>${bar(q, c)}`;
     })
     .join('') || '<span class="mut sm">None</span>'
 }</div>
 <div class="pr-sp">${mine.length ? `${sp.map((x) => `<span class="tag ${tcls(x.tier)}">${esc(x.n)}</span>`).join('')}${ex ? `<span class="tag">+${ex} potential sponsors</span>` : ''}` : '<span class="mut sm">None</span>'}</div>
 <div class="pr-p"><div class="row"><div style="flex:1">${bar(p)}</div><b>${p}%</b></div></div></div>`;
};
const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 },
  p2 = (n) => String(n).padStart(2, '0');
// An exact date in a free-text timing note ("Wed, 18 Nov 2026", "QC ready 20 Nov"), else ''. Last date wins.
function pday(w) {
  const re =
    /\b(\d{1,2})\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b(?:\s+(\d{4}))?/gi;
  let m,
    L = null;
  while ((m = re.exec(w || ''))) L = m;
  if (!L || +L[1] < 1 || +L[1] > 31) return '';
  const mo = MON[L[2].slice(0, 3).toLowerCase()];
  return (L[3] || (mo >= 6 ? '2026' : '2027')) + '-' + p2(mo + 1) + '-' + p2(+L[1]);
}
// Approximate deadlines: Early = last day of week 1 (7th), Mid = middle day, Late = first day of the last week.
const APX = ['Early', 'Mid', 'Late'],
  apxDay = (k, ym) => {
    const [y, m] = ym.split('-').map(Number),
      n = new Date(y, m, 0).getDate();
    return ym + '-' + p2(k === 'Early' ? 7 : k === 'Mid' ? Math.ceil(n / 2) : n - 6);
  },
  apxOf = (w) => {
    const m = /^(Early|Mid|Late) ([A-Z][a-z]{2}) (\d{4})$/.exec(w || '');
    return m ? { k: m[1], ym: m[3] + '-' + p2(MON[m[2].toLowerCase()] + 1) } : null;
  },
  apxLabel = (k, ym) =>
    k +
    ' ' +
    new Date(ym + '-01T00:00').toLocaleDateString('en-GB', { month: 'short' }).slice(0, 3) +
    ' ' +
    ym.slice(0, 4);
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
  if (/biweekly|ongoing|throughout/i.test(w)) return '9999-z';
  const re =
    /(?:(\d{1,2})\s+)?\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b(?:\s+(\d{4}))?/gi;
  let m,
    L = null,
    Y = null,
    c = 0;
  while ((m = re.exec(w))) {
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
  setSt(t, 'Completed');
  save('tasks', t);
  logIt('completed “' + t.n + '”', t.id);
  say('Marked completed: ' + t.n);
  render();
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
  return `<div class="wrap tt"><table><tr><th>Sponsor</th><th>Item</th><th>Responsible</th><th>Due</th><th>Status</th></tr>${
    l
      .map(
        (x) =>
          `<tr class="click" onclick="location.hash='sp/${x.s.id}'" data-q="${esc([x.s.n, x.n, x.k, x.who.join(' ')].join(' ').toLowerCase())}"><td><b>${esc(x.s.n)}</b></td><td><span class="tag">${x.k}</span> ${esc(x.n)}</td><td>${esc(x.who.join(', ')) || '—'}</td><td class="${fc(x.due)}">${fdate(x.due)}${x.due && x.due < TODAY ? ' <span class="tag bad">Overdue</span>' : ''}</td><td>${
            x.k === 'Follow-up'
              ? `<label class="row sm" onclick="event.stopPropagation()"><input type="checkbox" onchange="flDone('${x.s.id}','${x.id}',this.checked)"> Done</label>`
              : esc(x.st)
          }</td></tr>`,
      )
      .join('') || '<tr class="tnone"><td colspan=5 class="mut">Nothing open.</td></tr>'
  }</table></div>`;
}
function dash() {
  const out = S.tasks.filter((t) => !done(t)).sort(urg),
    nqc = out.filter(waiting).length,
    spw = spItems('').filter((x) => x.due && days(x.due) <= 7);
  return `<section class="welcome"><div><h1>Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 18 ? 'afternoon' : 'evening'}${ME ? ', ' + esc(ME) : ''}!</h1></div></section><div class="tiles"><div class="tl"><b>${pct(S.tasks)}%</b><span>Overall progress</span></div><div class="tl"><b>${S.tasks.filter(done).length}</b><span>Completed</span></div><div class="tl"><b>${S.tasks.filter(soon).length}</b><span>Due this week</span></div><div class="tl${S.tasks.some(over) ? ' late' : ''}"><b>${S.tasks.filter(over).length}</b><span>Overdue${nqc ? ` · ${nqc} paused in QC` : ''}</span></div></div><div class="sec" style="align-items:center"><span>Action Items <span class="sec-n">${out.filter(live).length}</span></span><span class="row" style="gap:8px"><button class="g" onclick="viewLogs('')">Show completed</button><button class="p" onclick="edit('','','')">+ Add item</button></span></div><div class="card np">${ttable(out.filter(live), 1, 1, 'Nothing outstanding.')}</div>${
    spw.length
      ? `<div class="sec" style="align-items:center"><span>Sponsor follow-ups due this week <span class="sec-n">${spw.length}</span></span></div><div class="card np">${spTable(spw)}</div>`
      : ''
  }  <div class="sec" style="align-items:center"><span>Team Progress <span class="sec-n">${PPL.length}</span></span></div><div class="team"><div class="pr pr-h" aria-hidden="true"><span>Person</span><span>Initiatives led</span><span>Sponsors</span><span>Their tasks done</span></div><div class="tt">${PPL.map(([n, r]) => pcard(n, r)).join('')}</div></div>`;
}
/* ---- initiatives ---- */
// Initiative table row: name + sponsors, team avatars (supporting faded), progress, next step, status dot.
const icard = (i) => {
  const t = tasksOf(i.id),
    { c, ic } = ci(i.id),
    st = istat(i.id),
    nx = t.filter((x) => !done(x)).sort(urg)[0],
    no = t.filter(over).length,
    sp = [
      ...new Set(
        spo(i)
          .map((x) => x.n)
          .concat(i.xs || []),
      ),
    ],
    sps = sp.slice(0, 3).join(' · ') + (sp.length > 3 ? ` +${sp.length - 3}` : '');
  return `<a class="itr" style="--c:${c}" href="#init/${i.id}"><span class="ico">${ic}</span><span class="itn"><b>${esc(i.n)}</b>${sp.length ? `<small>${esc(sps)}</small>` : ''}</span><span class="avs">${i.lead.map(av).join('')}${supOf(i)
    .map((n) => av(n).replace('class="av"', 'class="av sup"'))
    .join('')}</span><span class="itp">${bar(pct(t), c)}<b>${t.filter(done).length}/${t.length}</b></span><span class="itx">${
    nx ? `<span>${esc(nx.n)}</span><small${over(nx) ? ' class="late"' : ''}>${esc(nx.due ? sdate(nx.due) : nx.when || 'TBC')}${no ? ` · ${no} overdue` : ''}</small>` : '<span class="mut">All tasks completed</span>'
  }</span><span class="dst d-${sc(st)}">${st}</span></a>`;
};
// At-risk initiatives first, finished ones last.
const IRANK = { 'At Risk': 0, 'In Progress': 1, 'Not Started': 2, Completed: 3 };
const inits = () =>
  `<div class="hd"><h2>Initiative Tracker</h2><button class="p" onclick="initForm()">+ Add initiative</button></div><div class="card np itb"><div class="itr ith" aria-hidden="true"><span></span><span>Initiative</span><span>Team</span><span>Progress</span><span>Next step</span><span>Status</span></div>${INITS.slice()
    .sort((a, b) => IRANK[istat(a.id)] - IRANK[istat(b.id)])
    .map(icard)
    .join('')}</div>`;
function initPage(id) {
  const i = ini(id),
    l = tasksOf(id),
    p = pct(l),
    { c, ic } = ci(id),
    s = istat(id),
    sup = supOf(i),
    sps = spo(i);
  return `<a class="l back" href="#inits">${I('<path d="M15 18l-6-6 6-6"/>')}Initiative Tracker</a><div class="ban" style="--c:${c}"><span class="ico big">${ic}</span><div style="flex:1"><h2>${esc(i.n)}</h2><button class="tag ebm" aria-label="Edit initiative" title="Edit initiative" onclick="initForm('${id}')">${I('<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>')} Edit</button><span class="tag w ${sc(s)}">${s}</span></div><div class="row" style="flex-direction:column">${ring(p, c)}<button class="ebd" onclick="initForm('${id}')">Edit initiative</button></div></div>
 <div class="grid g2"><div class="card"><h3 style="margin-top:0">Purpose & objectives</h3><p>${esc(i.pur)}</p><h3>Expected outcomes</h3><p>${esc(i.out)}</p><h3>Timeline</h3><p>${esc(i.tl)}</p>${i.ctx ? `<h3>Latest update</h3><p>${esc(i.ctx)}</p>` : ''}</div>
 <div class="card"><h3 style="margin-top:0">Team</h3><p><b>PIC:</b> ${i.lead.length ? i.lead.map((n) => `<a class="l" href="${hl(n)}">${esc(n)}</a>`).join(', ') : UNT}</p>${sup.length ? `<p><b>Supporting:</b> ${esc(sup.join(', '))}</p>` : ''}<h3>Sponsors & partners</h3><div>${sps.map((x) => `<a class="tag ${tcls(x.tier)}" href="#sp/${x.id}">${esc(x.n)}</a>`).join('')}${(
   i.xs || []
 )
   .filter((x) => !sps.some((s) => s.n === x))
   .map((x) => `<span class="tag">${esc(x)}</span>`)
   .join('')}${sps.length || (i.xs || []).length ? '' : '—'}</div></div></div>
 <div class="sec" style="align-items:center"><span>Action Items <span class="sec-n">${l.filter(live).length}</span></span><span class="row" style="gap:8px"><button class="g" onclick="viewLogs('','${id}')">Show completed</button><button class="p" onclick="edit('','${id}')">+ Add item</button></span></div><div class="card np">${ttable(
   l.filter(live),
   0,
   true,
   l.length ? 'All tasks completed.' : 'No tasks yet.',
 )}</div>`;
}
// Task row: title with initiative/priority underneath, owner avatars, short deadline, status, actions on hover.
const sdate = (d) =>
  new Date(d + 'T00:00').toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(Math.abs(days(d)) > 300 ? { year: 'numeric' } : {}),
  });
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
    meta = [
      full ? `<span class="tini" style="--c:${c}">${ic}<span>${esc(ini(t.i).n)}</span></span>` : '',
      t.p === 'Medium' ? '' : `<span class="tpri ${t.p === 'High' ? 'hi' : ''}">${t.p} priority</span>`,
    ].filter(Boolean);
  return `<tr class="click ${over(t) ? 'ov' : ''} ${done(t) ? 'dn' : ''}" data-q="${esc([t.n, t.note, t.d, t.o.join(' '), t.i, ini(t.i).n, t.st, t.p].join(' ').toLowerCase())}" data-fs="${esc(t.st)}" data-fp="${esc(t.p)}" data-fo="${esc('|' + t.o.join('|') + '|')}" data-fi="${esc(t.i)}" onclick="viewItem('${t.id}')"><td><div class="tnm" title="${esc(t.n)}">${esc(t.n)}</div>${meta.length ? `<div class="tmeta">${meta.join('')}</div>` : ''}</td><td>${towner(t)}</td><td class="tdue ${over(t) ? 'redt' : ''}">${apxOf(t.when) ? esc(t.when.replace(/ \d{4}$/, '')) : t.due ? sdate(t.due) : esc(t.when || 'TBC')}${wsub(t)}</td><td><select class="ss ${sc(t.st)}" data-st="${t.id}" onclick="event.stopPropagation()">${ST.map((x) => `<option ${x === t.st ? 'selected' : ''}>${x}</option>`).join('')}</select></td><td class="tact"><button onclick="event.stopPropagation();edit('${t.id}')">Edit</button> <button class="g bad" onclick="event.stopPropagation();ask('Delete this task?',()=>del('tasks','${t.id}'))">Delete</button></td></tr>`;
};
const tfbar = (l, ini_, own_) => {
  const opt = (a, all) =>
      `<option value="">${all}</option>` + a.map((x) => `<option value="${esc(x)}">${esc(x)}</option>`).join(''),
    own = [...new Set(l.flatMap((t) => t.o))].sort(),
    ins = [...new Set(l.map((t) => t.i))];
  return `<div class="tfb"><input type="search" class="tq" placeholder="Search tasks…" aria-label="Search tasks"><select class="tf" data-k="fs" aria-label="Filter by status">${opt(ST, 'All statuses')}</select><select class="tf" data-k="fp" aria-label="Filter by priority">${opt(['High', 'Medium', 'Low'], 'All priorities')}</select>${ini_ ? `<select class="tf" data-k="fi" aria-label="Filter by initiative">${opt(ins, 'All initiatives')}</select>` : ''}${own_ ? `<select class="tf" data-k="fo" aria-label="Filter by assignee">${opt(own, 'All assignees')}</select>` : ''}<label class="tf-od"><input type="checkbox" class="tod"> Overdue only</label><span class="mut sm tcnt"></span></div>`;
};
const ttable = (l, full, own_ = !full, empty = 'No tasks yet.') => {
  // Short lists skip search and filters: you can see every row anyway.
  return (
    (l.length >= 8 ? tfbar(l, full, own_) : '') +
    `<div class="wrap tt tk"><table><tr><th>Task</th><th>Assigned</th><th>Deadline</th><th>Status</th><th></th></tr>${
      l
        .slice()
        .sort(urg)
        .map((t) => trow(t, full))
        .join('') || `<tr class="tnone"><td colspan=5 class="mut">${empty}</td></tr>`
    }<tr class="tnone tmiss" hidden><td colspan=5 class="mut">No tasks match your filters.</td></tr></table></div>`
  );
};
function ttFilter(box) {
  const q = (box.querySelector('.tq') ? box.querySelector('.tq').value : '').trim().toLowerCase(),
    f = {};
  box.querySelectorAll('select.tf').forEach((e) => {
    if (e.value) f[e.dataset.k] = e.value;
  });
  const od = !!(box.querySelector('.tod') && box.querySelector('.tod').checked);
  let n = 0,
    tot = 0;
  box.querySelectorAll('[data-q]').forEach((r) => {
    tot++;
    const ok =
      (!q || r.dataset.q.includes(q)) &&
      Object.keys(f).every((k) => (k === 'fo' ? r.dataset.fo.includes('|' + f.fo + '|') : r.dataset[k] === f[k])) &&
      (!od || r.classList.contains('ov'));
    r.hidden = !ok;
    if (ok) n++;
  });
  const m = box.querySelector('.tmiss');
  if (m) m.hidden = !(tot && !n);
  box.querySelector('.tcnt').textContent = n < tot ? `${n} of ${tot}` : '';
  ttFit(box);
}
// Long lists show their first TT_N rows and a "Show all" button instead of scrolling inside the page.
const TT_N = 10,
  TT_ALL = new Set();
function ttFit(box) {
  const w = box.querySelector('.tt');
  if (!w) return;
  const all = (location.hash || '#dash') + '|' + [...$('main').querySelectorAll('.tt')].indexOf(w),
    rs = [...w.querySelectorAll('[data-q]')].filter((r) => !r.hidden),
    open = TT_ALL.has(all);
  w.querySelectorAll('.tcut').forEach((r) => r.classList.remove('tcut'));
  if (!open) rs.slice(TT_N).forEach((r) => r.classList.add('tcut'));
  let b = w.nextElementSibling && w.nextElementSibling.classList.contains('tmore') ? w.nextElementSibling : null;
  if (rs.length <= TT_N) return b && b.remove();
  if (!b) {
    b = document.createElement('button');
    b.type = 'button';
    b.className = 'g tmore';
    w.after(b);
  }
  b.textContent = open ? 'Show fewer' : `Show all ${rs.length}`;
  b.onclick = () => {
    open ? TT_ALL.delete(all) : TT_ALL.add(all);
    ttFit(box);
  };
}
function gdRun(card) {
  const q = card.querySelector('.tq').value.trim().toLowerCase(),
    role = card.querySelector('select.tf').value;
  let n = 0,
    tot = 0;
  card.querySelectorAll('.gsec').forEach((sec) => {
    const rs = [...sec.querySelectorAll('[data-q]')];
    let v = 0;
    rs.forEach((r) => {
      const ok = !q || r.dataset.q.includes(q);
      r.hidden = !ok;
      if (ok) v++;
    });
    const show = (!role || sec.dataset.g === role) && (!q || v > 0);
    sec.hidden = !show;
    if (q || role) sec.open = show; // groups start collapsed; searching opens the matches
    if (show) {
      n += v;
      ttFit(sec);
    }
    tot += rs.length;
  });
  card.querySelector('.gmiss').hidden = n > 0;
  card.querySelector('.tcnt').textContent = q || role ? `${n} of ${tot}` : '';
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
    run();
  });
  document.querySelectorAll('.tt').forEach((w) => {
    if (!w.parentElement.querySelector('.tfb') && !w.closest('.gsec')) ttFit(w.parentElement);
  });
}
/* ---- my tasks ---- */
function mePage(n) {
  const sel = `<select onchange="location.hash='me/'+encodeURIComponent(this.value)">${PPL.map((p) => `<option ${p[0] === n ? 'selected' : ''}>${p[0]}</option>`).join('')}</select>`;
  if (!n)
    return `<div class="hd"><h2>My Profile</h2>${sel}</div><div class="card">Choose your name under “Viewing as” in the sidebar.</div>`;
  const l = S.tasks.filter((t) => t.o.includes(n) || t.s.includes(n)),
    s = stats(l),
    pp = PPL.find((p) => p[0] === n) || ['', ''],
    mine = S.sponsors.filter((x) => ppl(x.lia).includes(n)),
    sp = mine.filter((x) => x.tier !== TIERS[6]),
    ex = mine.length - sp.length,
    is = INITS.filter((i) => i.lead.includes(n) || l.some((t) => t.i === i.id)),
    spi = spItems(n);
  return `<div class="hd"><h2>My Profile</h2>${sel}</div><div class="hero">${av(n)}<div class="hero-info" style="flex:1"><h2>${esc(n)}</h2><div>${esc(pp[1])}</div><label class="upb">${pf(n) ? 'Change' : 'Upload'} photo<input type="file" accept="image/*" hidden onchange="upPhoto(this,'${esc(n)}')"></label>${S.profiles.find((x) => x.id === n) ? ` <button class="upb" onclick="del('profiles','${esc(n)}');render()">Remove photo</button>` : ''}</div><div class="hero-stats">${ring(pct(l))}<span class="mut sm">${s.out} left</span><div class="hbar"><span>${s.out} left<b>${pct(l)}%</b></span>${bar(pct(l))}</div></div></div>
 <div class="sec" style="align-items:center"><span>My Initiatives <span class="sec-n">${is.length}</span></span></div><div class="grid g3 hs3" style="margin-bottom:18px">${is
   .map((i) => {
     const t = tasksOf(i.id),
       m = t.filter((x) => x.o.includes(n) || x.s.includes(n)),
       { c, ic } = ci(i.id);
     return `<div class="ic" style="--c:${c}" onclick="location.hash='init/${i.id}'"><div class="ich"><span class="ico">${ic}</span><span>${esc(lbl(i, n))}</span></div><div class="icb"><div class="row"><div style="flex:1">${bar(pct(t), c)}</div><b style="color:${c}">${pct(t)}%</b></div><div class="mut sm" style="margin-top:6px">${m.filter(done).length} of ${m.length} of my tasks done</div></div></div>`;
   })
   .join('')}</div>
 ${mine.length ? `<div class="sec" style="align-items:center"><span>My Sponsors <span class="sec-n">${mine.length}</span></span></div><div class="grid g4 hs4" style="margin-bottom:18px">${sp.map((x) => `<div class="sc ${tcls(x.tier)}" onclick="location.hash='sp/${x.id}'"><div class="lg">${logo(x)}</div><b>${esc(x.n)}</b><div><span class="tag ${tcls(x.tier)}">${esc(x.tier)}</span></div></div>`).join('')}${ex ? `<div class="sc tr6" onclick="location.hash='spons'"><div class="lg"><span class="mono">+${ex}</span></div><b>Potential Sponsors</b></div>` : ''}</div>` : ''}
 ${spi.length ? `<div class="sec" style="align-items:center"><span>Sponsor follow-ups & deliverables <span class="sec-n">${spi.length}</span></span></div><div class="card np" style="margin-bottom:18px">${spTable(spi)}</div>` : ''}
 <div class="sec" style="align-items:center"><span>Action Items <span class="sec-n">${l.filter(live).length}</span></span><span class="row" style="gap:8px"><button class="g" onclick="viewLogs('${esc(n).replace(/'/g, '’')}')">Show completed</button><button class="p" onclick="edit('','','${esc(n).replace(/'/g, '’')}')">+ Add item</button></span></div><div class="card np">${ttable(
   l.filter(live),
   1,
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
    row = (k, v) => (v ? `<div class="vi-r"><span class="mut sm">${k}</span><div>${v}</div></div>` : '');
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
      : '';
  d.innerHTML = `<h3 tabindex="-1" autofocus style="margin-top:0;max-width:none;outline:none">${esc(t.n)}</h3>${vtab([
    ['Initiative', t.i ? `<a href="#init/${t.i}" onclick="$('#dlg').close()">${ichip(t.i)}</a>` : ''],
    ['Status', `<span class="tag ${sc(t.st)}">${esc(t.st)}</span>`],
    ['Owner(s)', own(t)],
    ['Supporting', esc((t.s || []).join(', '))],
    ['Priority', `<span class="tag ${t.p === 'High' ? 'bad' : t.p === 'Low' ? '' : 'warn'}">${esc(t.p)}</span>`],
    ['Deadline', dlt(t) + wchip(t)],
    ['Completed', t.doneAt && done(t) ? fdate(t.doneAt) : ''],
    ['Last updated', t.upd ? fdate(t.upd) : ''],
  ])}${row('Description', esc(t.d).replace(/\n/g, '<br>'))}${row('Notes', esc(t.note).replace(/\n/g, '<br>'))}${row('Links', linksHtml(t.links))}${row('History', hist)}<div class="frow"><button class="p" id="vi_e">Edit</button><button class="g" id="vi_x" style="margin-left:auto">Close</button></div>`;
  $('#vi_x').onclick = () => d.close();
  $('#vi_e').onclick = () => edit(id);
  d.showModal();
}
function viewLogs(n, ini_) {
  const l = S.tasks
      .filter((t) => (!n || t.o.includes(n) || t.s.includes(n)) && (!ini_ || t.i === ini_) && done(t))
      .sort((x, y) => (y.doneAt || y.upd || '').localeCompare(x.doneAt || x.upd || '')),
    d = $('#dlg');
  d.innerHTML = `<h3 style="margin-top:0">Completed items (${l.length})</h3>${
    l.length
      ? `<div class="wrap tk tkd"><table><tr><th>Task</th><th>Assigned</th><th>Completed</th><th></th></tr>${l
          .map((t) => {
            const { c, ic } = ci(t.i);
            return `<tr><td><div class="tnm" title="${esc(t.n)}">${esc(t.n)}</div><div class="tmeta"><span class="tini" style="--c:${c}">${ic}<span>${esc(ini(t.i).n)}</span></span></div></td><td>${towner(t)}</td><td style="white-space:nowrap">${t.doneAt || t.upd ? sdate(t.doneAt || t.upd) : '–'}</td><td class="tact"><button class="g" data-ro="${t.id}">Reopen</button></td></tr>`;
          })
          .join('')}</table></div>`
      : '<div class="mut">No completed items yet.</div>'
  }<div class="frow"><button class="g" id="lg_x" style="margin-left:auto">Close</button></div>`;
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
function spons() {
  const main = S.sponsors.filter((s) => s.tier !== TIERS[6]),
    oth = S.sponsors.filter((s) => s.tier === TIERS[6]);
  const card = (s) =>
    `<div class="sc ${tcls(s.tier)}" onclick="location.hash='sp/${s.id}'"><div class="lg">${logo(s)}</div><b>${esc(s.n)}</b><div><span class="tag ${tcls(s.tier)}">${esc(s.tier)}</span></div><div class="sm mut" style="margin:4px 0">PIC: <b style="color:var(--ink)">${esc(s.lia)}</b></div><div>${(
      s.eng || []
    )
      .slice(0, 3)
      .map((e) => `<span class="tag w ev" title="${esc(elbl(e))}">${esc(elbl(e))}</span>`)
      .join('')}${(s.eng || []).length > 3 ? `<span class="tag">+${s.eng.length - 3} more</span>` : ''}</div></div>`;
  main.sort((a, b) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier));
  const pic1 = new Set(oth.map((s) => s.lia)).size === 1 ? oth[0].lia : ''; // same PIC for all: say it once
  return `<div class="hd"><h2>Sponsor Tracker</h2><button class="p" onclick="addOrg()">+ Add sponsor</button></div><div class="grid g4">${main.map(card).join('')}</div>
 <div class="sec"><span>Potential sponsors <span class="sec-n">${oth.length}</span>${pic1 ? ` <span class="mut sm">· PIC: ${esc(pic1)}</span>` : ''}</span></div><div class="grid g4">${oth.map((s) => `<div class="sc tr6" onclick="location.hash='sp/${s.id}'"><div class="row"><div class="lg" style="width:48px;height:48px;margin:0">${logo(s)}</div><div><b>${esc(s.n)}</b>${pic1 ? '' : `<div class="sm mut">PIC: ${esc(s.lia)}</div>`}</div></div></div>`).join('')}</div>`;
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
  if (['Confirmed', 'In progress', 'Delivered'].includes(v) && !x.ev) {
    say('Add evidence of the agreement (open the deliverable) before marking it ' + v + '.');
    return render();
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
let MFE = '';
function mfEdit(id) {
  MFE = MFE === id ? '' : id;
  render();
}
function logF(id, l, k, v, r) {
  const s = sget(id),
    e = s.log.find((x) => x.id === l);
  e[k] = k === 'nr' ? ppl(v) : v;
  if (k === 'nd') e.done = false;
  save('sponsors', s);
  if (r) render();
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
    `<h3 style="margin-top:0">${title}</h3>${h}<div class="frow"><button class="p" id="f_ok">Save</button>${dl ? '<button class="g bad" id="f_del">Delete</button>' : ''}<button class="g" style="margin-left:auto" onclick="$(\'#dlg\').close()">Cancel</button></div>`;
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
  $('#dlg').showModal();
}
function engForm(sid, eid) {
  const s = sget(sid),
    e = s.eng.find((x) => x.id === eid) || {
      id: 'e' + Date.now(),
      i: '',
      k: '',
      st: ENG[0],
      nature: '',
      int: '',
      latest: '',
      out: '',
      next: '',
      pic: ppl(s.lia),
      tl: '',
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
    fc = (d) => (d < TODAY ? 'redt' : days(d) <= 7 ? 'warn' : '');
  return `<a class="l back" href="#spons">${I('<path d="M15 18l-6-6 6-6"/>')}Sponsor Tracker</a><div class="sban ${tcls(s.tier)}"><div class="lg">${logo(s)}</div><div style="flex:1"><h2>${esc(s.n)}</h2><span class="tag ${tcls(s.tier)}">${esc(s.tier)}</span> PIC: <b>${esc(s.lia)}</b></div><button class="g" onclick="orgForm('${s.id}')">Edit</button><button class="g" style="color:inherit" onclick="ask('Delete this organisation record?',()=>{del('sponsors','${s.id}');location.hash='spons'})">Delete</button></div>
 <div class="card"><div class="row" style="justify-content:space-between"><h3 style="margin:0">Meetings & follow-ups</h3><button onclick="mfEdit('${s.id}')">${MFE === s.id ? 'Done' : 'Edit'}</button></div>${
   MFE === s.id
     ? `${
         lg
           .filter((e) => e.ch === 'Meeting' || (e.nd && !e.done))
           .map(
             (e) =>
               `<div class="eng mfr"><div class="mfg"><label>Date<input type="date" value="${esc(e.d)}" onchange="logF('${s.id}','${e.id}','d',this.value,1)"></label><label>Type<select onchange="logF('${s.id}','${e.id}','ch',this.value,1)">${o(['Email', 'Meeting', 'Call', 'WhatsApp', 'Other'], e.ch)}</select></label><label>Next follow-up<input type="date" value="${esc(e.nd)}" onchange="logF('${s.id}','${e.id}','nd',this.value,1)"></label><label>Responsible<input value="${pjoin(e.nr)}" onchange="logF('${s.id}','${e.id}','nr',this.value)"></label></div><label>Notes / commitments<textarea rows=2 onchange="logF('${s.id}','${e.id}','com',this.value)">${esc(e.com || e.sum)}</textarea></label><div class="row sm" style="justify-content:space-between">${e.nd ? `<label class="row"><input type="checkbox" ${e.done ? 'checked' : ''} onchange="flDone('${s.id}','${e.id}',this.checked)"> Follow-up done</label>` : '<span></span>'}<button class="g bad" onclick="ask('Delete this entry?',()=>{const z=sget('${s.id}');z.log=z.log.filter(x=>x.id!=='${e.id}');save('sponsors',z)})">Delete</button></div></div>`,
           )
           .join('') || '<div class="mut sm">No meetings or follow-ups yet.</div>'
       }<div style="margin-top:var(--space-sm)"><button onclick="logForm('${s.id}')">+ Add meeting / follow-up</button></div>`
     : !last && !fu.length && !meet.length
       ? '<div class="mut sm">No meetings or follow-ups yet.</div>'
       : `<div class="sm"><b>Last communication:</b> ${last ? fdate(last.d) + ', ' + esc(last.ch) : '—'}<br><b>Next follow-up:</b> <span class="${fu[0] ? fc(fu[0].nd) : ''}">${fu[0] ? fdate(fu[0].nd) : '—'}</span><br><b>Upcoming meetings:</b> ${
         meet
           .filter((e) => e.d >= TODAY)
           .map((e) => fdate(e.d))
           .join(', ') || '—'
       }<br><b>Previous meetings:</b> ${
         meet
           .filter((e) => e.d < TODAY)
           .map((e) => fdate(e.d))
           .join(', ') || '—'
       }</div><div class="lab">Outstanding action items</div>${fu.map((e) => `<label class="sm fu1" title="${esc(e.com || e.sum)}"><input type="checkbox" onchange="flDone('${s.id}','${e.id}',this.checked)"> <span class="${fc(e.nd)}">${fdate(e.nd)}</span>: ${pjoin(e.nr)}, ${esc(e.com || e.sum)}</label>`).join('') || '<div class="mut sm">None</div>'}`
 }</div>
 <div class="card"><div class="row" style="justify-content:space-between"><h3 style="margin:0">Initiative engagements</h3><button class="g" onclick="engForm('${s.id}')">+ Add engagement</button></div><div class="mut sm" style="margin:4px 0 10px">Listed engagements are potential areas of interest, not confirmed commitments.</div>${
   s.eng
     .map(
       (e) =>
         `<div class="eng" ${e.st === 'Potential engagement' ? '' : `style="border-left:5px solid ${{ 'Under discussion': '#f59e0b', Agreed: '#8b5cf6', Confirmed: '#16a34a', Completed: '#0ea5e9', 'Not proceeding': '#ef4444' }[e.st] || ECOL[e.st]}"`}><div class="row" style="justify-content:space-between;flex-wrap:wrap"><b${e.i ? ` class="golnk" data-go="init/${e.i}"` : ''}>${esc(elbl(e))}</b><span><select class="ss" style="color:${ECOL[e.st]}" onchange="engSt('${s.id}','${e.id}',this.value)">${o(ENG, e.st)}</select> <button onclick="engForm('${s.id}','${e.id}')">Edit</button> <button class="g bad" onclick="ask('Delete this engagement?',()=>{const z=sget('${s.id}');z.eng=z.eng.filter(x=>x.id!=='${e.id}');save('sponsors',z)})">Delete</button></span></div>${[
           ['Nature', e.nature],
           ['Interested in', e.int],
           ['Latest', e.latest],
           ['Outstanding', e.out],
           ['Next steps', e.next],
           ['PIC', ppl(e.pic).join(', ')],
           ['Timeline', e.tl],
         ]
           .filter((x) => x[1])
           .map((x) => `<div class="f"><b>${x[0]}:</b> ${esc(x[1])}</div>`)
           .join('')}</div>`,
     )
     .join('') || '<div class="mut">No engagements recorded.</div>'
 }</div>
 <div class="card"><div class="row" style="justify-content:space-between"><h3 style="margin:0">Engagement & discussion log</h3><button class="g" onclick="logForm('${s.id}')">+ Log discussion</button></div>${
   lg
     .map(
       (e) =>
         `<div class="eng"><div class="row" style="justify-content:space-between"><b>${fdate(e.d)}, ${esc(e.ch)}</b><span><button onclick="logForm('${s.id}','${e.id}')">Edit</button> <button class="g bad" onclick="ask('Delete this discussion entry?',()=>{const z=sget('${s.id}');z.log=z.log.filter(x=>x.id!=='${e.id}');save('sponsors',z)})">Delete</button></span></div>${[
           ['People', ppl(e.ppl).join(', ')],
           ['Next follow-up', e.nd ? fdate(e.nd) + ', ' + ppl(e.nr).join(', ') : ''],
           ['Summary', e.sum],
           ['Key points', e.kp],
           ['Decisions', e.dec],
           ['Commitments', e.com],
           ['Outstanding questions', e.oq],
         ]
           .filter((x) => x[1])
           .map((x) => `<div class="f"><b>${x[0]}:</b> ${esc(x[1])}</div>`)
           .join('')}</div>`,
     )
     .join('') || '<div class="mut">No discussions logged yet.</div>'
 }</div>
 <div class="card"><div class="row" style="justify-content:space-between"><h3 style="margin:0">Sponsorship deliverables</h3><button class="g" onclick="dlvForm('${s.id}')">+ Add deliverable</button></div>${s.dlv.length ? `<div class="wrap"><table><tr><th>Deliverable</th><th>Initiative</th><th>Responsible</th><th>Deadline</th><th>Status</th><th></th></tr>${s.dlv.map((d) => `<tr><td><b>${esc(d.n)}</b><div class="mut sm">${esc(d.notes)}</div></td><td>${d.i ? esc(ini(d.i).n) : ''}</td><td>${pjoin(d.who)}</td><td class="${d.due && d.st !== 'Delivered' ? fc(d.due) : ''}">${fdate(d.due)}</td><td><select class="ss" onchange="dlvSt('${s.id}','${d.id}',this.value)">${o(DST, d.st)}</select></td><td><button onclick="dlvForm('${s.id}','${d.id}')">Edit</button> <button class="g bad" onclick="ask('Delete this deliverable?',()=>{const z=sget('${s.id}');z.dlv=z.dlv.filter(x=>x.id!=='${d.id}');save('sponsors',z)})">Delete</button></td></tr>`).join('')}</table></div>` : '<div class="mut">No deliverables recorded.</div>'}</div>
 <div class="card"><h3 style="margin-top:0">Internal notes</h3><textarea rows=4 style="width:100%" onchange="setF('${s.id}','notes',this.value)">${esc(s.notes)}</textarea></div>`;
}

/* ---- glossary ---- */
const GT = ['Event', 'Ongoing initiative'],
  GG = [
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
function gForm(id, kind) {
  const e =
      S.gloss.find((x) => x.id === id) ||
      (kind === 'item'
        ? { id: 'g' + Date.now(), k: 'item', code: '', name: '', type: GT[0], note: '' }
        : { id: 'g' + Date.now(), k: 'person', name: '', pref: '', uni: '', email: '', phone: '', grp: GG[1] }),
    it = e.k === 'item';
  form(
    id ? (it ? 'Edit event / initiative' : 'Edit team member') : it ? 'Add event / initiative' : 'Add team member',
    it
      ? [
          ['name', 'Full name of event / initiative'],
          ['type', 'Type', 'sel', GT],
          ['note', 'Description / notes', 'ta'],
        ]
      : [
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
    row = (k, v) => (v ? `<div class="vi-r"><span class="mut sm">${k}</span><div>${v}</div></div>` : '');
  d.innerHTML = `<h3 style="margin-top:0">${esc(lkName(l))}</h3>${row('Link', `<a class="l" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.url)}</a>`)}${t ? row('Action item', `<a class="l" href="#" id="vl_t">${esc(t.n)}</a>`) : ''}${t ? row('Initiative', t.i ? ichip(t.i) : '') : ''}${t ? row('Owner(s)', own(t)) : ''}${q && (q.on || q.st === 'Pass') ? row('QC status', `<span class="ss ${qcCls(q.st)}">${esc(q.st)}</span>`) + row('Reviewer note', esc(q.note || '').replace(/\n/g, '<br>')) + row('Last change', (q.by ? esc(q.by) + ' · ' : '') + (q.at ? fdate(q.at) : '')) : ''}<div class="frow"><button class="p" id="vl_e">Edit</button><button class="g" id="vl_x" style="margin-left:auto">Close</button></div>`;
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
      `<tr class="click${l.pin ? ' pinned' : ''}" onclick="viewLink('${t ? t.id : ''}','${l.id}')" data-q="${esc([lkName(l), l.url, t ? t.n : '', t ? (t.o || []).join(' ') : ''].join(' ').toLowerCase())}"><td><a class="l" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()"><b>${esc(lkName(l))}</b></a></td><td class="tact"><button type="button" class="pinb${l.pin ? ' on' : ''}" data-ic="pin" aria-pressed="${l.pin ? 'true' : 'false'}" aria-label="${l.pin ? 'Unpin link' : 'Pin link'}" title="${l.pin ? 'Unpin link' : 'Pin link'}" onclick="event.stopPropagation();lkPin('${t ? t.id : ''}','${l.id}')">${PINI}</button> ${t ? `<button onclick="event.stopPropagation();edit('${t.id}')">Edit</button>` : `<button onclick="event.stopPropagation();rlForm('${l.id}')">Edit</button>`} ${t ? `<button class="g bad" onclick="event.stopPropagation();rlDelT('${t.id}','${l.id}')">Delete</button>` : `<button class="g bad" onclick="event.stopPropagation();rlDel('${l.id}')">Delete</button>`}</td></tr>`,
  ).join('');
  return `<div class="sec" style="align-items:center"><span>Links <span class="sec-n">${L.length}</span></span><span class="row" style="gap:8px"><button class="p" onclick="rlForm('')">+ Add link</button></span></div><div class="card np">${L.length >= 8 ? '<div class="tfb"><input type="search" class="tq" placeholder="Search links…" aria-label="Search links"><span class="mut sm tcnt"></span></div>' : ''}<div class="wrap tt"><table>${rows || '<tr class="tnone"><td colspan=2 class="mut">No links yet.</td></tr>'}<tr class="tnone tmiss" hidden><td colspan=2 class="mut">No links match your search.</td></tr></table></div></div>
 `;
}
function rlForm(id) {
  const e = (S.links || []).find((x) => x.id === id),
    l = e
      ? { ...e, qc: e.qc ? { ...e.qc } : undefined }
      : { id: 'rl' + Date.now() + Math.random().toString(36).slice(2, 5), label: '', url: '' },
    q = l.qc || {},
    d = $('#dlg');
  d.innerHTML = `<h3>${e ? 'Edit' : 'Add'} link</h3><label for="rl_l">Link label</label><input id="rl_l" value="${esc(l.label)}"><label for="rl_u">Link address</label><input id="rl_u" placeholder="https://…" value="${esc(l.url)}"><div class="lkq" style="margin-top:var(--space-md)"><label class="qcb"><input type="checkbox" id="rl_qc" ${q.on ? 'checked' : ''}> QC</label><span id="rl_qx" ${q.on || q.st === 'Pass' ? '' : 'hidden'}><select class="ss ${qcCls(q.st || QCS[0])}" id="rl_qs" aria-label="QC status">${QCS.map((x) => `<option ${x === (q.st || QCS[0]) ? 'selected' : ''}>${x}</option>`).join('')}</select> <input class="qcn" id="rl_qn" placeholder="Reviewer note – what needs updating?" value="${esc(q.note || '')}"></span></div><div class="frow"><button class="p" id="rl_ok">Save</button><button class="g" id="rl_no" style="margin-left:auto">Cancel</button></div>`;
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
      render();
    });
}
function rlDel(id) {
  const l = (S.links || []).find((x) => x.id === id);
  if (l)
    ask('Delete this link?', () => {
      del('links', id);
      render();
    });
}
function glossPage() {
  const pp = S.gloss.filter((x) => x.k === 'person'),
    btn = (x) =>
      `<td class="tact"><button onclick="gForm('${x.id}')">Edit</button> <button class="g bad" onclick="gDel('${x.id}')">Delete</button></td>`;
  const grp = (g) => {
    const l = pp.filter((x) => x.grp === g || (x.also || []).includes(g));
    return l.length
      ? `<details class="gsec" data-g="${esc(g)}"><summary class="sec" style="font-size:14px">${esc(g)} <span class="mut sm">(${l.length})</span></summary><div><div class="wrap tt"><table><tr><th>Full Name</th><th>Preferred Name (Short Form)</th><th>University</th><th>Email</th><th>Contact Number</th><th></th></tr>${l.map((x) => `<tr data-q="${esc((x.name + ' ' + x.pref + ' ' + x.uni + ' ' + x.email + ' ' + (x.phone || '') + ' ' + x.grp).toLowerCase())}"><td><b>${esc(x.name)}</b></td><td>${esc(x.pref)}</td><td>${esc(x.uni)}</td><td>${x.email ? `<a class="l" href="mailto:${esc(x.email)}">${esc(x.email)}</a>` : ''}</td><td style="white-space:nowrap">${esc(x.phone || '').replace(/\n/g, '<br>')}</td>${btn(x)}</tr>`).join('')}</table></div></div></details>`
      : '';
  };
  return `<div class="hd"><h2>Resources</h2></div>
 ${linksSec()}
 <div class="sec" style="align-items:center"><span>Team Directory <span class="sec-n">${pp.length}</span></span><span class="row" style="gap:8px"><button class="p" onclick="gForm('','person')">+ Add team member</button></span></div><div class="card np">${(() => {
   const gs = [
     ...GG,
     ...[...new Set(pp.flatMap((x) => [x.grp, ...(x.also || [])]))].filter((g) => !GG.includes(g)),
   ].filter((g) => pp.some((x) => x.grp === g || (x.also || []).includes(g)));
   return `<div class="tfb gtb"><input type="search" class="tq" placeholder="Search team directory…" aria-label="Search team directory"><select class="tf" aria-label="Filter by role"><option value="">All roles</option>${gs.map((g) => `<option value="${esc(g)}">${esc(g)}</option>`).join('')}</select><span class="mut sm tcnt"></span></div><div style="padding:0 var(--space-lg) var(--space-md)">${gs.map(grp).join('')}<div class="empty gmiss" hidden>No team members match your filters.</div></div>`;
 })()}</div>`;
}
/* ---- team availability ---- */
let AV = { y: +TODAY.slice(0, 4), m: +TODAY.slice(5, 7) - 1, who: '', sel: '' };
const AT = ['Exam', 'Travel', 'Internship', 'Others'],
  AL = ['Unavailable', 'Limited', 'Available'];
const covers = (e, d) => e.start <= d && d <= (e.end || e.start),
  iso = (y, m, d) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10),
  canEd = (e) => true;
function delAv(id) {
  ask('Delete this availability entry?', () => del('avail', id));
}
function availForm(id) {
  if (!id && !ME) say('Tip: open My Profile and pick your name so new entries default to you.');
  const e = S.avail.find((x) => x.id === id) || {
    id: 'a' + Date.now(),
    who: ME,
    type: AT[0],
    oth: '',
    uni: '',
    start: '',
    end: '',
    det: '',
    av: AL[0],
    rem: '',
  };
  form(
    id ? 'Edit availability' : 'Add availability',
    [
      ['who', 'Name', 'sel', PPL.map((p) => p[0])],
      ['type', 'Type', 'sel', AT],
      ['oth', 'Please specify what “Others” is'],
      ['start', 'Start date', 'date'],
      ['end', 'End date (blank = single day)', 'date'],
      ['det', 'Details (optional – only visible to you)'],
      ['av', 'Availability during this period', 'sel', AL],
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
        const v = t.value === 'Others';
        o.style.display = L.style.display = v ? '' : 'none';
      };
    t.onchange = sh;
    sh();
  }
}
function availPage() {
  const { y, m } = AV,
    off = (new Date(Date.UTC(y, m, 1)).getUTCDay() + 6) % 7,
    dim = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(),
    es = S.avail.filter((e) => !AV.who || e.who === AV.who),
    cnt = (D, av, l) => new Set(l.filter((e) => covers(e, D) && e.av === av).map((e) => e.who)).size;
  let cells = '';
  for (let k = 0; k < off; k++) cells += '<div class="dc em"></div>';
  for (let d = 1; d <= dim; d++) {
    const D = iso(y, m, d),
      u = cnt(D, 'Unavailable', es),
      li = cnt(D, 'Limited', es);
    cells += `<div class="dc ${u >= 3 ? 'r' : u ? 'a' : li ? 'y' : 'g'} ${D === TODAY ? 'td' : ''} ${AV.sel === D ? 'sel' : ''}" onclick="AV.sel='${D}';render()"><b>${d}</b>${u ? `<span>${u} unavailable</span>` : li ? `<span>${li} limited</span>` : ''}</div>`;
  }
  const day = AV.sel ? es.filter((e) => covers(e, AV.sel)) : [],
    MN = new Date(Date.UTC(y, m, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const li = (e, f) =>
    `<tr${f ? ` data-q="${esc([e.who, e.type, e.oth, e.av, e.rem].join(' ').toLowerCase())}" data-fw="${esc(e.who)}" data-ft="${esc(e.type)}" data-fa="${esc(e.av)}"` : ''}><td><b>${esc(e.who)}</b></td><td>${e.type === 'Others' && e.oth ? 'Others: ' + esc(e.oth) : e.type}</td><td>${fdate(e.start)}${e.end ? ' – ' + fdate(e.end) : ''}</td><td><span class="tag ${e.av === 'Unavailable' ? 'bad' : e.av === 'Limited' ? 'warn' : 'ok'}">${e.av}</span></td><td class="sm">${ME === e.who ? esc(e.det) : ''} ${esc(e.rem)}</td><td style="white-space:nowrap">${canEd(e) ? `<button onclick="availForm('${e.id}')">Edit</button> <button class="g bad" onclick="delAv('${e.id}')">Delete</button>` : ''}</td></tr>`;
  return `<div class="hd"><h2>Team Availability</h2><div class="row"><select data-av><option value="">Everyone</option>${PPL.map((p) => `<option ${AV.who === p[0] ? 'selected' : ''}>${p[0]}</option>`).join('')}</select><button class="p" onclick="availForm('')">+ Add availability</button></div></div>
 <div class="card"><div class="row" style="justify-content:space-between;margin-bottom:10px"><button aria-label="Previous month" onclick="AV.m--;if(AV.m<0){AV.m=11;AV.y--}render()">${I('<path d="M15 18l-6-6 6-6"/>')}</button><b>${MN}</b><button aria-label="Next month" onclick="AV.m++;if(AV.m>11){AV.m=0;AV.y++}render()">${I('<path d="M9 18l6-6-6-6"/>')}</button></div><div class="cal">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((x) => `<div class="h">${x}</div>`).join('')}${cells}</div><ul class="legend sm mut"><li><i class="dc g"></i>Everyone free</li><li><i class="dc y"></i>Limited</li><li><i class="dc a"></i>1–2 unavailable</li><li><i class="dc r"></i>3+ unavailable</li></ul>
 ${AV.sel ? `<h3>${fdate(AV.sel)}</h3>${day.length ? `<table>${day.map(li).join('')}</table>` : '<div class="mut sm">Nothing recorded.</div>'}` : ''}</div>
 <div class="sec" style="align-items:center"><span>Entries <span class="sec-n">${es.length}</span></span><span class="row" style="gap:8px"><button class="p" onclick="availForm('')">+ Add availability</button></span></div><div class="card np"><div class="tfb"><select class="tf" data-k="fw" aria-label="Filter by name"><option value="">All names</option>${[
   ...new Set(es.map((e) => e.who)),
 ]
   .sort()
   .map((x) => `<option value="${esc(x)}">${esc(x)}</option>`)
   .join(
     '',
   )}</select><select class="tf" data-k="ft" aria-label="Filter by type"><option value="">All types</option>${AT.map((x) => `<option value="${x}">${x}</option>`).join('')}</select><select class="tf" data-k="fa" aria-label="Filter by availability"><option value="">All availability</option>${AL.map((x) => `<option value="${x}">${x}</option>`).join('')}</select><span class="mut sm tcnt"></span></div><div class="wrap tt"><table><tr><th>Name</th><th>Type</th><th>Dates</th><th>Availability</th><th>Details</th><th></th></tr>${
   es
     .slice()
     .sort((a, b) => a.start.localeCompare(b.start))
     .map((e) => li(e, 1))
     .join('') ||
   '<tr class="tnone"><td colspan=6 class="mut">No entries yet. Each member can add exam and travel dates with “+ Add availability”.</td></tr>'
 }<tr class="tnone tmiss" hidden><td colspan=6 class="mut">No entries match your filters.</td></tr></table></div></div>`;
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
function push() {
  COLS.forEach((k) =>
    S[k].forEach(
      (o) =>
        DB &&
        DB.collection(CN(k))
          .doc(o.id)
          .set(o)
          .catch(() => {}),
    ),
  );
  mirror();
  render();
}
function restore() {
  const p = localStorage.getItem('ukec_prev');
  if (!p) return say('No earlier backup on this device (one is saved before every import).');
  ask('Restore the data from before your last import?', () => {
    S = JSON.parse(p);
    push();
  });
}

function initForm(id) {
  const nw = !id;
  if (nw) id = 'i' + Date.now();
  const i = nw ? { n: '', lead: [], sup: [], pur: '', out: '', tl: '', ctx: '', xs: [] } : ini(id),
    P = PPL.map((p) => p[0]);
  form(
    nw ? 'Add initiative' : 'Edit initiative',
    [
      ['n', 'Initiative name'],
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
    { ...i, sup: i.sup || [], xs: i.xs || [] },
    (r) => {
      if (!r.n.trim()) return say('Name required'), false;
      save('inits', {
        id,
        n: r.n.trim(),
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
   `<div class="dlr"><select id="fdm" aria-label="Deadline type" onchange="dlMode(this.value)">${['Exact', ...APX, 'TBC'].map((x) => `<option value="${x}" ${x === dm ? 'selected' : ''}>${x === 'Exact' ? 'Exact date' : x === 'TBC' ? 'TBC' : x + ' of month'}</option>`).join('')}</select><input type="date" id="fdue" aria-label="Deadline date" value="${dm === 'Exact' ? t.due : ''}" ${dm === 'Exact' ? '' : 'hidden'}><input type="month" id="fmo" aria-label="Deadline month" value="${ax ? ax.ym : ''}" ${ax ? '' : 'hidden'}></div>${t.when && !apxOf(t.when) ? `<div class="mut sm">Previously: “${esc(t.when)}”</div>` : ''}`,
 )}${L('Progress notes / latest update', `<textarea id="fnote" rows=2>${esc(t.note)}</textarea>`)}
 <div class="frow"><button class="p" onclick="saveT('${t.id}',${t._new ? 1 : 0})">Save</button><button onclick="saveT('${t.id}',${t._new ? 1 : 0},1)">Mark completed</button>${t._new ? '' : `<button class="g bad" onclick="ask('Delete this task?',()=>del('tasks','${t.id}'))">Delete</button>`}<button class="g" onclick="$('#dlg').close()" style="margin-left:auto">Cancel</button></div>`;
  $('#dlg')
    .querySelectorAll('details.dd')
    .forEach((d) =>
      d.addEventListener('change', () => {
        d.querySelector('summary').textContent =
          [...d.querySelectorAll('input:checked')].map((x) => x.value).join(', ') || 'Select…';
      }),
    );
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
  if ($('#lkqc') && $('#lkqc').checked) nl.qc = qcNew();
  LK.push(nl);
  $('#lkl').value = '';
  $('#lku').value = '';
  if ($('#lkqc')) $('#lkqc').checked = false;
  lkDraw();
  return true;
}
function lkCopy(i) {
  const u = LK[i] && LK[i].url;
  if (!u) return;
  const ok = () => say('Link copied'),
    fb = () => {
      const t = document.createElement('textarea');
      t.value = u;
      document.body.appendChild(t);
      t.select();
      try {
        document.execCommand('copy');
        ok();
      } catch (e) {
        say('Could not copy');
      }
      t.remove();
    };
  navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(u).then(ok, fb) : fb();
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
    t.upd = TODAY;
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
  d.innerHTML = `<h3>Reviewed – needs update</h3><p class="mut sm">${esc(lkName(l))} · ${esc(t.n)}</p><label for="qcn">What needs updating? (optional)</label><textarea id="qcn" rows=3>${esc((l.qc && l.qc.note) || '')}</textarea><div class="frow"><button class="p" id="qc_ok">Save</button><button class="g" id="qc_no" style="margin-left:auto">Cancel</button></div>`;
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
  setSt(t, 'In Progress');
  save('tasks', t);
  logIt('QC requested changes on “' + t.n + '”', t.id);
  say('Sent back to ' + (t.o.join(', ') || 'the owner'));
  render();
}
function qcTasks() {
  const L = S.tasks.filter(pendQC).sort((a, b) => String(a.qcAt || a.upd).localeCompare(String(b.qcAt || b.upd)));
  if (!L.length) return '';
  const rows = L.map((t) => {
    const at = t.qcAt || t.upd,
      late = at && -days(at) > QC_DAYS,
      { c, ic } = ci(t.i);
    return `<tr class="click" onclick="viewItem('${t.id}')" data-q="${esc([t.n, t.o.join(' '), ini(t.i).n].join(' ').toLowerCase())}"><td><div class="tnm" title="${esc(t.n)}">${esc(t.n)}</div><div class="tmeta">${t.i ? `<span class="tini" style="--c:${c}">${ic}<span>${esc(ini(t.i).n)}</span></span>` : ''}</div></td><td>${towner(t)}</td><td class="tdue ${late ? 'redt' : ''}">${at ? sdate(at) : '—'}${late ? `<small class="tw late" title="Past the ${QC_DAYS}-day QC turnaround">${-days(at)} days in QC</small>` : ''}</td><td><select class="ss warn" aria-label="QC decision" onclick="event.stopPropagation()" onchange="qcTask('${t.id}',this.value)">${QCT.map((x) => `<option>${x}</option>`).join('')}</select></td></tr>`;
  }).join('');
  return `<div class="sec"><span>Action items pending QC <span class="sec-n">${L.length}</span></span></div><div class="card np"><div class="wrap tt tk"><table><tr><th>Task</th><th>Assigned</th><th>In QC since</th><th>QC Decision</th></tr>${rows}</table></div></div>`;
}
function qcPage() {
  const o = { [QCS[0]]: 0, [QCS[1]]: 1 },
    L = qcItems().sort(
      (a, b) => o[a.l.qc.st] - o[b.l.qc.st] || String(a.l.qc.at || '').localeCompare(String(b.l.qc.at || '')),
    ),
    c = (s) => L.filter((x) => x.l.qc.st === s).length;
  const rows = L.map(({ t, l, ix }) => {
    const q = l.qc;
    const sa = String(t.id)[0] === '~';
    return `<tr class="click" onclick="${sa ? `viewLink('','${t.id.slice(1)}')` : `viewItem('${t.id}')`}" data-q="${esc([lkName(l), t.n, (t.o || []).join(' '), q.note || '', q.st, ini(t.i) ? ini(t.i).n : ''].join(' ').toLowerCase())}" data-qs="${q.st === QCS[1] ? 'u' : 'p'}"><td><a class="l" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()"><b>${esc(lkName(l))}</b></a></td><td>${esc(t.n)}</td><td>${t.i ? ichip(t.i) : ''}</td><td>${esc((t.o || []).join(', ')) || '<span class="mut">Unassigned</span>'}</td><td><select class="ss ${qcCls(q.st)}" data-qc="${t.id}|${ix}" aria-label="QC status" onclick="event.stopPropagation()">${QCS.map((s) => `<option ${s === q.st ? 'selected' : ''}>${s}</option>`).join('')}</select></td><td>${esc(q.note || '').replace(/\n/g, '<br>') || '<span class="mut">—</span>'}</td><td class="sm mut" style="white-space:nowrap">${q.by ? esc(q.by) + ' · ' : ''}${fdate(q.at)}${q.st === QCS[0] && q.at && -days(q.at) > QC_DAYS ? ` <span class="tag bad" title="Past the ${QC_DAYS}-day QC turnaround">${-days(q.at)} days</span>` : ''}</td></tr>`;
  }).join('');
  return `<div class="hd"><h2>QC Panel</h2></div>
 <p class="mut" style="margin-bottom:var(--space-md)">Deadlines pause while an item waits here; anything older than ${QC_DAYS} days is flagged.</p>
 ${qcTasks()}<div class="sec"><span>Documents <span class="sec-n">${L.length}</span></span></div><div class="card" style="padding:0">${L.length >= 8 ? `<div class="tfb"><input type="search" class="tq" placeholder="Search documents, action items, owners…" aria-label="Search QC list"><select class="tf" data-k="qs" aria-label="Filter by QC status"><option value="">All open (${L.length})</option><option value="p">Pending QC (${c(QCS[0])})</option><option value="u">Reviewed – update (${c(QCS[1])})</option></select><span class="tcnt mut sm"></span></div>` : ''}
 ${L.length ? `<div class="wrap tt"><table><tr><th>Document</th><th>Action Item</th><th>Initiative</th><th>Owner(s)</th><th>QC Status</th><th>Reviewer Note</th><th>Last Change</th></tr>${rows}</table></div><div class="tmiss mut" hidden style="padding:var(--space-md)">No documents match.</div>` : `<div class="mut" style="padding:var(--space-md)">No documents are waiting for QC.</div>`}</div>`;
}
/* unsaved-changes guard: block exit from any form with edits, scroll to Save and pulse it */
(function () {
  const d = $('#dlg'),
    SAVE = '#f_ok,.frow button.p[onclick^="saveT"]',
    sig = () =>
      [...d.querySelectorAll('input,select,textarea')]
        .map((e) => (e.type === 'checkbox' ? +e.checked : e.value))
        .join('\u0001') + (d.querySelector('#flk') ? JSON.stringify(LK) : '');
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
    snap = { f: new Map(fields().map((e) => [e, val(e)])), lk: d.querySelector('#flk') ? JSON.stringify(LK) : null };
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
    b.scrollIntoView({ behavior: 'smooth', block: 'center' });
    b.classList.remove('pulse');
    void b.offsetWidth;
    b.classList.add('pulse');
    b.addEventListener('animationend', () => b.classList.remove('pulse'), { once: true });
  }
  const sm = d.showModal.bind(d),
    cl = d.close.bind(d);
  d.showModal = function () {
    sm();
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
  if (o.st === 'Completed') o.doneAt = (prev && prev.st === 'Completed' && prev.doneAt) || TODAY;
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
    add: '<path d="M12 5v14M5 12h14"/>',
    edit: '<path d="M4 20h4L19 9a2.1 2.1 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    del: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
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
    const bs = r.matches('button') ? [r] : r.querySelectorAll('button');
    bs.forEach((b) => {
      if (b.dataset.ic || b.classList.contains('ib') || b.classList.contains('ebm')) return;
      const t = b.textContent,
        k = kind(t);
      if (!k || b.querySelector('svg')) return;
      const l = t
        .replace(/^\+\s*/, '')
        .replace(/^✕$/, 'Remove')
        .trim();
      b.dataset.ic = k;
      if (k === 'add') b.classList.add('p');
      if (!b.hasAttribute('aria-label')) b.setAttribute('aria-label', l);
      if (!b.hasAttribute('title')) b.setAttribute('title', l);
      b.innerHTML = I(P[k]);
    });
  }
  new MutationObserver((m) => m.forEach((x) => x.addedNodes.forEach(icn))).observe(document.body, {
    childList: true,
    subtree: true,
  });
  icn(document.body);
})();
(() => {
  const t = document.createElement('div');
  t.id = 'linktip';
  t.setAttribute('role', 'tooltip');
  t.textContent = 'Access link';
  document.body.appendChild(t);
  let cur = null;
  const hide = () => {
    cur = null;
    t.classList.remove('on');
  };
  const place = (e) => {
    const w = t.offsetWidth,
      h = t.offsetHeight;
    let x = e.clientX + 12,
      y = e.clientY + 18;
    if (x + w > innerWidth - 8) x = e.clientX - w - 12;
    if (y + h > innerHeight - 8) y = e.clientY - h - 10;
    t.style.left = Math.max(8, x) + 'px';
    t.style.top = Math.max(8, y) + 'px';
  };
  document.addEventListener('mouseover', (e) => {
    const a = e.target.closest && e.target.closest('a[href],.eng > .row > b.golnk');
    if (
      a &&
      !a.hasAttribute('title') &&
      !a.closest('#side') &&
      (!a.classList.contains('golnk') || matchMedia('(hover:hover)').matches)
    ) {
      cur = a;
      t.textContent = a.classList.contains('golnk') ? 'Go to initiative' : 'Access link';
      t.classList.add('on');
      place(e);
    } else hide();
  });
  document.addEventListener('mousemove', (e) => {
    if (cur) place(e);
  });
  document.addEventListener('mouseout', (e) => {
    if (cur && !cur.contains(e.relatedTarget)) hide();
  });
  addEventListener('scroll', hide, true);
  addEventListener('hashchange', hide);
})();
