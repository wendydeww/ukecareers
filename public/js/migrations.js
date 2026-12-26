/* One-off data migrations applied to stored records on load (renames, task and sponsor fixes).
 * shortcut: these run on every load, delete them once every stored record has been migrated. */
const REN = {
  'Sofea Alisa': 'Sofea',
  'Ronan Koh': 'Ronan',
  'Alisha Khuderi': 'Alisha',
  'Jonathan Yee': 'Jonathan',
  'Olivia Soh': 'Olivia',
  'Adam Hazmi': 'Adam',
  'Exam period': 'Exam',
  'Exam date': 'Exam',
  'Revision / blackout': 'Others',
  'Career Compass – Banking & Finance': 'Career Compass: Banking & Finance Day',
  'Career Compass – Consulting': 'Career Compass: Legal & Consulting Day',
  'Career Compass – STEM': 'Career Compass: Engineering & Technology Day',
  'Financial Literacy Programme (FinLit)': 'Financial Literacy (FinLit) 2027',
  'Pending External Response': 'Pending QC',
};
// Zero-allocation fast path: returns the original array/object reference if no string matched REN.
function rn(v) {
  if (typeof v === 'string') return REN[v] || v;
  if (!v || typeof v !== 'object') return v;
  if (Array.isArray(v)) {
    let changed = false;
    const out = new Array(v.length);
    for (let i = 0; i < v.length; i++) {
      const nv = rn(v[i]);
      out[i] = nv;
      if (nv !== v[i]) changed = true;
    }
    return changed ? out : v;
  }
  let changed = false;
  const keys = Object.keys(v),
    out = {};
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i],
      nv = rn(v[k]);
    out[k] = nv;
    if (nv !== v[k]) changed = true;
  }
  return changed ? out : v;
}
function mgG(l) {
  return l
    .map((x) => {
      if (x && x.k === 'item' && !x.code && GCODE[x.id]) x.code = GCODE[x.id];
      if (x && x.k === 'person' && x.phone === undefined && GPHONE[x.id]) x.phone = GPHONE[x.id];
      if (x && GALSO[x.id] && x.also === undefined) x.also = GALSO[x.id];
      if (x && x.id === 'g42' && x.email === 'matthew.qua@ukeconline.com') x.email = 'xinyi.koay@ukeconline.com';
      return x;
    })
    .concat(GLOSS.filter((n) => n.k === 'person' && +n.id.slice(1) >= 64 && !l.some((x) => x && x.id === n.id)));
}
const BUILD = 'bak-2026-11-13';
try {
  if (localStorage.getItem('ukec_build') !== BUILD) {
    const o = localStorage.getItem('ukec_state4');
    if (o) localStorage.setItem('ukec_prev', o);
    localStorage.removeItem('ukec_state4');
    localStorage.setItem('ukec_build', BUILD);
  }
} catch (e) {}
function mgT(l) {
  const del = [],
    r = [];
  l.forEach((t) => {
    if (t.i === 'COMP' && /^(Confirm speakers and agenda|Launch unified registration|Run themed sessions)/.test(t.n)) {
      del.push(t.id);
      return;
    }
    if (t.i === 'FIN') t.i = 'CASE';
    if (t.i === 'SSD' && !t.ssd1) {
      if (t.st !== 'Completed') {
        t.st = 'Completed';
        t.upd = TODAY;
      }
      t.ssd1 = 1;
    }
    const eq = (x, y) => JSON.stringify(x) === JSON.stringify(y);
    if (t.i === 'SOC' && eq(t.o, ['Wendy', 'Adam', 'Matthew', 'Xin Yi'])) t.o = ['Adam', 'Matthew', 'Xin Yi'];
    if (t.i === 'TOWN' && eq(t.o, ['Wendy', 'Sofea', 'Keiff', 'Matthew'])) t.o = ['Sofea', 'Olivia', 'Keiff'];
    if (t.i === 'TAB' && eq(t.o, ['Ashton', 'Adam'])) t.o = ['Adam'];
    if (t.i === 'CASE') {
      t.o = t.o.filter((x) => x !== 'Ashton' && x !== 'Zulaikha');
      t.s = (t.s || []).filter((x) => x !== 'Ashton' && x !== 'Zulaikha');
      if (!t.o.length) t.o = ['Yi Lingg'];
    }
    if (t.i === 'COMP')
      t.i = /Banking/.test(t.n) ? 'CCBF' : /Legal/.test(t.n) ? 'CCLC' : /Engineering/.test(t.n) ? 'CCET' : 'OPS';
    r.push(t);
  });
  if (!r.some((t) => /^n\d+$/.test(t.id)))
    NEWT.forEach((t) => {
      if (!GONE.has('tasks:' + t.id)) r.push({ ...t });
    });
  if (!r.some((t) => /^w\d+$/.test(t.id)))
    WEEKT.forEach((t) => {
      if (!GONE.has('tasks:' + t.id)) r.push({ ...t });
    });
  return { list: r, del };
}
function mgS(s) {
  if (s.tier === 'Affiliates / Potential Partners') s.tier = 'Potential Sponsors';
  if ((s.v || 0) < 3) mgS3(s);
  if (s.v < 4) {
    // v4: engagements and deliverables point at initiatives by id; people fields become arrays.
    (s.eng || []).forEach((e) => {
      if (e.i === undefined) e.i = WID(e.k);
      e.pic = ppl(e.pic);
    });
    (s.dlv || []).forEach((d) => {
      if (d.i && !INITS.concat(OPS).some((x) => x.id === d.i)) d.i = WID(d.i) || d.i;
      d.who = ppl(d.who);
    });
    (s.log || []).forEach((l) => {
      l.nr = ppl(l.nr);
      l.ppl = ppl(l.ppl);
    });
    s.v = 4;
  }
  if (s.v < 5) {
    // v5: seed Dec 2026 external sponsor meetings from the central calendar (idempotent).
    const ms = typeof SP_CAL_MEETINGS !== 'undefined' && SP_CAL_MEETINGS[s.n];
    if (ms) {
      s.log = s.log || [];
      ms.forEach((m) => {
        if (!s.log.some((x) => x.id === m.id)) {
          s.log.push({
            ppl: ppl(s.lia),
            kp: '',
            dec: '',
            com: '',
            oq: '',
            nd: '',
            nr: ppl(s.lia),
            done: false,
            ...m,
          });
        }
      });
    }
    s.v = 5;
  }
  return s;
}
function mgS3(s) {
  const old = s.lia;
  if (s.n === 'DUG' && s.lia === 'Yi Lingg') s.lia = 'Olivia';
  if (/\(MAG\)/.test(s.n) && s.lia === WA) s.lia = 'Yi Lingg';
  if (s.n === 'Wong & Partners' && s.lia === 'Olivia') s.lia = 'Xin Yi';
  if (s.lia !== old) {
    (s.eng || []).forEach((e) => {
      if (e.pic === old) e.pic = s.lia;
    });
    (s.dlv || []).forEach((e) => {
      if (e.who === old) e.who = s.lia;
    });
  }
  const cf = {
    ICAEW: 'Banking',
    CIMB: 'Banking',
    'Khazanah Nasional (KNB)': 'Banking',
    Gamuda: 'Engineering',
    'Malaysia Aviation Group (MAG)': 'Engineering',
  }[s.n];
  (s.eng || []).forEach((e) => {
    if (cf && e.k.includes('Compass') && e.k.includes(cf) && e.st === 'Potential engagement') {
      e.st = 'Confirmed';
      if (!e.latest) e.latest = 'Confirmed for this Career Compass track (team update, Nov 2026).';
    }
  });
  s.v = 3;
}
