// @vitest-environment jsdom
// The view sheet drops three lines (member id, must change password, session) and the edit sheet
// reads like the add sheet: no label on any line, a placeholder on every control, a leading icon
// that opens that field's hint sheet, and a status picker beside the role picker. The five lines
// written once at creation stay locked and never travel, even after the lock is cracked open.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import Members from '../pages/Members';
import { MEMBER_HINTS } from '../lib/hintSheets';

const account = (id, name, role, status) => ({
  id,
  name,
  first_name: name.split(' ')[0],
  last_name: name.split(' ')[1],
  login_id: name.toLowerCase().replace(' ', '.'),
  role,
  status,
  must_change_credentials: id === 4,
  phone: `0170000000${id}`,
  email: `${name.split(' ')[0].toLowerCase()}${id}@test.local`,
  nid: `19901111111${id}`,
  short_address: `House ${id}, Road ${id}`,
  session_membership: id === 2
    ? { session_id: 7, joined_on: '2026-12-01', left_on: null, is_active: true }
    : null,
  password: 'Secret@9999',
});

const USERS = [
  account(1, 'Ruma Akter', 'ORG_ADMIN', 'ACTIVE'),
  account(2, 'Karim Uddin', 'MANAGER', 'ACTIVE'),
  account(4, 'Nadia Islam', 'MEMBER', 'INACTIVE'),
];

const SESSION = {
  user: {
    id: 1,
    name: 'Ruma Akter',
    role: 'ORG_ADMIN',
    canteen_id: 3,
    canteen_name: 'Green Leaf Canteen',
    canteen_slogan: null,
    canteen_logo: null,
    canteen_initial: 'G',
  },
  must_change_credentials: false,
  allowed_modules: [],
  setup_completed: true,
  dashboard: '/admin/members',
  subscription: null,
};

const EDIT_FIELDS = [
  ['First name', 'First name'],
  ['Last name', 'Last name'],
  ['User id', 'User id'],
  ['Password', 'Password'],
  ['NID', 'NID (optional)'],
  ['Phone', 'Phone number'],
  ['Email', 'Email (optional)'],
  ['Short address', 'Short address'],
];

let calls;
let users;

function mockFetch() {
  calls = [];
  users = USERS.map((user) => ({ ...user }));
  globalThis.fetch = vi.fn((url, options = {}) => {
    const path = String(url);
    const method = options.method ?? 'GET';
    const body = options.body === undefined ? undefined : JSON.parse(options.body);
    calls.push({ path, method, body: options.body });

    const answer = (payload, status = 200) => Promise.resolve({
      ok: status < 400,
      status,
      text: () => Promise.resolve(JSON.stringify(payload)),
    });

    if (path.endsWith('/auth/me')) return answer(SESSION);
    if (path.endsWith('/admin/users') && method === 'GET') return answer({ users });
    if (/\/admin\/users\/\d+$/.test(path) && method === 'PATCH') {
      // the api answers with the account as it now stands, and the page reloads the roster
      users = users.map((user) => (user.id === Number(path.split('/').pop())
        ? { ...user, ...body }
        : user));
      return answer({ user: { id: Number(path.split('/').pop()) } });
    }
    return answer({});
  });
}

/** The one checker every test ends with: three rows, three bare icons a row, no dropdown, no label. */
function oneChecker(container) {
  const rows = [...container.querySelectorAll('.table-wrap tbody tr')];
  expect(rows.length, 'two roster accounts are rows').toBe(2);
  for (const row of rows) {
    expect(row.querySelectorAll('.row-icon'), 'three bare row icons').toHaveLength(3);
    expect(row.querySelectorAll('select'), 'the table carries no dropdown').toHaveLength(0);
  }
  const sheet = container.querySelector('.member-modal');
  if (sheet) {
    expect(sheet.querySelectorAll('label'), 'no line of a sheet carries a label').toHaveLength(0);
  }
}

async function openMembers() {
  mockFetch();
  const out = render(
    h(AuthProvider, null, h(MemoryRouter, { initialEntries: ['/admin/members'] }, h(Members))),
  );
  await screen.findByText('Karim Uddin');
  return out;
}

async function openEditSheet(name) {
  const out = await openMembers();
  fireEvent.click(out.container.querySelector(`[aria-label="Update ${name}"]`));
  return { ...out, sheet: out.container.querySelector('.member-modal') };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('the member details sheet', () => {
  it('drops the member id, the must-change flag and the session', async () => {
    const { container } = await openMembers();

    fireEvent.click(container.querySelector('[aria-label="View Karim Uddin"]'));
    const sheet = container.querySelector('.member-modal');
    expect(sheet, 'the view sheet is up').toBeTruthy();
    expect(within(sheet).getByText('Member details')).toBeTruthy();

    const terms = [...sheet.querySelectorAll('dt')].map((node) => node.textContent.trim());
    expect(terms).toEqual([
      'Full name',
      'First name',
      'Last name',
      'User id',
      'Email',
      'Phone',
      'NID',
      'Short address',
      'Role',
      'Status',
    ]);
    for (const dropped of ['Member id', 'Must change password', 'Session']) {
      expect(terms, `${dropped} is gone`).not.toContain(dropped);
    }

    // the values that belonged to those three lines are gone as well
    const values = [...sheet.querySelectorAll('dd')].map((node) => node.textContent.trim());
    expect(values, 'the member id is not printed').not.toContain('2');
    expect(values, 'no must-change answer').not.toContain('Yes');
    expect(values, 'no must-change answer').not.toContain('No');
    expect(sheet.textContent, 'the session is not printed').not.toContain('Session 7');
    expect(sheet.textContent, 'the join date is not printed').not.toContain('2026-12-01');
    expect(sheet.textContent, 'the password is never printed').not.toContain('Secret@9999');

    // the facts the sheet keeps are still there
    const karim = users.find((user) => user.name === 'Karim Uddin');
    for (const value of [karim.name, karim.login_id, karim.email, karim.phone, karim.nid, karim.short_address]) {
      expect(within(sheet.querySelector('dl')).getByText(value), `${value} stays on the sheet`).toBeTruthy();
    }
    expect(within(sheet.querySelector('dl')).getByText('Manager'), 'the role is written out').toBeTruthy();
    expect(within(sheet).getByText('Active'), 'the status is written out').toBeTruthy();
    expect(sheet.querySelectorAll('input, select, textarea'), 'nothing is editable here').toHaveLength(0);

    oneChecker(container);
  });

  it('reads on a big sheet: the photo, name and role centred, then the ten facts in two columns', async () => {
    const { container } = await openMembers();
    fireEvent.click(container.querySelector('[aria-label="View Karim Uddin"]'));
    const sheet = container.querySelector('.member-modal');
    expect(sheet.querySelector('.member-modal-card').classList.contains('member-modal-wide'), 'the big sheet').toBe(true);
    expect(sheet.querySelector('.vf-hero-wide .vf-who strong').textContent, 'the full name centred under the photo').toBe('Karim Uddin');
    expect(sheet.querySelector('.vf-hero-wide .vf-who span').textContent, 'the role centred under the name').toBe('Manager');
    expect(sheet.querySelector('.vf-grid'), 'the facts in a grid').not.toBeNull();
    expect(sheet.querySelectorAll('.vf-grid > .vf-cell'), 'ten fact cards, five rows of two').toHaveLength(10);
    const css = readFileSync(resolve(process.cwd(), 'src/components/viewFacts.css'), 'utf8');
    expect(css).toMatch(/\.vf-grid \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  });

  it('prints the same ten facts for an inactive member with no session', async () => {
    const { container } = await openMembers();

    fireEvent.click(container.querySelector('[aria-label="View Nadia Islam"]'));
    const sheet = container.querySelector('.member-modal');

    expect([...sheet.querySelectorAll('dt')].map((node) => node.textContent.trim())).toEqual([
      'Full name',
      'First name',
      'Last name',
      'User id',
      'Email',
      'Phone',
      'NID',
      'Short address',
      'Role',
      'Status',
    ]);
    expect(within(sheet.querySelector('dl')).getByText('Member')).toBeTruthy();
    expect(within(sheet).getByText('Inactive')).toBeTruthy();
    expect(sheet.textContent, 'no session line and no dash for one').not.toContain('Session');

    oneChecker(container);
  });
});

describe('the edit sheet form', () => {
  it('carries no label: every line has a placeholder behind its leading hint icon', async () => {
    const { sheet } = await openEditSheet('Karim Uddin');

    expect(sheet.querySelectorAll('label'), 'no label stands on any line').toHaveLength(0);
    expect(sheet.classList.contains('member-modal'), 'the sheet is the wide one').toBe(true);
    expect(sheet.querySelector('.member-modal-card').className).toContain('member-modal-wide');

    for (const [label, placeholder] of EDIT_FIELDS) {
      const control = within(sheet).getByLabelText(label);
      expect(control.tagName, `${label} is an input`).toBe('INPUT');
      expect(control.getAttribute('placeholder'), `${label} says what it takes`).toBe(placeholder);
      expect(control.closest('.field').querySelector('.field-icon'), `${label} carries a hint icon`)
        .not.toBeNull();
    }

    for (const [label, placeholder] of [['Role', null], ['Status', null]]) {
      const control = within(sheet).getByLabelText(label);
      expect(control.tagName, `${label} is a select`).toBe('SELECT');
      if (placeholder === null) {
        expect(control.getAttribute('placeholder'), `${label} is a picker, not a line`).toBeNull();
      }
      expect(control.closest('.field').querySelector('.field-icon'), `${label} carries a hint icon`)
        .not.toBeNull();
    }

    oneChecker(sheet.parentElement);
  });

  it('opens the matching hint sheet from every leading icon', async () => {
    const { container, sheet } = await openEditSheet('Karim Uddin');

    const keys = ['first_name', 'last_name', 'login_id', 'password', 'nid', 'phone', 'email', 'short_address', 'role', 'status'];
    expect(keys.length, 'one hint per control').toBe(sheet.querySelectorAll('.field-icon').length);

    for (const key of keys) {
      const icon = sheet.querySelector(`[aria-label="${MEMBER_HINTS[key].title} help"]`);
      expect(icon, `the ${key} icon stands on the sheet`).not.toBeNull();
      fireEvent.click(icon);

      const hint = container.querySelector('.auth-overlay');
      expect(hint, `the ${key} hint sheet opened`).not.toBeNull();
      expect(within(hint).getByText(MEMBER_HINTS[key].title), `${key} hint title`).toBeTruthy();
      expect(hint.querySelectorAll('li').length, `${key} hint lines`).toBe(MEMBER_HINTS[key].points.length);

      // the hint sheet closes alone: the edit sheet stays under it with its values untouched
      fireEvent.click(hint.querySelector('.auth-overlay-close'));
      expect(container.querySelector('.auth-overlay'), 'the hint sheet closed').toBeNull();
      expect(within(sheet).getByLabelText('Phone').value, 'the phone value is untouched').toBe('01700000002');
    }

    oneChecker(container);
  });

  it('offers the status picker beside the locked role picker and sends the status alone', async () => {
    const { sheet } = await openEditSheet('Karim Uddin');

    const status = within(sheet).getByLabelText('Status');
    expect(status.tagName, 'status is a picker').toBe('SELECT');
    expect([...status.options].map((option) => option.textContent), 'the two statuses read out')
      .toEqual(['Active', 'Inactive']);
    expect(status.value, 'the account opens on its own status').toBe('ACTIVE');

    expect(within(sheet).getByLabelText('Role').disabled, 'the role picker beside it is locked').toBe(true);

    fireEvent.change(status, { target: { value: 'INACTIVE' } });
    fireEvent.change(within(sheet).getByLabelText('Short address'), { target: { value: 'House 9, Lake Road' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(calls.some((call) => call.method === 'PATCH')).toBe(true));
    const patch = calls.find((call) => call.method === 'PATCH');
    expect(patch.path).toContain('/api/admin/users/2');
    expect(JSON.parse(patch.body)).toEqual({
      phone: '01700000002',
      email: 'karim2@test.local',
      short_address: 'House 9, Lake Road',
      status: 'INACTIVE',
    });

    // the reloaded roster shows the account disabled and still the manager
    const rowOf = (name) => [...sheet.parentElement.querySelectorAll('.table-wrap tbody tr')]
      .find((row) => row.textContent.includes(name));
    await waitFor(() => expect(rowOf('Karim Uddin').textContent, 'the row reads Inactive now')
      .toContain('Inactive'));
    const karimRow = rowOf('Karim Uddin');
    expect(karimRow.textContent, 'the role column still reads Manager').toContain('Manager');
    expect(karimRow.querySelector('select'), 'the role column is still plain text').toBeNull();
    expect(calls.filter((call) => call.method === 'PATCH'), 'one save, one call').toHaveLength(1);

    oneChecker(sheet.parentElement);
  });

  it('opens on each account\'s own status', async () => {
    const { container } = await openMembers();

    fireEvent.click(container.querySelector('[aria-label="Update Nadia Islam"]'));
    const sheet = container.querySelector('.member-modal');
    expect(within(sheet).getByLabelText('Status').value, 'the inactive account opens on Inactive')
      .toBe('INACTIVE');

    fireEvent.click(sheet.querySelector('.member-modal-close'));
    fireEvent.click(container.querySelector('[aria-label="Update Karim Uddin"]'));
    const again = container.querySelector('.member-modal');
    expect(within(again).getByLabelText('Status').value, 'the active account opens on Active')
      .toBe('ACTIVE');

    oneChecker(container);
  });

  it('keeps the five locked lines unsent even after their lock is cracked open', async () => {
    const { sheet } = await openEditSheet('Karim Uddin');

    const locked = {
      'First name': 'Hacked',
      'Last name': 'Name',
      'User id': 'stolen.id',
      'Password': 'Injected@123',
      'NID': '9999999999999',
    };
    for (const [label, value] of Object.entries(locked)) {
      const control = within(sheet).getByLabelText(label);
      expect(control.disabled, `${label} opens locked`).toBe(true);
      expect(control.readOnly, `${label} opens read only`).toBe(true);
      control.removeAttribute('disabled');
      control.removeAttribute('readonly');
      fireEvent.change(control, { target: { value } });
    }

    // the role picker is locked too; prised open, a picked role still stays on the page
    const role = within(sheet).getByLabelText('Role');
    expect(role.disabled, 'Role opens locked').toBe(true);
    role.removeAttribute('disabled');
    fireEvent.change(role, { target: { value: 'MEMBER' } });

    fireEvent.click(within(sheet).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(calls.some((call) => call.method === 'PATCH')).toBe(true));

    const sent = JSON.parse(calls.find((call) => call.method === 'PATCH').body);
    expect(Object.keys(sent).sort(), 'only the four editable names travel')
      .toEqual(['email', 'phone', 'short_address', 'status']);
    for (const value of Object.values(locked)) {
      expect(JSON.stringify(sent), `${value} never travels`).not.toContain(value);
    }
    expect(sent.phone, 'the untouched phone still travels as stored').toBe('01700000002');
    expect(sent.status, 'the untouched status still travels as stored').toBe('ACTIVE');

    oneChecker(sheet.parentElement);
  });

  it('leaves the roster untouched when the sheet is closed without saving', async () => {
    const { container, sheet } = await openEditSheet('Karim Uddin');

    fireEvent.change(within(sheet).getByLabelText('Status'), { target: { value: 'INACTIVE' } });
    fireEvent.click(sheet.querySelector('.member-modal-close'));

    expect(container.querySelector('.member-modal'), 'the cross closed the sheet').toBeNull();
    expect(calls.filter((call) => call.method === 'PATCH'), 'nothing was saved').toHaveLength(0);

    fireEvent.click(container.querySelector('[aria-label="Update Karim Uddin"]'));
    const again = container.querySelector('.member-modal');
    expect(within(again).getByLabelText('Status').value, 'the sheet reopens on the stored status')
      .toBe('ACTIVE');

    oneChecker(container);
  });
});
