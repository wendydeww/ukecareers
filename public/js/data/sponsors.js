/* Sponsor tiers, liaison owners and engagement mapping. */
const TIERS = ['Platinum', 'Gold', 'Silver', 'Career Partner', 'Strategic Partner', 'Partner', 'Potential Sponsors'],
  WA = 'Wendy & Ashton';
const PIC = {
  Gamuda: 'Jonathan',
  PwC: 'Alisha',
  ICAEW: 'Adam',
  CIMB: 'Sofea',
  'Khazanah Nasional (KNB)': 'Ronan',
  'Wong & Partners': 'Xin Yi',
  DUG: 'Olivia',
  'Malaysia Aviation Group (MAG)': 'Yi Lingg',
};
const WID = (w) =>
  /demystif|uk engagement/i.test(w)
    ? ''
    : /compass/i.test(w)
      ? /banking/i.test(w)
        ? 'CCBF'
        : /consult/i.test(w)
          ? 'CCLC'
          : /stem|engineering/i.test(w)
            ? 'CCET'
            : ''
      : /finlit|financial literacy/i.test(w)
        ? 'FINLIT'
        : /case/i.test(w)
          ? 'CASE'
          : /tmcf|career fair/i.test(w)
            ? 'TMCF'
            : /smcs/i.test(w)
              ? 'SMCS'
              : /industrial/i.test(w)
                ? 'EXP'
                : '';
const ENG = ['Potential engagement', 'Under discussion', 'Agreed', 'Confirmed', 'Completed', 'Not proceeding'],
  DST = ['Proposed', 'Under discussion', 'Confirmed', 'In progress', 'Delivered', 'Not applicable'];
const TM = 'The Malaysian Career Fair (TMCF)',
  SM = 'Scotland Malaysian Career Summit (SMCS)';
const mkS = (n, sh, tier, w, lg) => ({
  n,
  sh,
  lg,
  tier,
  lia: PIC[n] || WA,
  ct: '',
  cd: '',
  notes: '',
  log: [],
  dlv: [],
  eng: (w || []).map((k, j) => ({
    id: 'e' + j,
    k,
    st: 'Potential engagement',
    nature: '',
    int: '',
    latest: '',
    out: '',
    next: '',
    pic: [],
    i: WID(k),
    tl: (INITS.find((i) => i.id === WID(k)) || {}).tl || '',
  })),
});
