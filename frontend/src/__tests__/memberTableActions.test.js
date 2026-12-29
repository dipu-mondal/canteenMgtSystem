// @vitest-environment jsdom
// Three corrections the admin asked for on the Added members table: the Role column prints the
// role as a word (never a dropdown), the Actions column holds three bare icons (view, update,
// reset password) and no button at all, and the title inside a member sheet carries no rule
// under it.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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

const USERS = [
  account(1, 'Ruma Akter', 'ORG_ADMIN', 'ACTIVE'),
  account(2, 'Karim Uddin', 'MANAGER', 'ACTIVE'),
  account(4, 'Nadia Islam', 'MEMBER', 'ACTIVE'),
  account(3, 'Ruma Sultana', 'MEMBER', 'INACTIVE'),
];

const RESET = {
  user: { id: 4, name: 'Nadia Islam', login_id: 'nadia.islam', role: 'MEMBER', status: 'ACTIVE', must_change_credentials: true },
  temporary_credentials: { login_id: 'nadia.islam', password: 'Reset@5678' },
};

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

const CSS_SOURCE = () => readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');

/** The declarations of the one rule a selector opens in the stylesheet. */
const ruleFor = (selector) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const found = CSS_SOURCE().match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`));
  return found ? found[1] : '';
};

const declarations = (selector) => ruleFor(selector).split(';').map((part) => part.trim()).filter(Boolean);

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
    if (path.endsWith('/admin/users') && method === 'GET') return answer({ users: USERS });
    if (/\/admin\/users\/\d+\/reset-password$/.test(path) && method === 'POST') return answer(RESET);
    if (/\/admin\/users\/\d+$/.test(path) && method === 'PATCH') return answer({ user: { id: 2 } });
    return answer({});
  });
}

/** The one checker: every row prints its role as a word and holds the three icons and no button. */
function oneChecker(container) {
  const rows = [...container.querySelectorAll('.table-wrap tbody tr')];
  expect(rows.length, 'only the accounts the admin added are rows').toBe(3);

  for (const row of rows) {
    const cells = [...row.querySelectorAll('td')];
    const name = cells[1].textContent;

    expect(cells[4].querySelector('select, input'), `${name} has no control in the Role column`).toBeNull();
    expect(['Member', 'Manager'], `${name} prints a role word`).toContain(cells[4].textContent.trim());

    expect(cells[6].querySelectorAll('button'), `${name} holds no button in the actions`).toHaveLength(0);
    expect([...cells[6].querySelectorAll('.row-icon')].map((icon) => icon.getAttribute('aria-label')),
      `${name} holds the three icons`).toEqual([`View ${name}`, `Update ${name}`, `Reset password of ${name}`]);
  }

  expect(container.querySelectorAll('.table-wrap select'), 'no dropdown anywhere on the table').toHaveLength(0);
}

async function openMembers() {
  mockFetch();
  const out = render(
    h(AuthProvider, null, h(MemoryRouter, { initialEntries: ['/admin/members'] }, h(Members))),
  );
  await screen.findByText('Karim Uddin');
  return out;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('the Added members table', () => {
  it('prints the role as a word: the role column carries no dropdown', async () => {
    const { container } = await openMembers();

    // read by name, not by row order: the table lists the newest account on top, which this file
    // does not care about, only who holds which role
    const roles = [...container.querySelectorAll('.table-wrap tbody tr')]
      .map((row) => [row.querySelectorAll('td')[1].textContent, row.querySelectorAll('td')[4].textContent.trim()])
      .sort(([a], [b]) => a.localeCompare(b));
    expect(roles, 'every row prints its own role').toEqual([
      ['Karim Uddin', 'Manager'],
      ['Nadia Islam', 'Member'],
      ['Ruma Sultana', 'Member'],
    ]);

    oneChecker(container);
  });

  it('holds three bare icons in the actions — view, update, reset password — and no button', async () => {
    const { container } = await openMembers();

    for (const row of container.querySelectorAll('.table-wrap tbody tr')) {
      const cell = row.querySelectorAll('td')[6];
      for (const icon of cell.querySelectorAll('.row-icon')) {
        const label = icon.getAttribute('aria-label');
        expect(icon.tagName, `${label} is a bare span, not a page button`).toBe('SPAN');
        expect(icon.getAttribute('role'), `${label} is pressable`).toBe('button');
        expect(icon.getAttribute('tabindex'), `${label} is reachable by keyboard`).toBe('0');
        expect(icon.querySelector('svg'), `${label} is drawn as an icon`).not.toBeNull();
        expect(icon.textContent.trim(), `${label} carries no words`).toBe('');
      }
    }

    expect(declarations('.row-icon'), 'the row icon is painted as a quiet bare icon')
      .toEqual(expect.arrayContaining(['background: transparent', 'border: 0', 'cursor: pointer']));
    oneChecker(container);
  });

  it('the reset icon posts to that one account and shows the new password on the info sheet', async () => {
    const { container } = await openMembers();

    fireEvent.click(container.querySelector('[aria-label="Reset password of Nadia Islam"]'));

    await waitFor(() => expect(calls.some((call) => call.path.includes('reset-password'))).toBe(true));
    const post = calls.find((call) => call.path.includes('reset-password'));
    expect(post.method, 'the reset is a POST').toBe('POST');
    expect(post.path, 'the reset went to that one account').toContain('/api/admin/users/4/reset-password');
    expect(calls.filter((call) => call.path.includes('reset-password')), 'one account, one call').toHaveLength(1);

    const line = await screen.findByText('Reset@5678');
    expect(line.className, 'the new password stands on a line of its own').toBe('cred-value');
    expect(screen.getByText('nadia.islam').className, 'the user id stands on its own line').toBe('cred-value');
    expect([...document.querySelectorAll('.cred-row .cred-label')].map((label) => label.textContent), 'user id above the password')
      .toEqual(['User ID', 'Temporary password']);
    expect(screen.getByText('New password', { selector: 'p' }), 'the info sheet is named for it').toBeTruthy();
    expect(screen.queryByText(/SUCCESS !/), 'a reset skips the success sheet').toBeNull();
    expect(container.querySelector('.member-modal'), 'no member sheet is left open').toBeNull();
    expect(container.querySelector('.note.warning'), 'no warning note on the page').toBeNull();

    const after = container.querySelectorAll('.table-wrap tbody tr').length;
    expect(after, 'the table is still the roster').toBe(3);
    oneChecker(container);
  });

  it('the reset icon answers the keyboard too', async () => {
    const { container } = await openMembers();

    fireEvent.keyDown(container.querySelector('[aria-label="Reset password of Nadia Islam"]'), { key: 'Enter' });

    await waitFor(() => expect(calls.some((call) => call.path.includes('reset-password'))).toBe(true));
    oneChecker(container);
  });

  it('a failed reset prints the failure line and leaves the password alone', async () => {
    mockFetch();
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
      if (path.endsWith('/admin/users') && method === 'GET') return answer({ users: USERS });
      if (path.includes('reset-password')) {
        return answer({ message: 'This user cannot be changed here.' }, 403);
      }
      return answer({});
    });

    const { container } = render(
      h(AuthProvider, null, h(MemoryRouter, { initialEntries: ['/admin/members'] }, h(Members))),
    );
    await screen.findByText('Karim Uddin');

    fireEvent.click(container.querySelector('[aria-label="Reset password of Nadia Islam"]'));

    await screen.findByText(/FAILED !/);
    expect(screen.getByText(/The password could not be reset/).textContent,
      'the failure names the work that failed').toContain('The password could not be reset');
    expect(screen.queryByText(/Reset@5678/), 'no password was handed over').toBeNull();
    oneChecker(container);
  });
});

describe('the title inside a member sheet', () => {
  it('carries no rule under it on any of the three sheets', async () => {
    const { container } = await openMembers();

    const titleRule = declarations('.member-modal-title');
    expect(titleRule, 'the sheet title declares no bottom border')
      .toContain('border-bottom: 0');
    expect(ruleFor('.member-modal-title'), 'no border is drawn under the title')
      .not.toMatch(/border-bottom:\s*[1-9]/);

    // the same for the titles of the three sheets as they stand on the page
    const open = (label) => {
      fireEvent.click(container.querySelector(`[aria-label="${label}"]`));
      return container.querySelector('.member-modal .member-modal-title');
    };

    fireEvent.click(screen.getByRole('button', { name: 'Add New Member' }));
    await waitFor(() => expect(container.querySelector('.member-modal')).not.toBeNull());
    expect(container.querySelector('.member-modal .member-modal-title').textContent).toBe('Add new member');
    fireEvent.click(container.querySelector('[aria-label="Close the add sheet"]'));

    expect(open('View Karim Uddin').textContent, 'the view sheet is titled').toBe('Member details');
    fireEvent.click(container.querySelector('[aria-label="Close the view sheet"]'));

    expect(open('Update Karim Uddin').textContent, 'the edit sheet is titled').toBe('Edit member');
    fireEvent.click(container.querySelector('[aria-label="Close the edit sheet"]'));

    expect(container.querySelector('.member-modal'), 'every sheet is closed again').toBeNull();
    oneChecker(container);
  });
});
