// @vitest-environment jsdom
// The Added members table, second pass: the three row icons stand a little further apart, the
// view sheet prints the member facts but never the password, the member id, the must-change flag
// or the session, and the edit sheet opens at 600px label-free with placeholders behind leading
// hint icons — its name parts, user id, password and NID are shown but locked, so a value typed
// into one of them after cracking the disabled attribute open never leaves the page.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
  must_change_credentials: id === 4,
  phone: `0170000000${id}`,
  email: `${name.split(' ')[0].toLowerCase()}${id}@test.local`,
  nid: `19901111111${id}`,
  short_address: `House ${id}, Road ${id}`,
  session_membership: null,
  // a careless payload would leak it; the sheet must never print it
  password: 'Secret@9999',
});

const KARIM_MEMBERSHIP = {
  session_id: 7,
  joined_on: '2026-12-01',
  left_on: null,
  is_active: true,
};

const USERS = [
  account(1, 'Ruma Akter', 'ORG_ADMIN', 'ACTIVE'),
  { ...account(2, 'Karim Uddin', 'MANAGER', 'ACTIVE'), session_membership: KARIM_MEMBERSHIP },
  account(4, 'Nadia Islam', 'MEMBER', 'ACTIVE'),
  account(5, 'Ruma Sultana', 'MEMBER', 'ACTIVE'),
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

const CSS_SOURCE = () => readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');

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
    if (/\/admin\/users\/\d+$/.test(path) && method === 'PATCH') return answer({ user: { id: 2 } });
    return answer({});
  });
}

/** The one checker every test ends with: three rows, three bare icons a row, no button, no dropdown. */
function oneChecker(container) {
  const rows = [...container.querySelectorAll('.table-wrap tbody tr')];
  expect(rows.length, 'three accounts are rows').toBe(3);

  for (const row of rows) {
    const cells = [...row.querySelectorAll('td')];
    expect(cells[4].querySelector('select, input'), 'the Role column carries no control').toBeNull();
    expect(cells[6].querySelectorAll('button'), 'the actions hold no button').toHaveLength(0);
    expect(cells[6].querySelectorAll('.row-icon'), 'the actions hold three icons').toHaveLength(3);
  }

  // the row icons keep a clear gap: the right margin is wider than the old 8px
  const margin = declarations('.row-icon').find((part) => part.startsWith('margin:'));
  expect(margin, 'the icon keeps a gap on its right').toMatch(/^margin:/);
  const tokens = margin.replace(/^margin:\s*/, '').split(/\s+/);
  const rightGap = Number((tokens[1] ?? '0').replace('px', ''));
  expect(rightGap, 'the gap between two row icons is wider than 8px').toBeGreaterThanOrEqual(12);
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

describe('the row icons breathe', () => {
  it('sets a wider right margin on a row icon than the old 8px', async () => {
    const { container } = await openMembers();

    expect(declarations('.row-icon'), 'the row icon declares its own gap')
      .toEqual(expect.arrayContaining(['margin: 0 14px 0 0']));
    expect(ruleFor('.row-actions'), 'the actions cell keeps the icons on one line').toContain('white-space: nowrap');

    oneChecker(container);
  });
});

describe('the view sheet', () => {
  it('prints the member facts, bar the password and the three dropped lines', async () => {
    const { container } = await openMembers();

    fireEvent.click(container.querySelector('[aria-label="View Karim Uddin"]'));
    const sheet = container.querySelector('.member-modal');
    expect(sheet, 'the view sheet is up').toBeTruthy();

    const karim = USERS.find((user) => user.name === 'Karim Uddin');
    for (const value of [
      karim.name,
      karim.first_name,
      karim.last_name,
      karim.login_id,
      karim.email,
      karim.phone,
      karim.nid,
      karim.short_address,
    ]) {
      expect(within(sheet.querySelector('dl')).getByText(value), `${value} is on the view sheet`).toBeTruthy();
    }

    expect(within(sheet.querySelector('dl')).getByText('Manager'), 'the role is written out').toBeTruthy();
    expect(within(sheet).getByText('Active'), 'the status is written out').toBeTruthy();

    const terms = [...sheet.querySelectorAll('dt')].map((node) => node.textContent.trim());
    expect(terms, 'every fact carries its own name').toEqual([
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
    expect(terms, 'no field is named Password').not.toContain('Password');
    expect(sheet.textContent, 'the password value itself is never printed').not.toContain('Secret@9999');
    expect(sheet.querySelectorAll('input, select, textarea'), 'nothing on the view sheet is editable')
      .toHaveLength(0);

    oneChecker(container);
  });

  it('keeps the member id, the must-change flag and the session off the sheet', async () => {
    const { container } = await openMembers();

    fireEvent.click(container.querySelector('[aria-label="View Karim Uddin"]'));
    const sheet = container.querySelector('.member-modal');

    const terms = [...sheet.querySelectorAll('dt')].map((node) => node.textContent.trim());
    for (const dropped of ['Member id', 'Must change password', 'Session']) {
      expect(terms, `${dropped} is gone`).not.toContain(dropped);
    }
    expect(within(sheet).queryByText('Yes'), 'no must-change answer is left behind').toBeNull();
    expect(within(sheet).queryByText('No'), 'no must-change answer is left behind').toBeNull();
    expect(sheet.textContent, 'the session the account stands on is not printed')
      .not.toContain('Session 7');
    expect(sheet.textContent, 'the joined and left dates are not printed')
      .not.toContain('joined 2026-12-01');
    // Karim's id is 2 and no other fact of his prints that bare digit
    const values = [...sheet.querySelectorAll('dd')].map((node) => node.textContent.trim());
    expect(values, 'the member id itself is not printed').not.toContain('2');

    fireEvent.click(container.querySelector('[aria-label="View Nadia Islam"]'));
    const nadia = container.querySelector('.member-modal');
    expect(nadia.querySelectorAll('select, input'), 'the second sheet is read only too').toHaveLength(0);
    expect([...nadia.querySelectorAll('dt')].map((node) => node.textContent.trim()),
      'the same ten facts stand for every member').toEqual(terms);

    oneChecker(container);
  });
});

describe('the edit sheet', () => {
  const openEditSheet = async (name) => {
    const out = await openMembers();
    fireEvent.click(out.container.querySelector(`[aria-label="Update ${name}"]`));
    return { ...out, sheet: out.container.querySelector('.member-modal') };
  };

  it('opens at 600px wide', async () => {
    const { sheet } = await openEditSheet('Karim Uddin');

    const card = sheet.querySelector('.member-modal-card');
    expect(card.className, 'the edit sheet wears the wide class').toContain('member-modal-wide');
    expect(declarations('.member-modal-card.member-modal-wide'), 'the wide sheet is 600px')
      .toEqual(expect.arrayContaining(['width: var(--sheet-big)', 'min-width: var(--sheet-big)', 'max-width: var(--sheet-big)']));
    expect(declarations('.member-modal-card'), 'the view sheet is the small sheet')
      .toEqual(expect.arrayContaining(['width: var(--sheet-small)']));
  });

  it('shows the name parts, the user id and the password locked, and the five editables open', async () => {
    const { sheet } = await openEditSheet('Karim Uddin');

    const locked = [
      ['First name', 'Karim', 'input'],
      ['Last name', 'Uddin', 'input'],
      ['User id', 'karim.uddin', 'input'],
      ['Password', null, 'input'],
      ['NID', '199011111112', 'input'],
    ];

    for (const [label, value, tag] of locked) {
      const control = within(sheet).getByLabelText(label);
      expect(control.tagName, `${label} is an input`).toBe(tag.toUpperCase());
      expect(control.disabled, `${label} is disabled`).toBe(true);
      expect(control.readOnly, `${label} is read only`).toBe(true);
      if (value !== null) {
        expect(control.value, `${label} prints its stored value`).toBe(value);
      }
    }

    // the password line never carries the secret
    const password = within(sheet).getByLabelText('Password');
    expect(password.value, 'the password line is empty').toBe('');
    expect(sheet.textContent, 'and the secret is nowhere on the sheet').not.toContain('Secret@9999');

    // the role is fixed on the update sheet: it shows the account's role and cannot be changed
    const role = within(sheet).getByLabelText('Role');
    expect(role.disabled, 'Role is locked').toBe(true);
    expect(role.value, 'and still shows the role the account holds').toBe('MANAGER');

    // a locked picker looks like a locked line: one rule paints both, and it keeps the picker at
    // full opacity, where the browser on its own would fade a disabled select to 0.7
    const sheetCss = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const lockedRule = [...sheetCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .map((match) => [match[1].trim().replace(/\s+/g, ' '), match[2]])
      .find(([sel]) => sel === '.member-modal-body .field input:disabled, .member-modal-body .field select:disabled');
    expect(lockedRule, 'one rule paints the locked lines and the locked picker').toBeTruthy();
    expect(lockedRule[1], 'and keeps the picker as solid as the lines').toMatch(/(?:^|;|\s)opacity:\s*1\s*(;|$)/);

    for (const label of ['Phone', 'Email', 'Short address', 'Status']) {
      const control = within(sheet).getByLabelText(label);
      expect(control.disabled, `${label} stays open`).toBe(false);
      if (control.tagName === 'INPUT') {
        expect(control.readOnly, `${label} stays editable`).toBe(false);
      }
    }

    expect(sheet.querySelector('form').className, 'the edit form reads in two columns')
      .toContain('member-form');
    expect(within(sheet).getByRole('button', { name: 'Save changes' }), 'one save button').toBeTruthy();
  });

  it('sends only the four editable fields even after the locked inputs are cracked open', async () => {
    const { sheet } = await openEditSheet('Karim Uddin');

    // the Org Admin (or anyone with devtools) removes the lock from the locked lines and types
    const cracked = {
      'First name': 'Hacked',
      'Last name': 'Name',
      'User id': 'stolen.id',
      'Password': 'Injected@123',
      NID: '9999999999999',
      Role: 'MEMBER',
    };

    for (const [label, value] of Object.entries(cracked)) {
      const control = within(sheet).getByLabelText(label);
      control.removeAttribute('disabled');
      control.removeAttribute('readonly');
      fireEvent.change(control, { target: { value } });
      expect(control.disabled, `${label} is open in the cracked page`).toBe(false);
    }

    fireEvent.change(within(sheet).getByLabelText('Phone'), { target: { value: '01711111111' } });
    fireEvent.change(within(sheet).getByLabelText('Status'), { target: { value: 'INACTIVE' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(calls.some((call) => call.method === 'PATCH')).toBe(true));
    const patch = calls.find((call) => call.method === 'PATCH');

    expect(patch.path, 'the save went to that one account').toContain('/api/admin/users/2');
    expect(JSON.parse(patch.body), 'only the four editable fields travel').toEqual({
      phone: '01711111111',
      email: 'karim2@test.local',
      short_address: 'House 2, Road 2',
      status: 'INACTIVE',
    });
    for (const key of ['first_name', 'last_name', 'login_id', 'password', 'nid', 'name', 'role']) {
      expect(Object.keys(JSON.parse(patch.body)), `${key} never travels`).not.toContain(key);
    }
  });

  it('keeps the locked lines disabled when the edit sheet is closed and opened again', async () => {
    const { container, sheet } = await openEditSheet('Karim Uddin');

    fireEvent.click(sheet.querySelector('.member-modal-close'));
    expect(container.querySelector('.member-modal'), 'the cross closes the edit sheet').toBeNull();

    fireEvent.click(container.querySelector('[aria-label="Update Karim Uddin"]'));
    const again = container.querySelector('.member-modal');
    for (const label of ['First name', 'Last name', 'User id', 'Password', 'NID']) {
      expect(within(again).getByLabelText(label).disabled, `${label} is locked again`).toBe(true);
    }
  });
});
