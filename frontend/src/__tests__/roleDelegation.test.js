// @vitest-environment jsdom
// Role delegation: the Org Admin picks the canteen's manager from the roster. Every role has a
// term, so the roster shows a Role start and a Role end column. The Action column carries icons,
// not buttons. The delegate icon opens a small date sheet with a From and a To date: From is today
// or a later day, never a past one; To is a future day after From. From today hands the role over
// at once and the server moves the old manager back to member (one manager at a time). A later
// From schedules the handover: nothing changes until that day, the summary names the next
// manager, and the scheduled row's icon cancels the handover. The
// manager's row can give the role up. An inactive account cannot take the role.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import RoleDelegation from '../pages/RoleDelegation';
import { RESULT_MESSAGES } from '../lib/resultMessages';

const account = (id, name, role, status, started = '2026-12-01', ends = null) => ({
  id,
  name,
  login_id: name.toLowerCase().replace(' ', '.'),
  role,
  status,
  phone: `0170000000${id}`,
  role_started_on: started,
  role_ends_on: ends,
});

const ROSTER = () => [
  account(1, 'Ruma Akter', 'ORG_ADMIN', 'ACTIVE'),
  account(2, 'Karim Uddin', 'MANAGER', 'ACTIVE', '2026-12-01', '2026-12-31'),
  account(4, 'Nadia Islam', 'MEMBER', 'ACTIVE', '2026-11-15', '2027-12-21'),
  account(3, 'Ruma Sultana', 'MEMBER', 'INACTIVE', '2026-10-01', '2026-11-30'),
];

const SESSION = {
  user: { id: 1, name: 'Ruma Akter', role: 'ORG_ADMIN', canteen_id: 3, canteen_name: 'Green Leaf Canteen' },
  must_change_credentials: false,
  allowed_modules: [],
  setup_completed: true,
  dashboard: '/admin/role-delegation',
  subscription: null,
};

const TODAY = '2026-12-26';
const TOMORROW = '2026-12-27';
// the canteen's subscription runs to this day: an active member's role ends with it
const COVERAGE = '2027-12-21';

const respond = (body, status = 200) => ({
  ok: status < 400,
  status,
  text: () => Promise.resolve(JSON.stringify(body)),
});
const answer = (body, status = 200) => Promise.resolve(respond(body, status));

let calls;
let roster;

function mockFetch({ users = ROSTER(), patchStatus = 200 } = {}) {
  calls = [];
  roster = users;

  globalThis.fetch = vi.fn((url, options = {}) => {
    const path = String(url);
    const method = options.method ?? 'GET';
    calls.push({ path, method, body: options.body });

    if (path.endsWith('/auth/me')) return answer(SESSION);
    if (path.endsWith('/admin/users') && method === 'GET') return answer({ users: roster });

    if (/\/admin\/users\/\d+\/scheduled-role$/.test(path) && method === 'DELETE') {
      const id = Number(path.match(/\/admin\/users\/(\d+)\//)[1]);
      roster = roster.map((user) => (user.id === id
        ? { ...user, scheduled_role_starts_on: null, scheduled_role_ends_on: null }
        : user));
      return answer({ user: roster.find((user) => user.id === id) });
    }

    if (/\/admin\/users\/\d+$/.test(path) && method === 'PATCH') {
      if (patchStatus >= 400) return answer({ message: 'The role could not be changed.' }, patchStatus);
      const id = Number(path.match(/\/admin\/users\/(\d+)$/)[1]);
      const body = JSON.parse(options.body ?? '{}');
      // a later start only schedules the handover: every role stays as it is until that day
      if (body.role === 'MANAGER' && body.role_started_on > TODAY) {
        roster = roster.map((user) => ({
          ...user,
          scheduled_role_starts_on: user.id === id ? body.role_started_on : null,
          scheduled_role_ends_on: user.id === id ? body.role_ends_on : null,
        }));
        return answer({ scheduled: true, user: roster.find((user) => user.id === id) });
      }
      // the server's rule: one manager at a time, and every role change starts a new term
      if (body.role === 'MANAGER') {
        roster = roster.map((user) => (user.role === 'MANAGER' && user.id !== id
          ? { ...user, role: 'MEMBER', role_started_on: TODAY, role_ends_on: COVERAGE }
          : user));
        roster = roster.map((user) => (user.id === id
          ? { ...user, role: 'MANAGER', role_started_on: body.role_started_on, role_ends_on: body.role_ends_on }
          : user));
      } else if (body.role === 'MEMBER') {
        roster = roster.map((user) => (user.id === id
          ? { ...user, role: 'MEMBER', role_started_on: TODAY, role_ends_on: COVERAGE }
          : user));
      }
      return answer({ user: roster.find((user) => user.id === id) });
    }

    return answer({});
  });
}

async function open(options = {}) {
  mockFetch(options);
  const out = render(
    h(AuthProvider, null, h(MemoryRouter, { initialEntries: ['/admin/role-delegation'] }, h(RoleDelegation))),
  );
  await waitFor(() => expect(out.container.querySelector('.delegation-current')).not.toBeNull());
  return out;
}

const cells = (row) => [...row.querySelectorAll('td')].map((td) => td.textContent.trim());
const rowOf = (container, name) => [...container.querySelectorAll('.table-wrap tbody tr')]
  .find((row) => row.querySelectorAll('td')[1]?.textContent === name);

// name, role, start, end — read by name, so row order does not matter
const termsOnScreen = (container) => [...container.querySelectorAll('.table-wrap tbody tr')]
  .map((row) => { const c = cells(row); return [c[1], c[3], c[4], c[5]]; })
  .sort(([a], [b]) => a.localeCompare(b));

const patches = () => calls.filter((call) => call.method === 'PATCH');

const summaryCards = (container) => [...container.querySelectorAll('.delegation-current .stat')]
  .map((card) => [card.querySelector('.stat-label').textContent, card.querySelector('strong').textContent]);

async function openDateSheet(container, name) {
  await waitFor(() => expect(rowOf(container, name)).toBeTruthy());
  fireEvent.click(screen.getByRole('button', { name: `Make ${name} manager` }));
  return screen.findByRole('dialog', { name: 'Delegate manager' });
}

const setDate = (sheet, label, value) => fireEvent.change(within(sheet).getByLabelText(label), { target: { value } });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T10:00:00') });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('the role delegation roster', () => {
  it('shows every roster account with its role start and role end', async () => {
    const { container } = await open();

    const head = [...container.querySelectorAll('.table-wrap thead th')].map((th) => th.textContent);
    expect(head, 'two term columns after the role').toEqual(
      ['Sl', 'Fullname', 'Phone', 'Role', 'Role start', 'Role end', 'Status', 'Action'],
    );
    expect(termsOnScreen(container)).toEqual([
      ['Karim Uddin', 'Manager', '2026-12-01', '2026-12-31'],
      ['Nadia Islam', 'Member', '2026-11-15', COVERAGE],
      ['Ruma Sultana', 'Member', '2026-10-01', '2026-11-30'],
    ]);
    expect(container.querySelector('.table-wrap').textContent, 'the admin is not on the roster').not.toContain('Ruma Akter');
    expect(container.textContent, 'the roster says, in two short sentences, how a role ends').toContain(
      'One manager at a time: delegating moves the current manager back to member. A role ends on its Role end date.',
    );
    expect(container.querySelector('.delegation-current').textContent, 'the manager and the end of the term')
      .toContain('Karim Uddin');
    expect(container.querySelector('.delegation-current').textContent).toContain('2026-12-31');
  });

  it('puts icons in the Action column, never buttons', async () => {
    const { container } = await open();
    await waitFor(() => expect(rowOf(container, 'Nadia Islam')).toBeTruthy());

    const actions = [...container.querySelectorAll('.table-wrap tbody td.row-actions')];
    expect(actions.length).toBe(3);
    for (const cell of actions) {
      expect(cell.querySelector('button'), 'no button in the action column').toBeNull();
      for (const icon of cell.querySelectorAll('.row-icon')) {
        expect(icon.querySelector('svg'), 'each action is an icon').not.toBeNull();
      }
    }
    expect(screen.getByRole('button', { name: 'Make Nadia Islam manager' }).className).toContain('row-icon');
    expect(screen.getByRole('button', { name: 'Remove Karim Uddin as manager' }).className).toContain('row-icon');
  });

  it('opens the date sheet with From today and an empty To, and the cross changes nothing', async () => {
    const { container } = await open();
    const sheet = await openDateSheet(container, 'Nadia Islam');

    expect(sheet.textContent, 'the sheet names the new manager').toContain('Nadia Islam');
    expect(sheet.textContent, 'and the manager who goes back to member').toContain('Karim Uddin');
    const from = within(sheet).getByLabelText('From');
    const to = within(sheet).getByLabelText('To');
    expect([from.type, to.type], 'two date fields').toEqual(['date', 'date']);
    expect(from.value, 'From starts on today').toBe(TODAY);
    expect(to.value, 'To waits for the admin').toBe('');
    expect(from.min, 'From is never a past day').toBe(TODAY);
    expect(from.max, 'a later day may be picked').toBe('');
    expect(to.min, 'To is always a future day: tomorrow at the earliest').toBe(TOMORROW);
    setDate(sheet, 'From', '2027-01-10');
    expect(to.min, 'and always after From').toBe('2027-01-11');
    setDate(sheet, 'From', TODAY);

    // the fields print no label: their names live in aria-label and the hover title
    expect(sheet.querySelectorAll('.delegation-form label'), 'no printed field labels').toHaveLength(0);
    expect([from.title, to.title], 'the names show on hover').toEqual(['From', 'To']);

    // one answer only, Delegate, as wide as the fields; the cross on top is the way out
    const form = sheet.querySelector('.delegation-form');
    const buttons = [...form.querySelectorAll('button')];
    expect(buttons.map((button) => button.textContent), 'no Cancel button at the foot').toEqual(['Delegate']);
    expect(buttons[0].className).toContain('delegation-submit');
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rule = (css.match(/(?:^|\})\s*\.delegation-submit\s*\{([^}]*)\}/) ?? [])[1] ?? '';
    expect(rule, 'as wide as the fields').toMatch(/width:\s*100%/);

    fireEvent.click(sheet.querySelector('.auth-overlay-close'));
    expect(screen.queryByRole('dialog', { name: 'Delegate manager' })).toBeNull();
    expect(patches(), 'nothing was sent').toHaveLength(0);
  });

  it('hands the role over with both dates, and the old manager goes back to member', async () => {
    const { container } = await open();
    const sheet = await openDateSheet(container, 'Nadia Islam');

    setDate(sheet, 'To', '2027-01-31');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Delegate' }));

    await waitFor(() => expect(patches()).toHaveLength(1));
    expect(patches()[0].path).toContain('/api/admin/users/4');
    expect(JSON.parse(patches()[0].body), 'the role and its term travel').toEqual({
      role: 'MANAGER', role_started_on: TODAY, role_ends_on: '2027-01-31',
    });

    await screen.findByText(RESULT_MESSAGES.roleDelegate.success);
    await waitFor(() => expect(termsOnScreen(container)).toEqual([
      ['Karim Uddin', 'Member', TODAY, COVERAGE],
      ['Nadia Islam', 'Manager', TODAY, '2027-01-31'],
      ['Ruma Sultana', 'Member', '2026-10-01', '2026-11-30'],
    ]));
    expect(termsOnScreen(container).filter(([, role]) => role === 'Manager'), 'one manager at a time').toHaveLength(1);
  });

  it('marks only the wrong date field: From for a missing or past day, To for a missing day or one not in the future or not after From', async () => {
    const { container } = await open();
    const sheet = await openDateSheet(container, 'Nadia Islam');
    const send = () => fireEvent.click(within(sheet).getByRole('button', { name: 'Delegate' }));
    // an error prints nothing: the field it belongs to takes the red mark, the other stays plain
    const marks = () => ['From', 'To'].map((label) => within(sheet).getByLabelText(label).getAttribute('aria-invalid'));
    const expectMarks = (expected, why) => {
      expect(marks(), why).toEqual(expected);
      expect(within(sheet).queryByRole('alert'), 'no message line').toBeNull();
      expect(sheet.querySelector('.delegation-error'), 'no error element').toBeNull();
    };

    expect(marks(), 'nothing is marked before a try').toEqual(['false', 'false']);

    send();
    expectMarks(['false', 'true'], 'a missing To marks To only');

    setDate(sheet, 'From', '2027-01-10');
    expect(marks(), 'changing From leaves the To mark').toEqual(['false', 'true']);
    setDate(sheet, 'To', '2027-01-10');
    expect(marks(), 'changing To lifts its own mark').toEqual(['false', 'false']);
    send();
    expectMarks(['false', 'true'], 'a To that is not after From marks To');

    setDate(sheet, 'To', '2027-01-31');
    setDate(sheet, 'From', '2026-12-25');
    send();
    expectMarks(['true', 'false'], 'a past From marks From only');

    setDate(sheet, 'From', TODAY);
    setDate(sheet, 'To', TODAY);
    send();
    expectMarks(['false', 'true'], 'a To that is not in the future marks To');

    setDate(sheet, 'From', '2026-12-25');
    setDate(sheet, 'To', '');
    send();
    expectMarks(['true', 'true'], 'two wrong fields carry a mark each');

    setDate(sheet, 'From', TODAY);
    setDate(sheet, 'To', TOMORROW);
    expect(marks(), 'fixed dates clear both marks').toEqual(['false', 'false']);

    expect(patches(), 'nothing was sent').toHaveLength(0);
  });

  it('paints a marked date field like a wrong login field, and keeps no error line style', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const body = (css.match(/(?:^|\})\s*\.delegation-form \.field input\[aria-invalid='true'\]\s*\{([^}]*)\}/) ?? [])[1] ?? '';
    expect(body, 'the red edge').toMatch(/border-color:\s*var\(--auth-error\)/);
    expect(body, 'the pale red wash of the login form').toMatch(/--field-plate:\s*#fdf4f4/);
    expect(css, 'the error line is gone from the sheet').not.toMatch(/\.delegation-error\b/);
  });

  it('schedules a later handover: no role changes yet, and the summary names the next manager', async () => {
    const { container } = await open();
    const sheet = await openDateSheet(container, 'Nadia Islam');

    setDate(sheet, 'From', '2027-01-01');
    setDate(sheet, 'To', '2027-01-31');
    expect(sheet.textContent, 'the sheet says when the handover happens').toContain(
      'Nadia Islam becomes the manager on 2027-01-01. Karim Uddin stays manager until then.',
    );
    fireEvent.click(within(sheet).getByRole('button', { name: 'Delegate' }));

    await waitFor(() => expect(patches()).toHaveLength(1));
    expect(JSON.parse(patches()[0].body)).toEqual({
      role: 'MANAGER', role_started_on: '2027-01-01', role_ends_on: '2027-01-31',
    });

    await screen.findByText(RESULT_MESSAGES.roleSchedule.success);
    await waitFor(() => expect(screen.getByRole('button', { name: "Cancel Nadia Islam's handover" })).toBeTruthy());
    expect(termsOnScreen(container).map(([name, role]) => [name, role]), 'every role stays until that day').toEqual([
      ['Karim Uddin', 'Manager'],
      ['Nadia Islam', 'Member'],
      ['Ruma Sultana', 'Member'],
    ]);
    expect(screen.queryByRole('button', { name: 'Make Nadia Islam manager' }), 'the scheduled row offers a cancel instead').toBeNull();
    expect(screen.getByRole('button', { name: "Cancel Nadia Islam's handover" }).className).toContain('row-icon');
  });

  it('cancels the scheduled handover from its row', async () => {
    const scheduled = ROSTER().map((user) => (user.id === 4
      ? { ...user, scheduled_role_starts_on: '2027-01-01', scheduled_role_ends_on: '2027-01-31' }
      : user));
    await open({ users: scheduled });

    fireEvent.click(screen.getByRole('button', { name: "Cancel Nadia Islam's handover" }));
    const sheet = await screen.findByRole('dialog', { name: 'Cancel handover' });
    expect(sheet.textContent).toContain('Karim Uddin stays manager');
    // like the Delegate sheet: one full-width answer, no Keep button; the cross keeps the handover
    const answers = [...sheet.querySelectorAll('button:not(.auth-overlay-close)')];
    expect(answers.map((button) => button.textContent), 'no Keep button').toEqual(['Cancel handover']);
    expect(answers[0].className).toContain('delegation-submit');

    fireEvent.click(sheet.querySelector('.auth-overlay-close'));
    expect(screen.queryByRole('dialog', { name: 'Cancel handover' }), 'the cross closes the sheet').toBeNull();
    expect(calls.filter((call) => call.method === 'DELETE'), 'and keeps the handover').toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: "Cancel Nadia Islam's handover" }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Cancel handover' })).getByRole('button', { name: 'Cancel handover' }));

    await waitFor(() => expect(calls.filter((call) => call.method === 'DELETE')).toHaveLength(1));
    expect(calls.find((call) => call.method === 'DELETE').path).toContain('/api/admin/users/4/scheduled-role');
    await screen.findByText(RESULT_MESSAGES.roleCancel.success);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Make Nadia Islam manager' })).toBeTruthy());
  });

  it('lets the manager give the role up, leaving no manager', async () => {
    const { container } = await open();
    await waitFor(() => expect(rowOf(container, 'Karim Uddin')).toBeTruthy());

    expect(screen.queryByRole('button', { name: 'Make Karim Uddin manager' })).toBeNull();
    // the icon removes the role straight away: no Remove manager sheet asks first
    fireEvent.click(screen.getByRole('button', { name: 'Remove Karim Uddin as manager' }));
    expect(screen.queryByRole('dialog', { name: 'Remove manager' }), 'no confirmation sheet').toBeNull();

    await waitFor(() => expect(patches()).toHaveLength(1));
    expect(patches()[0].path).toContain('/api/admin/users/2');
    expect(JSON.parse(patches()[0].body)).toEqual({ role: 'MEMBER' });

    await screen.findByText(RESULT_MESSAGES.roleRemove.success);
    await waitFor(() => expect(container.querySelector('.delegation-current').textContent).toContain('No manager yet'));
  });

  it('heads the page with Role delegation summary and five summary cards in one row', async () => {
    const { container } = await open();

    expect(screen.getByRole('heading', { name: 'Role delegation summary' })).toBeTruthy();
    // the term runs through 31 December: today, the 26th, counts, so six days are left
    expect(summaryCards(container)).toEqual([
      ['Manager', 'Karim Uddin'],
      ['Manager since', '2026-12-01'],
      ['Manager until', '2026-12-31'],
      ['Days left', '6'],
      ['Eligible', '1'],
    ]);
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const grid = (css.match(/(?:^|\})\s*\.stats\.delegation-current\s*\{([^}]*)\}/) ?? [])[1] ?? '';
    expect(grid, 'five cards a row').toMatch(/grid-template-columns:\s*repeat\(5,/);
  });

  it('shows a dash for Manager since when there is no manager', async () => {
    const none = await open({ users: [account(1, 'Ruma Akter', 'ORG_ADMIN', 'ACTIVE')] });
    expect(Object.fromEntries(summaryCards(none.container))['Manager since']).toBe('—');
  });

  it('counts the last day of the role as one day left', async () => {
    const lastDay = ROSTER().map((user) => (user.id === 2 ? { ...user, role_ends_on: TODAY } : user));
    const { container } = await open({ users: lastDay });
    expect(Object.fromEntries(summaryCards(container))['Days left']).toBe('1');
  });

  it('shows a dash for days left when the role has no end or there is no manager', async () => {
    const openEnded = ROSTER().map((user) => (user.id === 2 ? { ...user, role_ends_on: null } : user));
    const first = await open({ users: openEnded });
    expect(Object.fromEntries(summaryCards(first.container))['Days left']).toBe('—');
    cleanup();

    const none = await open({ users: [account(1, 'Ruma Akter', 'ORG_ADMIN', 'ACTIVE')] });
    expect(Object.fromEntries(summaryCards(none.container))['Days left']).toBe('—');
  });

  it("locks every action on a deactivated row, the manager's own included", async () => {
    const inactiveManager = ROSTER().map((user) => (user.id === 2 ? { ...user, status: 'INACTIVE' } : user));
    const { container } = await open({ users: inactiveManager });
    await waitFor(() => expect(rowOf(container, 'Karim Uddin')).toBeTruthy());

    expect(screen.queryByRole('button', { name: 'Remove Karim Uddin as manager' }), 'no live remove icon').toBeNull();
    for (const name of ['Karim Uddin', 'Ruma Sultana']) {
      const icons = [...rowOf(container, name).querySelectorAll('.row-icon')];
      expect(icons.length, `${name} still shows its icon`).toBe(1);
      expect(icons[0].getAttribute('aria-disabled'), `${name} icon is locked`).toBe('true');
      expect(icons[0].hasAttribute('tabindex'), `${name} icon cannot be focused`).toBe(false);
      expect(icons[0].getAttribute('title')).toBe('Activate the account first');
      fireEvent.click(icons[0]);
      fireEvent.keyDown(icons[0], { key: 'Enter' });
    }
    expect(screen.queryByRole('dialog'), 'a locked icon opens nothing').toBeNull();
    expect(patches()).toHaveLength(0);
  });

  it('does not offer the role to an inactive account', async () => {
    const { container } = await open();
    await waitFor(() => expect(rowOf(container, 'Ruma Sultana')).toBeTruthy());

    expect(screen.queryByRole('button', { name: 'Make Ruma Sultana manager' })).toBeNull();
    const locked = rowOf(container, 'Ruma Sultana').querySelector('.row-icon');
    expect(locked.getAttribute('aria-disabled'), 'the icon is shown locked').toBe('true');
    expect(locked.getAttribute('title')).toBe('Activate the account first');
    fireEvent.click(locked);
    expect(screen.queryByRole('dialog'), 'a locked icon opens nothing').toBeNull();
  });

  it('keeps every role as it was when the server refuses', async () => {
    const { container } = await open({ patchStatus: 422 });
    const sheet = await openDateSheet(container, 'Nadia Islam');
    setDate(sheet, 'To', '2027-01-31');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Delegate' }));

    await screen.findByText('The role could not be changed.');
    expect(termsOnScreen(container).map(([name, role]) => [name, role])).toEqual([
      ['Karim Uddin', 'Manager'],
      ['Nadia Islam', 'Member'],
      ['Ruma Sultana', 'Member'],
    ]);
  });

  it('says so when the roster is empty', async () => {
    const { container } = await open({ users: [account(1, 'Ruma Akter', 'ORG_ADMIN', 'ACTIVE')] });

    expect(container.querySelector('.delegation-current').textContent).toContain('No manager yet');
    expect(container.textContent).toContain('Add members on Members Management');
  });
});
