// Behaviour checks for the cross-links between tasks, QC and sponsors (offline, bundled snapshot).
import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route(/supabase/, (r) => r.abort());
  await page.goto('/tracker.html');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

const addTask = (page, t) =>
  page.evaluate((t) => {
    S.tasks.push({
      i: 'TOWN',
      o: ['Ashton'],
      s: [],
      p: 'High',
      when: '',
      due: '',
      st: 'In Progress',
      note: '',
      d: '',
      links: [],
      upd: '',
      ...t,
    });
    render();
  }, t);

test('a task waiting on QC is not overdue, and passing QC offers completion', async ({ page }) => {
  await addTask(page, {
    id: 'tq',
    n: 'QC test task',
    due: '2026-01-01',
    links: [
      { id: 'lq', url: 'https://example.com', label: 'Doc', qc: { on: true, st: 'Pending QC', at: '2026-01-02' } },
    ],
  });
  expect(await page.evaluate(() => over(S.tasks.find((t) => t.id === 'tq')))).toBe(false);
  await page.evaluate(() => (location.hash = 'init/TOWN'));
  await expect(page.locator('tr', { hasText: 'QC test task' })).toContainText('In QC since');
  await page.evaluate(() => (location.hash = 'qc'));
  await expect(page.locator('tr', { hasText: 'QC test task' })).toContainText('days');
  await page.locator('tr', { hasText: 'QC test task' }).locator('select').selectOption('Pass');
  await expect(page.locator('#dlg')).toContainText('Mark the task completed?');
  await page.click('#a_ok');
  expect(await page.evaluate(() => S.tasks.find((t) => t.id === 'tq').st)).toBe('Completed');
  expect(await page.evaluate(() => S.tasks.find((t) => t.id === 'tq').doneAt)).toBeTruthy();
});

test('changes requested hands the deadline back to the owner', async ({ page }) => {
  await addTask(page, {
    id: 'tr',
    n: 'Fix test task',
    due: '2026-01-01',
    links: [{ id: 'lr', url: 'https://example.com', qc: { on: true, st: 'Reviewed – update' } }],
  });
  expect(await page.evaluate(() => over(S.tasks.find((t) => t.id === 'tr')))).toBe(true);
  await page.evaluate(() => (location.hash = 'init/TOWN'));
  await expect(page.locator('tr', { hasText: 'Fix test task' })).toContainText('Changes requested');
});

test('saving a task keeps a QC review made while the dialog was open', async ({ page }) => {
  await addTask(page, {
    id: 'tm',
    n: 'Merge test task',
    links: [{ id: 'lm', url: 'https://example.com', qc: { on: true, st: 'Pending QC' } }],
  });
  await page.evaluate(() => edit('tm'));
  await page.evaluate(() => {
    // a reviewer's change arriving over realtime
    const t = JSON.parse(JSON.stringify(S.tasks.find((x) => x.id === 'tm')));
    t.links[0].qc = { on: true, st: 'Reviewed – update', note: 'fix p2' };
    t.st = 'Blocked';
    S.tasks = S.tasks.map((x) => (x.id === 'tm' ? t : x));
  });
  await page.fill('#fnote', 'owner edit');
  await page.click('.frow button.p');
  const t = await page.evaluate(() => S.tasks.find((x) => x.id === 'tm'));
  expect(t.note).toBe('owner edit');
  expect(t.links[0].qc.st).toBe('Reviewed – update');
  expect(t.st).toBe('Blocked');
});

test('a timing note with an exact date drives overdue', async ({ page }) => {
  await addTask(page, { id: 'tw', n: 'Timing test task', when: 'Wed, 18 Nov 2026' });
  expect(await page.evaluate(() => dueOf(S.tasks.find((t) => t.id === 'tw')))).toBe('2026-11-18');
  expect(await page.evaluate(() => pday('Dec 2026 – Jan 2027'))).toBe('');
});

test('sponsor engagements link by initiative id and follow-ups reach My Profile', async ({ page }) => {
  await page.evaluate(() => {
    const s = S.sponsors[0];
    s.eng.push({ id: 'ex', i: 'TOWN', k: '', st: 'Agreed', pic: ['Ashton'] });
    s.log.push({
      id: 'fx',
      d: '2026-11-01',
      ch: 'Email',
      nd: '2026-11-20',
      nr: ['Ashton'],
      com: 'Send deck',
      done: false,
    });
    render();
  });
  const name = await page.evaluate(() => S.sponsors[0].n);
  await page.evaluate(() => (location.hash = 'init/TOWN'));
  await expect(page.locator('main')).toContainText(name);
  await page.evaluate(() => (location.hash = 'me/Ashton'));
  await expect(page.locator('main')).toContainText('Send deck');
});

test('task history shows logged changes', async ({ page }) => {
  await addTask(page, { id: 'th', n: 'History test task' });
  await page.evaluate(() => markDone('th'));
  await page.evaluate(() => viewItem('th'));
  // history lines drop the task title, which is already the dialog heading
  await expect(page.locator('#dlg .vi-h')).toContainText('Someone completed');
});

test('long task lists show 10 rows and a Show all button instead of an inner scroll', async ({ page }) => {
  const rows = page.locator('main .tt').first().locator('tr[data-q]:visible');
  await expect(rows).toHaveCount(10);
  await page
    .getByRole('button', { name: /^Show all \d+$/ })
    .first()
    .click();
  expect(await rows.count()).toBeGreaterThan(10);
  await page.getByRole('button', { name: 'Show fewer' }).first().click();
  await expect(rows).toHaveCount(10);
});

test('viewing another profile does not hijack signed-in identity', async ({ page }) => {
  await page.locator('#side select.nb-me').selectOption('Ashton');
  await page.evaluate(() => (location.hash = 'me/Ronan'));
  await expect(page.locator('main h2').first()).toContainText('Ronan');
  expect(await page.evaluate(() => ME)).toBe('Ashton');
});

test('central calendar shows seeded Excel events, sponsor meetings, and layer toggles', async ({ page }) => {
  await page.evaluate(() => {
    AV.y = 2026;
    AV.m = 11; // Dec 2026
    AV.sel = '2026-12-03';
    location.hash = 'avail';
  });
  await expect(page.locator('main')).toContainText('Gamuda');
  await page.getByRole('button', { name: 'Events only' }).click();
  await expect(page.locator('.cl-ev')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.cl-soc')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('main')).toContainText('PAN');
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await page.getByRole('button', { name: 'Agenda' }).click();
  await expect(page.locator('.ag')).toContainText('CAREER COMPASS 3 THEMES REVEAL');
});

test('CASE initiative shows external partners and viewItem supports inline updates', async ({ page }) => {
  await page.evaluate(() => (location.hash = 'init/CASE'));
  await expect(page.locator('main')).toContainText('MACFIS');
  await addTask(page, { id: 'tvi', n: 'Inline modal test' });
  await page.evaluate(() => viewItem('tvi'));
  await page.fill('#vi_note', 'Quick progress update');
  await page.click('#vi_nadd');
  await expect(page.locator('#dlg')).toContainText('Quick progress update');
  await page.locator('#vi_st').selectOption('Blocked');
  expect(await page.evaluate(() => S.tasks.find((t) => t.id === 'tvi').st)).toBe('Blocked');
});
