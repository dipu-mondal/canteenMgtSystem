// @vitest-environment jsdom
// Members Management: the page's new name, the four numbers above it, the add sheet that asks for
// the name in two parts with a phone and a short address (email and NID optional, role opening on
// Member, a temporary password handed back once), the role switch on a row, and the edit sheet
// that may only touch the phone, the email, the address and the role.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import Members from '../pages/Members';

const SESSION = {
  user: { id: 1, name: 'Ruma Akter', role: 'ORG_ADMIN' },
  role: 'ORG_ADMIN',
  canteen_name: 'Green Leaf Canteen',
  canteen_logo_url: null,
  must_change_credentials: false,
  setup_completed: true,
  allowed_modules: ['ORG_ADMIN'],
  subscription: { subscription_status: 'FREE_WINDOW', login_blocked: false },
};

/** The administrator's own row, one manager, one plain member who has not replaced the temp password. */
const ROSTER = [
  {
    id: 1, name: 'Ruma Akter', first_name: 'Ruma', last_name: 'Akter', login_id: 'org.admin',
    role: 'ORG_ADMIN', status: 'ACTIVE', must_change_credentials: false,
    phone: '01700000000', email: 'org@test.local', nid: null, short_address: null, session_membership: null,
  },
  {
    id: 2, name: 'Karim Uddin', first_name: 'Karim', last_name: 'Uddin', login_id: 'karim.uddin',
    role: 'MANAGER', status: 'ACTIVE', must_change_credentials: false,
    phone: '01711111111', email: 'karim@test.local', nid: '1990111111111', short_address: 'House 1, Road 2',
    session_membership: { is_active: true },
  },
  {
    id: 3, name: 'Ruma Sultana', first_name: 'Ruma', last_name: 'Sultana', login_id: 'ruma.sultana',
    role: 'MEMBER', status: 'INACTIVE', must_change_credentials: true,
    phone: '01722222222', email: null, nid: null, short_address: 'House 2, Road 3', session_membership: null,
  },
];

const CREATED = {
  user: { id: 9, name: 'Nadia Islam', first_name: 'Nadia', last_name: 'Islam', role: 'MEMBER', login_id: 'nadia.islam', must_change_credentials: true },
  temporary_credentials: { login_id: 'nadia.islam', password: 'Temp@1234' },
};

let calls;

function mockFetch() {
  calls = [];
  globalThis.fetch = vi.fn((url, options = {}) => {
    const path = String(url);
    const method = options.method ?? 'GET';
    calls.push({ path, method, body: options.body });

    const answer = (body, status = 200) => Promise.resolve({
      ok: status < 400,
      status,
      text: () => Promise.resolve(JSON.stringify(body)),
    });

    if (path.endsWith('/auth/me')) return answer(SESSION);
    if (path.endsWith('/admin/users') && method === 'GET') return answer({ users: ROSTER });
    if (path.endsWith('/admin/users') && method === 'POST') return answer(CREATED, 201);
    if (/\/admin\/users\/\d+$/.test(path) && method === 'PATCH') {
      const id = Number(path.split('/').pop());
      return answer({ user: { id, role: 'MANAGER' } });
    }
    return answer({});
  });
}

/** The one checker: the numbers above the table agree with the roster rows below it. */
function oneChecker(container, users = ROSTER) {
  const roster = users.filter((user) => ['MEMBER', 'MANAGER'].includes(user.role));
  const stat = (label) => {
    const node = [...container.querySelectorAll('.stat')]
      .find((el) => el.querySelector('.stat-label')?.textContent === label);
    return node ? Number(node.querySelector('strong').textContent) : null;
  };

  expect(stat('Total Members'), 'Total Members counts every manager and member').toBe(roster.length);
  expect(stat('Managers'), 'Managers counts the managers').toBe(roster.filter((u) => u.role === 'MANAGER').length);
  expect(stat('Members'), 'Members counts the plain members').toBe(roster.filter((u) => u.role === 'MEMBER').length);
  expect(stat('Active'), 'Active counts the accounts that may sign in').toBe(roster.filter((u) => u.status === 'ACTIVE').length);

  const rows = [...container.querySelectorAll('tbody tr')];
  expect(rows.length, 'one row per account the admin added').toBe(roster.length);

  const seen = new Set();
  for (const [index, row] of rows.entries()) {
    const cells = [...row.querySelectorAll('td')];
    expect(cells, 'the row carries one cell per column').toHaveLength(7);
    expect(cells[0].textContent, 'the serial column counts the rows from one').toBe(String(index + 1));

    const name = cells[1].textContent;
    const user = roster.find((u) => u.name === name);
    expect(user, `row ${name} belongs to the roster`).toBeTruthy();
    expect(seen.has(name), `${name} is listed once`).toBe(false);
    seen.add(name);

    expect(row.querySelector('select'), `${name} carries no dropdown on the row`).toBeNull();
    expect(cells[4].textContent.trim(), `${name} prints its role as a word`)
      .toBe(user.role === 'MANAGER' ? 'Manager' : 'Member');

    const icons = [...cells[6].querySelectorAll('[role="button"]')];
    expect(icons.map((icon) => icon.getAttribute('aria-label')), `${name} carries the view, update and reset icons`)
      .toEqual([`View ${name}`, `Update ${name}`, `Reset password of ${name}`]);
    expect(cells[6].querySelectorAll('button'), `${name} carries no button in the actions`).toHaveLength(0);
  }
  expect(seen.size, 'every account the admin added is on the table').toBe(roster.length);
}

async function open() {
  mockFetch();
  const out = render(
    h(AuthProvider, null, h(MemoryRouter, { initialEntries: ['/admin/members'] }, h(Members))),
  );
  await screen.findByText('Karim Uddin');
  return out;
}

/** The add form lives in a sheet that the Add New Member button opens. */
async function openAddSheet(container) {
  fireEvent.click(screen.getByRole('button', { name: 'Add New Member' }));
  await waitFor(() => expect(container.querySelector('.member-modal')).not.toBeNull());
  return container.querySelector('.member-modal');
}

const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => window.localStorage.clear());

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Members Management', () => {
  it('carries the two card heads and the four numbers of the roster', async () => {
    const { container } = await open();

    expect(screen.getByText('Member statistics'), 'the summary card is headed Member statistics').toBeTruthy();
    expect(screen.getByText('Added members'), 'the table card is headed Added members').toBeTruthy();
    expect(screen.queryByText('Members and roles'), 'the old title is gone').toBeNull();
    oneChecker(container);
  });

  it('the add form asks for the name in two parts, a phone and a short address', async () => {
    const { container } = await open();
    await openAddSheet(container);

    for (const label of ['First name', 'Last name', 'Phone', 'Short address']) {
      expect(screen.getByLabelText(label).required, `${label} is required`).toBe(true);
    }
    for (const label of ['Email (optional)', 'NID (optional)']) {
      expect(screen.getByLabelText(label).required, `${label} is optional`).toBe(false);
    }

    // a new account always joins as an active member: neither is asked for
    expect(screen.queryByLabelText('Role'), 'no role field').toBeNull();
    expect(screen.queryByLabelText('Status'), 'no status field').toBeNull();

    oneChecker(container);
  });

  it('adding a member sends both name parts and lands on a plain success notice', async () => {
    const { container } = await open();
    await openAddSheet(container);

    fill('First name', 'Nadia');
    fill('Last name', 'Islam');
    fill('Phone', '01733333333');
    fill('Short address', 'House 7, College Road');
    fill('Email (optional)', 'nadia.islam@test.local');
    fill('NID (optional)', '1995555555555');
    fireEvent.click(screen.getByRole('button', { name: 'Add member' }));

    await screen.findByText('The account is created.');

    const post = calls.find((call) => call.method === 'POST');
    expect(post, 'the add form sent the account').toBeTruthy();
    expect(post.path).toContain('/api/admin/users');
    expect(JSON.parse(post.body), 'every field of the form travels').toEqual({
      first_name: 'Nadia',
      last_name: 'Islam',
      phone: '01733333333',
      short_address: 'House 7, College Road',
      email: 'nadia.islam@test.local',
      nid: '1995555555555',
      login_id: '',
      password: '',
      role: 'MEMBER',
      status: 'ACTIVE',
    });

    expect(screen.getByText('The account is created.'), 'the success sheet carries the notice alone').toBeTruthy();
    expect(container.textContent, 'no login id is echoed on the success sheet').not.toContain('nadia.islam');
    expect(container.textContent, 'no password is echoed on the success sheet').not.toContain('Temp@1234');
    expect(container.querySelector('.member-modal'), 'the add sheet closes once the save lands').toBeNull();

    // the next add opens a clean form
    await openAddSheet(container);
    expect(screen.getByLabelText('First name').value, 'the form is empty for the next member').toBe('');

    oneChecker(container);
  });

  it('the role on a row is a word and the edit sheet shows it locked', async () => {
    const { container } = await open();

    expect(container.querySelector('.table-wrap select'), 'no dropdown anywhere on the table').toBeNull();
    const row = [...container.querySelectorAll('.table-wrap tbody tr')]
      .find((tr) => tr.textContent.includes('Ruma Sultana'));
    expect(row.children[4].textContent.trim(), 'the role column prints the role').toBe('Member');

    fireEvent.click(container.querySelector('[aria-label="Update Ruma Sultana"]'));
    const sheet = container.querySelector('.member-modal');
    const select = within(sheet).getByLabelText('Role');
    expect(select.disabled, 'the edit sheet shows the role but cannot change it').toBe(true);
    expect(select.value, 'the role the member holds').toBe('MEMBER');
    fireEvent.click(sheet.querySelector('button[type="submit"]'));

    await waitFor(() => expect(calls.some((call) => call.method === 'PATCH')).toBe(true));

    const patch = calls.find((call) => call.method === 'PATCH');
    expect(patch.path, 'the update went to that member').toContain('/api/admin/users/3');
    expect(Object.keys(JSON.parse(patch.body)), 'the role never travels').not.toContain('role');

    expect(calls.filter((call) => call.method === 'PATCH').length, 'one account, one call').toBe(1);
    oneChecker(container);
  });

  it('the edit sheet locks the name parts and the NID and saves only the other five', async () => {
    const { container } = await open();

    fireEvent.click(container.querySelector('[aria-label="Update Karim Uddin"]'));
    const dialog = container.querySelector('.member-modal');
    expect(dialog, 'the edit sheet is up').toBeTruthy();

    const locked = {
      'First name': 'Karim',
      'Last name': 'Uddin',
      NID: '1990111111111',
    };
    for (const [label, value] of Object.entries(locked)) {
      const input = within(dialog).getByLabelText(label);
      expect(input.value, `${label} shows the stored value`).toBe(value);
      expect(input.disabled, `${label} cannot be typed into`).toBe(true);
      expect(input.readOnly, `${label} is read only`).toBe(true);
    }
    expect(within(dialog).getByLabelText('Role').disabled, 'Role is locked on the update sheet').toBe(true);
    for (const label of ['Phone', 'Email', 'Short address', 'Status']) {
      expect(within(dialog).getByLabelText(label).disabled, `${label} stays editable`).toBe(false);
    }

    fireEvent.change(within(dialog).getByLabelText('Phone'), { target: { value: '+8801799999999' } });
    fireEvent.change(within(dialog).getByLabelText('Email'), { target: { value: 'karim.new@test.local' } });
    fireEvent.change(within(dialog).getByLabelText('Short address'), { target: { value: 'House 9, Lake Road' } });
    fireEvent.change(within(dialog).getByLabelText('Status'), { target: { value: 'INACTIVE' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(calls.some((call) => call.method === 'PATCH')).toBe(true));

    const patch = calls.find((call) => call.method === 'PATCH');
    expect(patch.path, 'the change went to the account that was opened').toContain('/api/admin/users/2');
    expect(Object.keys(JSON.parse(patch.body)).sort(), 'only the four editable fields travel')
      .toEqual(['email', 'phone', 'short_address', 'status']);
    expect(JSON.parse(patch.body)).toEqual({
      phone: '+8801799999999',
      email: 'karim.new@test.local',
      short_address: 'House 9, Lake Road',
      status: 'INACTIVE',
    });

    expect(container.querySelector('.member-modal'), 'the saved sheet waits for its cross').not.toBeNull();
    fireEvent.click(container.querySelector('.member-modal-close'));
    expect(container.querySelector('.member-modal'), 'the cross takes the sheet down').toBeNull();
    oneChecker(container);
  });

  it('the sidebar and the dashboard link point at the page by its new name', () => {
    const layout = readFileSync(resolve(process.cwd(), 'src/components/Layout.jsx'), 'utf8');
    const dashboard = readFileSync(resolve(process.cwd(), 'src/pages/AdminDashboard.jsx'), 'utf8');

    expect(layout, 'the sidebar entry is renamed').toContain("{ to: '/admin/members', label: 'Members Management'");
    expect(layout, 'no bare Members entry is left').not.toContain("label: 'Members'");
    expect(dashboard, 'the dashboard shortcut is renamed').toContain("{ to: '/admin/members', label: 'Members Management'");
  });

  it('the cross of the edit sheet closes it and saves nothing', async () => {
    const { container } = await open();

    fireEvent.click(container.querySelector('[aria-label="Update Karim Uddin"]'));
    const dialog = container.querySelector('.member-modal');
    expect(dialog).toBeTruthy();

    // a change made and then thrown away never reaches the api
    fireEvent.change(within(dialog).getByLabelText('Phone'), { target: { value: '00000000000' } });
    fireEvent.click(container.querySelector('.member-modal-close'));

    expect(container.querySelector('.member-modal'), 'the sheet is down').toBeNull();
    expect(calls.filter((call) => call.method === 'PATCH').length, 'nothing was sent').toBe(0);
    oneChecker(container);
  });
});
