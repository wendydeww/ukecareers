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
    S.avail.push({ id: 'avt', who: 'Ashton', type: 'Exam', start: '2026-12-03', end: '', av: 'Unavailable', rem: '' });
    location.hash = 'avail';
  });
  await expect(page.locator('main')).toContainText('Gamuda');
  await page.locator('.cl-soc').click();
  await expect(page.locator('.cl-soc')).toHaveAttribute('aria-pressed', 'false');
  await page.locator('.cl-soc').click();
  await expect(page.locator('.cl-soc')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Agenda' }).click();
  await expect(page.locator('.ag')).toContainText('CAREER COMPASS 3 THEMES REVEAL');
  await expect(page.locator('.ag-av summary')).toContainText('1 unavailable');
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

test('Cmd/Ctrl+K search indexes live data, includes quick actions, and excludes completed tasks', async ({ page }) => {
  await addTask(page, { id: 'tact1', n: 'Unique Active Task', st: 'In Progress' });
  await addTask(page, { id: 'tdone1', n: 'Unique Finished Task', st: 'Completed' });
  await page.keyboard.press('Control+k');
  await expect(page.locator('#cmd_q')).toBeVisible();
  await expect(page.locator('#cmd_r')).toContainText('Add task');
  await page.fill('#cmd_q', 'Unique');
  await expect(page.locator('#cmd_r')).toContainText('Unique Active Task');
  await expect(page.locator('#cmd_r')).not.toContainText('Unique Finished Task');
  await page.keyboard.press('Escape');
  await expect(page.locator('#dlg')).not.toBeVisible();
});

test('availability form supports 1-tap pills and pre-filled date ranges', async ({ page }) => {
  await page.evaluate(() => availForm('', '2026-12-10', '2026-12-14'));
  await expect(page.locator('#f_start')).toHaveValue('2026-12-10');
  await expect(page.locator('#f_end')).toHaveValue('2026-12-14');
  await page.locator('#f_av .fpill', { hasText: 'Limited' }).click();
  await page.locator('#f_type .fpill', { hasText: 'Travel' }).click();
  await page.click('#f_ok');
  const saved = await page.evaluate(() => S.avail.find((a) => a.start === '2026-12-10' && a.end === '2026-12-14'));
  expect(saved.av).toBe('Limited');
  expect(saved.type).toBe('Travel');
});

test('QC Panel does not double-count Pending QC tasks that already have QC-flagged links', async ({ page }) => {
  await addTask(page, {
    id: 'tq_dup',
    n: 'Single QC Entry Task',
    st: 'Pending QC',
    links: [
      { id: 'lq_dup', url: 'https://example.com', label: 'Deck', qc: { on: true, st: 'Pending QC', at: '2026-12-26' } },
    ],
  });
  await page.evaluate(() => (location.hash = 'qc'));
  await expect(page.locator('main tr', { hasText: 'Single QC Entry Task' })).toHaveCount(1);
});

test('Board view toggle, Activity drawer, Weekly digest, and Calendar reschedule work', async ({ page }) => {
  await addTask(page, { id: 'tkb', n: 'Board Test Task', st: 'In Progress', due: '2026-12-15' });
  // B2: Board view
  await page.getByRole('button', { name: 'Board' }).click();
  await expect(page.locator('.kb-col')).toHaveCount(5);
  await expect(page.locator('.kb-c', { hasText: 'Board Test Task' })).toBeVisible();
  await page.getByRole('button', { name: 'Table' }).click();
  await expect(page.locator('.kb')).toHaveCount(0);

  // B1: Activity Feed drawer
  await page.evaluate(() => logIt('tested activity drawer', 'tkb'));
  await page.getByRole('button', { name: /Activity/ }).click();
  await expect(page.locator('#dlg.drawer')).toBeVisible();
  const actQBox = await page.locator('#act_q').boundingBox();
  expect(actQBox.width).toBeGreaterThan(160);
  await expect(page.locator('#act_x')).toHaveAttribute('data-ic', 'close');
  await expect(page.locator('#act_b')).toContainText('tested activity drawer');
  await page.click('#act_x');

  // B4: Weekly Update Digest
  await page.getByRole('button', { name: /Weekly update/ }).click();
  await expect(page.locator('#wd_txt')).toHaveValue(/\*UKECareers Weekly Update\*/);
  await page.locator('[data-df="md"]').click();
  await expect(page.locator('#wd_txt')).toHaveValue(/\*\*UKECareers Weekly Update\*\*/);
  await page.click('#wd_x');

  // B3: Calendar reschedule
  await page.evaluate(() => calReschedule('task', 'tkb', '', '2026-12-20'));
  expect(await page.evaluate(() => S.tasks.find((t) => t.id === 'tkb').due)).toBe('2026-12-20');

  // Cmd+K stays in sync with new actions & availability
  await page.evaluate(() => {
    S.avail.push({
      id: 'av_cmd',
      who: 'Sofea',
      type: 'Exam',
      start: '2026-12-22',
      end: '',
      av: 'Unavailable',
      rem: '',
    });
  });
  await page.keyboard.press('Control+k');
  await page.fill('#cmd_q', 'Weekly update');
  await expect(page.locator('#cmd_r')).toContainText('Weekly update digest');
  await page.fill('#cmd_q', 'Board view');
  await expect(page.locator('#cmd_r')).toContainText('Switch tasks to Board view');
  await page.fill('#cmd_q', 'Sofea');
  await expect(page.locator('#cmd_r')).toContainText('Sofea — Unavailable (Exam)');
  await page.fill('#cmd_q', 'Roadmap');
  await expect(page.locator('#cmd_r')).toContainText('Open 2026/27 Tenure Roadmap');
  await page.fill('#cmd_q', 'Matrix');
  await expect(page.locator('#cmd_r')).toContainText('Open Sponsor × Initiative Matrix');
  await page.keyboard.press('Escape');
});

test('Dashboard quick filter chips, Initiative Roadmap, and Sponsor Matrix work', async ({ page }) => {
  // Feature 5: Dashboard quick filter chips & in-place Due this week KPI
  await expect(page.locator('.dchips')).toBeVisible();
  await page.locator('.dchip', { hasText: 'High priority' }).click();
  await expect(page.locator('.dchip', { hasText: 'High priority' })).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.dchip-clr').click();
  await page.locator('.tl-btn', { hasText: 'Due this week' }).click();
  await expect(page.locator('.tl-btn', { hasText: 'Due this week' })).toHaveClass(/active/);

  // Feature 2: 2026/27 Tenure Roadmap
  await page.evaluate(() => (location.hash = 'inits'));
  await page.getByRole('button', { name: 'Roadmap' }).click();
  await expect(page.locator('.rm-bar')).not.toHaveCount(0);
  await expect(page.locator('.rm-heat .rm-hc')).toHaveCount(28);
  await page.getByRole('button', { name: 'List' }).click();

  // Feature 1: Sponsor x Initiative Matrix
  await page.evaluate(() => (location.hash = 'spons'));
  await page.getByRole('button', { name: 'Matrix' }).click();
  await expect(page.locator('table.mx')).toBeVisible();
  await page.locator('.mx-add').first().click();
  await expect(page.locator('#dlg')).toContainText('Add initiative engagement');
  await page.keyboard.press('Escape');
});
