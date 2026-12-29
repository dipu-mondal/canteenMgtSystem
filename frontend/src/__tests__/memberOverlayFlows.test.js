// @vitest-environment jsdom
// Three behaviours the admin asked for on the Added members page: a password reset waits on the
// pending sheet and then shows the new password straight on an info sheet (no success sheet), an
// added member lands on a plain success notice with no login id or password echoed back, and a
// roster carries one manager — promoting one account drops every other manager to member.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import Members from '../pages/Members';

const account = (id, name, role, status) => ({
  id,
  name,
  first_name: name.split(' ')[0],
  last_name: name.split(' ')[1],
  login_id: name.toLowerCase().replace(' ', '.'),
  role,
  status,
  must_change_credentials: false,
  phone: `0170000000${id}`,
  email: `${name.split(' ')[0].toLowerCase()}${id}@test.local`,
  nid: `19901111111${id}`,
  short_address: `House ${id}, Road ${id}`,
  session_membership: null,
});

const ROSTER = () => [
  account(1, 'Ruma Akter', 'ORG_ADMIN', 'ACTIVE'),
  account(2, 'Karim Uddin', 'MANAGER', 'ACTIVE'),
  account(4, 'Nadia Islam', 'MEMBER', 'ACTIVE'),
  account(3, 'Ruma Sultana', 'MEMBER', 'INACTIVE'),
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

/** A fetched answer in the shape the api helper reads: a status, and the body as text. */
const respond = (body, status = 200) => ({
  ok: status < 400,
  status,
  text: () => Promise.resolve(JSON.stringify(body)),
});

const answer = (body, status = 200) => Promise.resolve(respond(body, status));

const RESET_BODY = {
  user: { id: 4, name: 'Nadia Islam', login_id: 'nadia.islam', role: 'MEMBER', status: 'ACTIVE', must_change_credentials: true },
  temporary_credentials: { login_id: 'nadia.islam', password: 'Reset@5678' },
};

let calls;
let roster;
let resetHolder;
let created;

function mockFetch({ resetStatus = 200 } = {}) {
  calls = [];
  roster = ROSTER();
  resetHolder = null;
  created = null;

  globalThis.fetch = vi.fn((url, options = {}) => {
    const path = String(url);
    const method = options.method ?? 'GET';
    calls.push({ path, method, body: options.body });

    if (path.endsWith('/auth/me')) return answer(SESSION);

    if (path.endsWith('/admin/users') && method === 'GET') return answer({ users: roster });

    if (path.endsWith('/admin/users') && method === 'POST') {
      created = {
        user: { id: 9, name: 'Hero Honda', login_id: 'hero_honda', role: 'MEMBER', status: 'ACTIVE' },
        temporary_credentials: { login_id: 'hero_honda', password: 'Herohonda@2026' },
      };
      return answer(created, 201);
    }

    if (/\/admin\/users\/\d+\/reset-password$/.test(path) && method === 'POST') {
      if (resetStatus >= 400) return answer({ message: 'No' }, resetStatus);
      // a deferred answer so the pending sheet can be seen before anything lands
      return new Promise((resolve) => {
        resetHolder = resolve;
      });
    }

    if (/\/admin\/users\/\d+$/.test(path) && method === 'PATCH') {
      const id = Number(path.match(/\/admin\/users\/(\d+)$/)[1]);
      const { role } = JSON.parse(options.body ?? '{}');

      // the server's rule: handing the role to one account takes it from every other manager
      if (role === 'MANAGER') {
        roster = roster.map((user) => (user.role === 'MANAGER' ? { ...user, role: 'MEMBER' } : user));
      }

      roster = roster.map((user) => (user.id === id ? { ...user, role: role ?? user.role } : user));
      return answer({ user: roster.find((user) => user.id === id) });
    }

    return answer({});
  });
}

/** The rule that has to hold after every step: one manager at most, and it is one whole row off. */
function oneChecker(container) {
  const rows = [...container.querySelectorAll('.table-wrap tbody tr')];
  const managers = rows.filter((row) => row.querySelectorAll('td')[4].textContent.trim() === 'Manager');
  expect(managers.length, 'never more than one manager on the roster').toBeLessThanOrEqual(1);
  for (const row of rows) {
    expect(['Member', 'Manager'], 'every row prints a role word').toContain(
      row.querySelectorAll('td')[4].textContent.trim(),
    );
  }
  expect(container.querySelector('.note.warning'), 'no warning container on the page').toBeNull();
}

async function openMembers(options = {}) {
  mockFetch(options);
  const out = render(
    h(AuthProvider, null, h(MemoryRouter, { initialEntries: ['/admin/members'] }, h(Members))),
  );
  await screen.findByText('Karim Uddin');
  return out;
}

// read by name, not by row order: the table lists the newest account on top, which this file does
// not care about, only who holds which role
const rolesOnScreen = (container) => [...container.querySelectorAll('.table-wrap tbody tr')]
  .map((row) => [row.querySelectorAll('td')[1].textContent, row.querySelectorAll('td')[4].textContent.trim()])
  .sort(([a], [b]) => a.localeCompare(b));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('the reset password icon', () => {
  it('waits on the pending sheet, then shows the new password straight on an info sheet', async () => {
    const { container } = await openMembers();

    fireEvent.click(container.querySelector('[aria-label="Reset password of Nadia Islam"]'));

    // the request is still on its way: the pending sheet stands alone
    const pending = await screen.findByText('Please wait.');
    expect(pending.closest('.auth-overlay'), 'the pending sheet is up while the reset travels').not.toBeNull();
    expect(screen.getByText(/Saving the account\./), 'the pending sheet carries its line').toBeTruthy();
    expect(screen.queryByText(/SUCCESS !/), 'nothing has succeeded yet').toBeNull();

    expect(resetHolder, 'the reset was actually sent').toBeTypeOf('function');
    resetHolder(respond(RESET_BODY));

    const line = await screen.findByText('Reset@5678');
    expect(line.className, 'the new password stands on a line of its own').toBe('cred-value');
    expect(screen.getByText('nadia.islam').className, 'the user id stands on its own line').toBe('cred-value');
    expect([...document.querySelectorAll('.cred-row .cred-label')].map((label) => label.textContent), 'user id above the password')
      .toEqual(['User ID', 'Temporary password']);
    expect(line.closest('.auth-overlay'), 'it is an overlay of its own').not.toBeNull();
    expect(screen.getByText('New password', { selector: 'p' }), 'the info sheet is named for it').toBeTruthy();
    expect(screen.queryByText(/SUCCESS !/), 'the success sheet is skipped on a reset').toBeNull();
    expect(screen.queryByText('Please wait.'), 'the pending sheet is gone').toBeNull();

    // the cross closes the info sheet and the password leaves with it
    fireEvent.click(container.querySelector('.auth-overlay-close'));
    expect(screen.queryByText(/Reset@5678/), 'the password leaves with the info sheet').toBeNull();

    oneChecker(container);
  });

  it('raises the failure sheet and no info sheet when the reset is refused', async () => {
    const { container } = await openMembers({ resetStatus: 403 });

    fireEvent.click(container.querySelector('[aria-label="Reset password of Nadia Islam"]'));

    await screen.findByText(/FAILED !/);
    expect(screen.getByText('The password could not be reset. Please try again.'), 'the failure line is shown')
      .toBeTruthy();
    expect(container.querySelector('.auth-overlay-close'), 'the failure sheet has its cross').not.toBeNull();
    expect(screen.queryByText('New password', { selector: 'p' }), 'no info sheet on a failed reset').toBeNull();

    oneChecker(container);
  });
});

describe('adding a member', () => {
  it('lands on a plain success notice and echoes no login id or password', async () => {
    const { container } = await openMembers();

    fireEvent.click(screen.getByRole('button', { name: /Add new member/i }));
    await screen.findByLabelText('First name');

    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Hero' } });
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Honda' } });
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '01700000009' } });
    fireEvent.change(screen.getByLabelText('Short address'), { target: { value: 'House 9, Road 9' } });
    fireEvent.change(screen.getByLabelText('User id'), { target: { value: 'hero_honda' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Herohonda@2026' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add member' }));

    const notice = await screen.findByText('The account is created.');
    expect(created, 'the account was actually sent').toBeTruthy();
    expect(notice.closest('.auth-overlay'), 'the notice stands on the success sheet').not.toBeNull();
    expect(container.querySelector('.member-modal'), 'the add sheet closes on success').toBeNull();

    // the typed user id and password are never echoed back on the success sheet
    const sheet = notice.closest('.auth-overlay');
    expect(sheet.textContent, 'no login id on the success sheet').not.toContain('hero_honda');
    expect(sheet.textContent, 'no password on the success sheet').not.toContain('Herohonda@2026');
    expect(sheet.textContent, 'only the success notice').toContain('The account is created.');

    oneChecker(container);
  });
});

describe('the role on the update sheet', () => {
  it('shows the role locked, and a save leaves every role on the roster as it was', async () => {
    const { container } = await openMembers();
    const before = [
      ['Karim Uddin', 'Manager'],
      ['Nadia Islam', 'Member'],
      ['Ruma Sultana', 'Member'],
    ];
    expect(rolesOnScreen(container), 'the roster opens with one manager').toEqual(before);

    for (const [name, role] of [['Nadia Islam', 'MEMBER'], ['Karim Uddin', 'MANAGER']]) {
      fireEvent.click(container.querySelector(`[aria-label="Update ${name}"]`));
      await screen.findByText('Edit member', { selector: 'h2' });

      const picker = screen.getByLabelText('Role');
      expect(picker.disabled, `${name}'s role cannot be changed here`).toBe(true);
      expect(picker.value, `and it shows the role ${name} holds`).toBe(role);

      fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
      await waitFor(() => expect(calls.filter((call) => call.method === 'PATCH').length).toBeGreaterThan(0));
      const patch = calls.filter((call) => call.method === 'PATCH').pop();
      expect(Object.keys(JSON.parse(patch.body)), 'the role never travels with an update').not.toContain('role');

      fireEvent.click(container.querySelector('.member-modal-close'));
    }

    await waitFor(() => expect(rolesOnScreen(container), 'nobody changed role').toEqual(before));
    oneChecker(container);
  });
});
