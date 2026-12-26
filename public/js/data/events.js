/* Central Calendar seed data (imported from Dec 2026 – Apr 2027 Excel calendar).
 * Sponsor meetings (Gamuda, ICAEW, GRADUAN, MAG) are seeded into their Sponsor Tracker
 * discussion logs via migrations.js so they sync bidirectionally with the Calendar. */
const EV_TYPES = ['Event', 'Social Media', 'External Meeting'];
const EV_SLOTS = ['All day', '8:00–10:00 AM', 'Story (12 PM)', '4:00 PM', '8:00 PM', 'LinkedIn', 'Extra'];
const EV_CHANNELS = [
  '@ukecareers IG',
  '@ukecareers + @ukec IG',
  '@ukecareers + @ukec IG & LinkedIn',
  '@ukecareers + LinkedIn',
  'LinkedIn',
];

const mkEv = (id, title, type, start, end, slot, ch, init, who, note) => ({
  id,
  title,
  type,
  start,
  end: end || '',
  slot: slot || '',
  ch: ch || '',
  i: init || '',
  who: who || [],
  note: note || '',
});

const EVENTS_SEED = [
  // Dec 2026
  mkEv(
    'ev01',
    'Boothing at PAN',
    'Social Media',
    '2026-12-01',
    '',
    '8:00 PM',
    '@ukecareers + @ukec IG & LinkedIn',
    'SOC',
  ),
  mkEv('ev02', 'INTEL', 'External Meeting', '2026-12-02', '', '8:00–10:00 AM'),
  mkEv('ev03', 'OW', 'External Meeting', '2026-12-02', '', '4:00 PM'),
  mkEv('ev04', 'IFoA', 'External Meeting', '2026-12-04', '', '8:00–10:00 AM'),
  mkEv('ev05', 'Career Launchpad Recap', 'Social Media', '2026-12-04', '', '8:00 PM', '@ukecareers IG', 'SOC'),
  mkEv('ev06', 'PAN', 'Event', '2026-12-05', '', '8:00 PM'),
  mkEv('ev07', 'TFM', 'External Meeting', '2026-12-10', '', '8:00–10:00 AM'),
  mkEv('ev08', 'UEM', 'External Meeting', '2026-12-10', '', '4:00 PM'),
  mkEv(
    'ev09',
    'PAN Careers Recap',
    'Social Media',
    '2026-12-10',
    '',
    '8:00 PM',
    '@ukecareers + @ukec IG & LinkedIn',
    'SOC',
  ),
  mkEv('ev10', 'PAN Careers Recap', 'Social Media', '2026-12-10', '', 'Story (12 PM)', '@ukecareers IG', 'SOC'),
  mkEv('ev11', 'KPUM', 'External Meeting', '2026-12-12', '', '4:00 PM'),
  mkEv('ev12', 'Shell Visit', 'Social Media', '2026-12-14', '', '8:00 PM', '@ukecareers IG', 'SOC'),
  mkEv('ev13', 'Shell Visit', 'Social Media', '2026-12-14', '', 'Story (12 PM)', '@ukecareers IG', 'SOC'),
  mkEv(
    'ev14',
    'CIMB Testimonial Series Post 1 (Devighna)',
    'Social Media',
    '2026-12-17',
    '',
    '4:00 PM',
    '@ukecareers + @ukec IG',
    'SOC',
  ),
  mkEv(
    'ev15',
    'CIMB Testimonial Series Post 1 (Devighna)',
    'Social Media',
    '2026-12-17',
    '',
    'Story (12 PM)',
    '@ukecareers + @ukec IG',
    'SOC',
  ),
  mkEv('ev16', 'KNB Testimonial Post', 'Social Media', '2026-12-19', '', '4:00 PM', '@ukecareers + @ukec IG', 'SOC'),
  mkEv(
    'ev17',
    'KNB Testimonial Post',
    'Social Media',
    '2026-12-19',
    '',
    'Story (12 PM)',
    '@ukecareers + @ukec IG',
    'SOC',
  ),
  mkEv(
    'ev18',
    'AMEU x UKECareers Economics Pathway Series',
    'Social Media',
    '2026-12-20',
    '',
    '8:00–10:00 AM',
    '@ukecareers + LinkedIn',
    'SOC',
  ),
  mkEv(
    'ev19',
    'AMEU x UKECareers Economics Pathway Series',
    'Social Media',
    '2026-12-20',
    '',
    'Story (12 PM)',
    '@ukecareers IG',
    'SOC',
  ),
  mkEv('ev20', 'UKEC x PwC 2026', 'Social Media', '2026-12-21', '', '8:00–10:00 AM', '@ukecareers + @ukec IG', 'SOC'),
  mkEv('ev21', 'UKEC x PwC 2026', 'Social Media', '2026-12-21', '', 'Story (12 PM)', '@ukecareers + @ukec IG', 'SOC'),
  mkEv(
    'ev22',
    'CIMB Testimonial Series Reel 1 (Reese)',
    'Social Media',
    '2026-12-23',
    '',
    '8:00–10:00 AM',
    '@ukecareers + @ukec IG',
    'SOC',
  ),
  mkEv(
    'ev23',
    'CIMB Testimonial Series Reel 1 (Reese)',
    'Social Media',
    '2026-12-23',
    '',
    'Story (12 PM)',
    '@ukecareers + @ukec IG',
    'SOC',
  ),
  mkEv('ev24', 'Shell Visit', 'Social Media', '2026-12-24', '', 'LinkedIn', 'LinkedIn', 'SOC'),
  mkEv('ev25', 'KNB Summer Visit', 'Social Media', '2026-12-26', '', '8:00–10:00 AM', '@ukecareers + @ukec IG', 'SOC'),
  mkEv('ev26', 'KNB Summer Visit', 'Social Media', '2026-12-26', '', 'Story (12 PM)', '@ukecareers + @ukec IG', 'SOC'),
  mkEv(
    'ev27',
    'CIMB Testimonial Series Post 2 (Kayden)',
    'Social Media',
    '2026-12-28',
    '',
    '8:00–10:00 AM',
    '@ukecareers IG',
    'SOC',
  ),
  mkEv(
    'ev28',
    'CIMB Testimonial Series Reel 1 (Reese)',
    'Social Media',
    '2026-12-28',
    '',
    'Story (12 PM)',
    '@ukecareers IG',
    'SOC',
  ),
  mkEv(
    'ev29',
    'CAREER COMPASS 3 THEMES REVEAL',
    'Social Media',
    '2026-12-30',
    '',
    '8:00–10:00 AM',
    '@ukecareers + @ukec IG',
    'SOC',
  ),
  mkEv(
    'ev30',
    "2 more days to apply to Khazanah's KGTP!",
    'Social Media',
    '2026-12-30',
    '',
    'Story (12 PM)',
    '@ukecareers IG',
    'SOC',
  ),

  // Jan 2027
  mkEv('ev31', 'Career Compass: Banking & Finance Day', 'Event', '2027-01-09', '', '8:00–10:00 AM', '', 'CCBF', [
    'Ronan',
  ]),
  mkEv('ev32', 'CAREER COMPASS D-DAY', 'Social Media', '2027-01-09', '', 'Story (12 PM)', '@ukecareers IG', 'CCBF'),

  // Feb 2027
  mkEv('ev33', 'Career Compass: Legal & Consulting Day', 'Event', '2027-02-20', '', '8:00–10:00 AM', '', 'CCLC', [
    'Alisha',
  ]),
  mkEv('ev34', 'Career Compass 2 D-DAY', 'Social Media', '2027-02-20', '', 'Story (12 PM)', '@ukecareers IG', 'CCLC'),

  // Mar 2027
  mkEv('ev35', 'Career Compass: Engineering & Technology Day', 'Event', '2027-03-20', '', '8:00–10:00 AM', '', 'CCET', [
    'Jonathan',
  ]),
  mkEv('ev36', 'Career Compass 3 D-DAY', 'Social Media', '2027-03-20', '', 'Story (12 PM)', '@ukecareers IG', 'CCET'),

  // Apr 2027
  mkEv('ev37', 'The Malaysian Career Fair (TMCF)', 'Event', '2027-04-02', '2027-04-04', 'All day', '', 'TMCF', [
    'Wendy',
    'Ashton',
  ]),
  mkEv('ev38', 'Scotland Malaysian Career Summit (SMCS)', 'Event', '2027-04-10', '', 'All day', '', 'SMCS', ['Sofea']),
];

/* Sponsor meetings from the Dec 2026 Excel calendar, merged idempotently into Sponsor Tracker logs. */
const SP_CAL_MEETINGS = {
  Gamuda: [
    { id: 'cal-gamuda-1', d: '2026-12-03', ch: 'Meeting', slot: '8:00–10:00 AM', sum: 'External meeting with Gamuda' },
    { id: 'cal-gamuda-2', d: '2026-12-16', ch: 'Meeting', slot: '8:00–10:00 AM', sum: 'External meeting with Gamuda' },
  ],
  ICAEW: [{ id: 'cal-icaew-1', d: '2026-12-04', ch: 'Meeting', slot: '4:00 PM', sum: 'External meeting with ICAEW' }],
  GRADUAN: [
    {
      id: 'cal-graduan-1',
      d: '2026-12-15',
      ch: 'Meeting',
      slot: '8:00–10:00 AM',
      sum: 'External meeting with GRADUAN',
    },
  ],
  'Malaysia Aviation Group (MAG)': [
    { id: 'cal-mag-1', d: '2026-12-18', ch: 'Meeting', slot: '8:00–10:00 AM', sum: 'External meeting with MAG' },
  ],
};
