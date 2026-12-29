// @vitest-environment jsdom
// Members Management, the layout the admin asked for: the summary card is headed MEMBER STATISTICS
// and the table card ADDED MEMBERS, the table's columns read Sl, Fullname, Email, Phone, Role,
// Status and Actions, the last added account stands on top of the table and the oldest at the
// end, the actions hold three icons (View, Update and Reset password), and the add form lives in a
// sheet that the
// Add New Member button opens — one field to a line, each with a leading icon that opens its hint
// sheet.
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

const account = (id, name, role, status, extra = {}) => {
  const [first_name, last_name] = name.split(' ');
  return {
    id,
    name,
    first_name,
    last_name,
    login_id: name.toLowerCase().replace(' ', '.'),
    role,
    status,
    must_change_credentials: false,
    phone: `0170000000${id}`,
    email: `${name.split(' ')[0].toLowerCase()}${id}@test.local`,
    nid: `19901111111${id}`,
    short_address: `House ${id}, Road ${id}`,
    session_membership: null,
    ...extra,
  };
};

/** The administrator's own row first, then the roster in the order the api hands it over: not the
 *  order of the days they joined, and with an inactive account listed before an active one. */
const USERS = [
  account(1, 'Ruma Akter', 'ORG_ADMIN', 'ACTIVE', { email: 'org@test.local', nid: null, short_address: null }),
  account(3, 'Ruma Sultana', 'MEMBER', 'INACTIVE', { created_at: '2026-01-20T09:00:00+00:00' }),
  account(4, 'Nadia Islam', 'MEMBER', 'ACTIVE', { created_at: '2026-02-10T09:00:00+00:00' }),
  account(2, 'Karim Uddin', 'MANAGER', 'ACTIVE', { created_at: '2026-01-05T09:00:00+00:00' }),
  account(5, 'Tanvir Ahmed', 'MEMBER', 'INACTIVE', { created_at: '2026-02-01T09:00:00+00:00' }),
];

/** The order the table must show them in: the newest account first, the oldest last. */
const EXPECTED_ORDER = ['Nadia Islam', 'Tanvir Ahmed', 'Ruma Sultana', 'Karim Uddin'];

const CREATED = {
  user: { id: 9, name: 'Nadia Islam', role: 'MEMBER', login_id: 'nadia.islam', must_change_credentials: true },
  temporary_credentials: { login_id: 'nadia.islam', password: 'Temp@1234' },
};

let calls;

/** The stylesheet the page is painted from. */
const CSS_SOURCE = () => readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');

/** The declarations of the one rule a selector opens in the stylesheet, or an empty string. */
const ruleFor = (selector) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const found = CSS_SOURCE().match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`));
  return found ? found[1] : '';
};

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
    if (path.endsWith('/admin/users') && method === 'POST') return answer(CREATED, 201);
    if (/\/admin\/users\/\d+$/.test(path) && method === 'PATCH') return answer({ user: { id: 0 } });
    return answer({});
  });
}

/** The one checker: every row carries its serial, and the rows run newest joined to oldest. */
function oneChecker(container) {
  const rows = [...container.querySelectorAll('tbody tr')];
  expect(rows.length, 'only the accounts the admin added are on the table').toBe(4);

  const stamps = rows.map((row) => USERS.find((user) => user.name === row.querySelectorAll('td')[1].textContent)?.created_at);
  expect(stamps.every(Boolean), 'every row carries the account it names').toBe(true);
  const sorted = [...stamps].sort((a, b) => Date.parse(b) - Date.parse(a));
  expect(stamps, 'the newest account stands above an older one').toEqual(sorted);

  for (const [index, row] of rows.entries()) {
    const cells = [...row.querySelectorAll('td')];
    expect(cells[0].textContent, 'the serial column counts from one').toBe(String(index + 1));
    expect(cells[6].querySelectorAll('.row-icon'), 'the actions hold three icons').toHaveLength(3);
    expect(cells[6].querySelectorAll('button'), 'the actions hold no button').toHaveLength(0);
  }
}

async function open() {
  mockFetch();
  const out = render(
    h(AuthProvider, null, h(MemoryRouter, { initialEntries: ['/admin/members'] }, h(Members))),
  );
  // the newest member's name stands twice on the page — on the summary card and on its row — so
  // the wait is on the rows themselves
  await waitFor(() => expect(out.container.querySelectorAll('tbody tr').length).toBe(4));
  return out;
}

async function openAddSheet(container) {
  fireEvent.click(screen.getByRole('button', { name: 'Add New Member' }));
  await waitFor(() => expect(container.querySelector('.member-modal')).not.toBeNull());
  return container.querySelector('.member-modal');
}

beforeEach(() => window.localStorage.clear());

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Members Management table', () => {
  it('heads its three sections MEMBER STATISTICS, ADD NEW MEMBER and ADDED MEMBERS', async () => {
    const { container } = await open();

    const heads = [...container.querySelectorAll('.card-head h2')].map((node) => node.textContent);
    expect(heads, 'the three card heads in order')
      .toEqual(['Member statistics', 'Add new member', 'Added members']);
    expect(container.textContent, 'the old Add a manager or member card is gone')
      .not.toContain('Add a manager or member');

    oneChecker(container);
  });

  it('gives the add button a section of its own, and the Added members body only the table', async () => {
    const { container } = await open();

    const cards = [...container.querySelectorAll('.card')];
    expect(cards.length, 'three sections: the numbers, the add button, the table').toBe(3);
    const [statsCard, addCard, tableCard] = cards;

    // the add section carries a head of its own, the same title + line shape as the numbers above
    const addHead = addCard.querySelector('.card-head');
    expect(addHead.querySelector('h2').textContent, 'the add section is titled').toBe('Add new member');
    expect(addHead.querySelector('p.muted').textContent, 'with a line under its title')
      .toBe('Every new account signs in with a temporary password, handed over once.');
    expect(addHead.querySelectorAll('button'), 'the head holds no control').toHaveLength(0);

    // the button lives in that section and nowhere else
    const button = addCard.querySelector('button.members-add');
    expect(button, 'the add button is the add section\'s own block').toBeTruthy();
    expect(button.textContent.trim()).toBe('Add New Member');
    expect(button.parentElement, 'the button is a direct child of its own section').toBe(addCard);
    expect(addHead.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING,
      'the button stands under its head').toBeTruthy();
    expect(statsCard.contains(button), 'the numbers section holds no add button').toBe(false);
    expect(tableCard.contains(button), 'the Added members section holds no add button').toBe(false);
    expect(container.querySelectorAll('button.members-add'), 'one add button on the page').toHaveLength(1);

    // the Added members body starts with the table: that section is the member list and nothing else
    const tableHead = tableCard.querySelector('.card-head');
    expect(tableHead.querySelector('h2').textContent, 'the table section is titled').toBe('Added members');
    expect(tableHead.querySelector('p.muted').textContent, 'and carries its own line')
      .toBe('Newest first. The icons view, update or reset the password.');
    expect(tableHead.querySelectorAll('button'), 'the head holds no control').toHaveLength(0);
    expect(tableCard.querySelector('.table-wrap'), 'the table is in the Added members section').toBeTruthy();
    expect([...tableCard.children].map((node) => node.className || node.tagName),
      'the table section holds the head and the table wrapper, nothing in between')
      .toEqual(['card-head', 'table-wrap table-scroll']);
    expect(tableHead.querySelector('.card-head-search input[type="search"]'), 'the table\'s search sits at the right end of the head').not.toBeNull();

    const css = CSS_SOURCE();
    const rule = css.match(/\.members-add\s*\{[^}]*\}/)?.[0] ?? '';
    expect(rule, 'the add button has its own rule').not.toBe('');
    expect(rule, 'the add button spans its section').toMatch(/width:\s*100%/);

    oneChecker(container);
  });

  it('reads its columns Sl, Fullname, Email, Phone, Role, Status, Actions', async () => {
    const { container } = await open();

    const head = [...container.querySelectorAll('thead th')].map((node) => node.textContent);
    expect(head).toEqual(['Sl', 'Fullname', 'Email', 'Phone', 'Role', 'Status', 'Actions']);

    const first = [...container.querySelectorAll('tbody tr')[0].querySelectorAll('td')];
    const nadia = USERS.find((user) => user.name === 'Nadia Islam');
    expect(first[0].textContent, 'the first row is number one').toBe('1');
    expect(first[1].textContent, 'Fullname carries the whole name').toBe('Nadia Islam');
    expect(first[2].textContent, 'Email carries the mailbox').toBe(nadia.email);
    expect(first[3].textContent, 'Phone carries the number').toBe(nadia.phone);
    expect(first[4].querySelector('select'), 'Role carries no dropdown on the table').toBeNull();
    expect(first[4].textContent, 'Role carries the role as a word').toBe('Member');
    expect(first[5].textContent, 'Status carries the account status').toBe('Active');

    oneChecker(container);
  });

  it('stands the last added account on top and the oldest at the end', async () => {
    const { container } = await open();

    const names = [...container.querySelectorAll('tbody tr')]
      .map((row) => row.querySelectorAll('td')[1].textContent);
    expect(names, 'the newest account first, the oldest last')
      .toEqual(EXPECTED_ORDER);
    expect(names[0], 'the last added member is the first row').toBe('Nadia Islam');
    expect(names, 'the admin\'s own row is not a member row').not.toContain('Ruma Akter');

    oneChecker(container);
  });

  it('holds three bare icons in the actions — View, Update and Reset password — and no button', async () => {
    const { container } = await open();

    for (const row of container.querySelectorAll('tbody tr')) {
      const cells = [...row.querySelectorAll('td')];
      const name = cells[1].textContent;
      const actions = [...cells[6].querySelectorAll('.row-icon')];

      expect(actions.map((icon) => icon.getAttribute('aria-label')), `${name} carries the three icons`)
        .toEqual([`View ${name}`, `Update ${name}`, `Reset password of ${name}`]);
      expect(cells[6].querySelectorAll('button'), `${name} carries no button in the actions`).toHaveLength(0);
      for (const icon of actions) {
        expect(icon.tagName, `${icon.getAttribute('aria-label')} is not a page button`).toBe('SPAN');
        expect(icon.getAttribute('role'), `${icon.getAttribute('aria-label')} is pressable`).toBe('button');
        expect(icon.querySelector('svg'), `${icon.getAttribute('aria-label')} is drawn as an icon`).not.toBeNull();
        expect(icon.textContent.trim(), `${icon.getAttribute('aria-label')} carries no words`).toBe('');
      }
    }

    oneChecker(container);
  });

  it('the View icon opens the member read only and its cross closes it without a call', async () => {
    const { container } = await open();

    fireEvent.click(container.querySelector('[aria-label="View Karim Uddin"]'));
    const sheet = container.querySelector('.member-modal');
    expect(sheet, 'the view sheet is up').toBeTruthy();
    expect(within(sheet).getByText('Member details')).toBeTruthy();

    const karim = USERS.find((user) => user.name === 'Karim Uddin');
    for (const value of [karim.name, karim.email, karim.phone, karim.short_address, karim.nid]) {
      expect(within(sheet.querySelector('dl')).getByText(value), `${value} is on the view sheet`).toBeTruthy();
    }
    expect(within(sheet.querySelector('dl')).getByText('Manager'), 'the role is written out').toBeTruthy();
    expect(within(sheet).getByText('Active'), 'the status is written out').toBeTruthy();
    expect(sheet.querySelectorAll('input, select, textarea'), 'nothing on the view sheet is editable').toHaveLength(0);

    fireEvent.click(sheet.querySelector('.member-modal-close'));
    expect(container.querySelector('.member-modal'), 'the cross takes the sheet down').toBeNull();
    expect(calls.filter((call) => call.method !== 'GET').length, 'viewing sent nothing').toBe(0);

    oneChecker(container);
  });
});

describe('The add member sheet', () => {
  it('is off the page until the Add New Member button is pressed', async () => {
    const { container } = await open();

    expect(container.querySelector('.member-modal'), 'no sheet stands open').toBeNull();
    expect(screen.queryByLabelText('First name'), 'the form is not on the page').toBeNull();

    await openAddSheet(container);

    expect(screen.getByLabelText('First name'), 'the button opened the sheet with the form').toBeTruthy();
    expect(within(container.querySelector('.member-modal')).getByText('Add new member')).toBeTruthy();

    oneChecker(container);
  });

  it('lays the add form in two columns, the submit across both', async () => {
    const { container } = await open();
    const sheet = await openAddSheet(container);
    const css = CSS_SOURCE();

    const form = sheet.querySelector('form');
    expect(form, 'the sheet carries the form').toBeTruthy();
    expect(form.className, 'the form wears its own two column grid').toBe('member-form');

    const grid = ruleFor('.member-form');
    expect(grid, 'the form is a grid').toMatch(/display:\s*grid/);
    expect(grid, 'two fields to a line').toMatch(/grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
    expect(css, 'the submit stretches across both columns').toMatch(
      /\.member-form > button\[type='submit'\]\s*\{[^}]*grid-column:\s*1 \/ -1/,
    );

    const lines = [...form.children];
    expect(lines.map((line) => line.className), 'eight field lines then the submit').toEqual([
      'field',
      'field',
      'field',
      'field',
      'field',
      'field',
      'field',
      'field',
      '',
    ]);
    expect(form.querySelector('select'), 'no role or status select').toBeNull();
    expect(lines[8].getAttribute('type'), 'the submit is the last line').toBe('submit');
    expect(lines.slice(0, 8).every((line) => line.querySelector('.field-wrap')), 'one control to a line')
      .toBe(true);

    oneChecker(container);
  });

  it('prints no label on the form: the placeholder names each field', async () => {
    const { container } = await open();
    const sheet = await openAddSheet(container);
    const form = sheet.querySelector('form');

    expect(form.querySelectorAll('label').length, 'no label element in the add form').toBe(0);
    expect(form.textContent, 'no line prints a label; only the submit carries words')
      .toBe('Add member');

    const placeholders = {
      'First name': 'First name',
      'Last name': 'Last name',
      'Phone': 'Phone number',
      'Short address': 'Short address',
      'Email (optional)': 'Email (optional)',
      'NID (optional)': 'NID (optional)',
      'User id': 'User id',
      'Password': 'Password',
    };
    for (const [name, placeholder] of Object.entries(placeholders)) {
      const input = screen.getByLabelText(name);
      expect(input.tagName, `${name} is an input`).toBe('INPUT');
      expect(input.getAttribute('placeholder'), `${name} says what it takes in the placeholder`).toBe(placeholder);
      expect(input.labels.length, `${name} carries no label element`).toBe(0);
    }
    expect(ruleFor('.member-form input::placeholder'), 'the placeholder is painted in the muted ink')
      .toMatch(/color:\s*var\(--auth-muted\)/);

    expect(screen.queryByLabelText('Role'), 'a new account is a member: no role field').toBeNull();
    expect(screen.queryByLabelText('Status'), 'and active: no status field').toBeNull();

    oneChecker(container);
  });

  it('styles the sheet cross like the other overlays and pads the sheet body nowhere', async () => {
    const { container } = await open();
    const sheet = await openAddSheet(container);
    const css = CSS_SOURCE();

    const body = ruleFor('.member-modal-body');
    expect(body, 'the sheet body declares a padding').toMatch(/padding:\s*0\s*;/);

    // the other overlays close with a span wearing the shared cross class; a button inside .content
    // is painted with the accent plate, which is what the cross must not have
    const cross = sheet.querySelector('.member-modal-close');
    expect(cross.tagName, 'the cross is the shared overlay span, not a page button').toBe('SPAN');
    expect(cross.classList.contains('auth-overlay-close'), 'it wears the same cross class as every overlay')
      .toBe(true);
    expect(cross.getAttribute('role'), 'the span still announces itself as a button').toBe('button');
    expect(cross.getAttribute('aria-label')).toBe('Close the add sheet');
    expect(css, 'no rule paints a plate behind the member sheet cross')
      .not.toMatch(/\.member-modal-close\s*[,{][^}]*background/);
    expect(ruleFor('.auth-overlay-close'), 'the shared cross is the same one the other overlays use')
      .toMatch(/position:\s*absolute/);

    // the keyboard closes the sheet through the same control
    fireEvent.keyDown(cross, { key: 'Enter' });
    expect(container.querySelector('.member-modal'), 'Enter on the cross takes the sheet down').toBeNull();

    oneChecker(container);
  });

  it('puts an icon at the start of every input and that icon opens the field hint sheet', async () => {
    const { container } = await open();
    const sheet = await openAddSheet(container);
    const form = sheet.querySelector('form');

    const controls = [...form.querySelectorAll('.field input, .field select')];
    expect(controls.length, 'eight controls, one to a field').toBe(8);

    for (const control of controls) {
      const wrap = control.parentElement;
      expect(wrap.className, 'the control sits in a field-wrap').toBe('field-wrap');
      const icons = [...wrap.querySelectorAll('.field-icon')];
      expect(icons, 'exactly one leading icon').toHaveLength(1);
      expect(
        icons[0].compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING,
        'the icon stands before the control',
      ).toBeTruthy();
      expect(icons[0].getAttribute('role'), 'the icon is a control of its own').toBe('button');
    }

    // the first line is the first name
    const firstIcon = form.querySelector('.field .field-icon');
    expect(firstIcon.getAttribute('aria-label')).toBe('HINT FOR FIRST NAME help');

    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Nadia' } });
    fireEvent.click(firstIcon);

    const hint = container.querySelector('.auth-overlay');
    expect(hint, 'the icon opened the hint sheet').toBeTruthy();
    expect(within(hint).getByText('HINT FOR FIRST NAME'), 'the hint sheet names its field').toBeTruthy();
    expect(within(hint).getByText(/The member’s given name/, { exact: false }), 'the hint carries its lines')
      .toBeTruthy();
    expect(screen.getByLabelText('First name').value, 'the typed value is untouched').toBe('Nadia');

    fireEvent.click(hint.querySelector('.auth-overlay-close'));
    expect(container.querySelector('.auth-overlay'), 'the cross closes the hint').toBeNull();
    expect(container.querySelector('.member-modal'), 'the add sheet is still up behind it').not.toBeNull();
    expect(screen.getByLabelText('First name').value, 'the typed value is still there').toBe('Nadia');

    oneChecker(container);
  });

  it('every field of the form opens its own hint, and the sheet closes only by its cross', async () => {
    const { container } = await open();
    const sheet = await openAddSheet(container);

    const expected = {
      'HINT FOR FIRST NAME help': 'HINT FOR FIRST NAME',
      'HINT FOR LAST NAME help': 'HINT FOR LAST NAME',
      'HINT FOR PHONE help': 'HINT FOR PHONE',
      'HINT FOR SHORT ADDRESS help': 'HINT FOR SHORT ADDRESS',
      'HINT FOR EMAIL help': 'HINT FOR EMAIL',
      'HINT FOR NID help': 'HINT FOR NID',
      'HINT FOR USER ID help': 'HINT FOR USER ID',
      'HINTS FOR PASSWORD help': 'HINTS FOR PASSWORD',
    };

    for (const [label, title] of Object.entries(expected)) {
      const icon = sheet.querySelector(`[aria-label="${label}"]`);
      expect(icon, `${label} is on the form`).toBeTruthy();
      fireEvent.click(icon);
      const hint = container.querySelector('.auth-overlay');
      expect(within(hint).getByText(title), `${label} opens ${title}`).toBeTruthy();
      fireEvent.click(hint.querySelector('.auth-overlay-close'));
      expect(container.querySelector('.auth-overlay'), 'the hint is only closed by its cross').toBeNull();
    }

    // a successful add takes the add sheet down and the success sheet carries the notice alone
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Nadia' } });
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Islam' } });
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '01733333333' } });
    fireEvent.change(screen.getByLabelText('Short address'), { target: { value: 'House 7, College Road' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Add member' }));

    await screen.findByText('The account is created.');
    expect(container.querySelector('.member-modal'), 'the add sheet is gone once the save lands').toBeNull();
    expect(container.querySelector('.note.warning'), 'no warning note in the sheet').toBeNull();
    expect(container.textContent, 'the notice echoes no login id').not.toContain('nadia.islam');
    expect(container.textContent, 'the notice echoes no password').not.toContain('Temp@1234');

    // the result sheet is the only thing standing, and its cross closes it
    const result = container.querySelector('.auth-overlay');
    fireEvent.click(result.querySelector('.auth-overlay-close'));
    expect(container.querySelector('.auth-overlay'), 'the success sheet leaves by its cross').toBeNull();

    oneChecker(container);
  });
});
