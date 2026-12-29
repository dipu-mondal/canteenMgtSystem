// @vitest-environment jsdom
// Members Management, the last pass: the manager's role word is printed in capitals and bold, the
// last account added stands at the top of the table, the roster scrolls inside its own box instead
// of stretching the page, the summary cards are modernised with a card for the last member and
// rise in on their own beat, every hover in the page sheet eases in over 500ms, and the role
// picker on the add sheet is locked to Member.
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
    created_at: null,
    ...extra,
  };
};

const ADMIN = account(1, 'Ruma Akter', 'ORG_ADMIN', 'ACTIVE', { email: 'org@test.local', nid: null, short_address: null });

/** Handed over in no useful order: the oldest account first, the newest last, statuses mixed. */
const USERS = [
  ADMIN,
  account(2, 'Karim Uddin', 'MANAGER', 'ACTIVE', { created_at: '2026-01-05T09:00:00+00:00' }),
  account(3, 'Ruma Sultana', 'MEMBER', 'INACTIVE', { created_at: '2026-02-01T09:00:00+00:00' }),
  account(4, 'Nadia Islam', 'MEMBER', 'ACTIVE', { created_at: '2026-01-20T09:00:00+00:00' }),
  account(5, 'Tanvir Ahmed', 'MEMBER', 'INACTIVE', { created_at: '2026-03-14T09:00:00+00:00' }),
];

/** The order the table must show them in: newest joined first, whatever the status says. */
const EXPECTED_ORDER = ['Tanvir Ahmed', 'Ruma Sultana', 'Nadia Islam', 'Karim Uddin'];

const CREATED = {
  user: { id: 9, name: 'Nadia Islam', role: 'MEMBER', login_id: 'nadia.islam', status: 'ACTIVE' },
  temporary_credentials: { login_id: 'nadia.islam', password: 'Temp@1234' },
};

let calls;

/** The stylesheet the page is painted from, its comments stripped. */
const CSS = () => readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Every rule in the sheet as a [selector, body] pair. */
const cssRules = () => [...CSS().matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .map((match) => [match[1].trim().replace(/\s+/g, ' '), match[2]]);

/** The declarations a selector opens in the sheet — a selector may be picked up twice — or '' . */
const ruleOf = (selector) => cssRules().filter(([sel]) => sel === selector).map(([, body]) => body).join(' ');

/** The sign-in sheet's own rules are locked by another test and keep their older beats. */
const LOCKED = /(auth-|signup-|slogan|form-heading|overlay-card)/;

function mockFetch({ users = USERS } = {}) {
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
    if (path.endsWith('/admin/users') && method === 'GET') return answer({ users });
    if (path.endsWith('/admin/users') && method === 'POST') return answer(CREATED, 201);
    if (/\/admin\/users\/\d+$/.test(path) && method === 'PATCH') return answer({ user: { id: 0 } });
    return answer({});
  });
}

/** The rows the table paints, read straight off the page. */
const rowsOf = (container) => [...container.querySelectorAll('.table-wrap tbody tr')];

/** The rule that has to hold after every step: serials count from one, the newest row on top, and
 *  the one manager is marked out in capitals. */
function oneChecker(container) {
  const rows = rowsOf(container);
  const names = rows.map((row) => row.querySelectorAll('td')[1].textContent);
  const stamps = names.map((name) => Date.parse(USERS.find((user) => user.name === name)?.created_at ?? ''));
  expect(stamps, 'the newest account stands above an older one')
    .toEqual([...stamps].sort((a, b) => b - a));

  for (const [index, row] of rows.entries()) {
    const cells = [...row.querySelectorAll('td')];
    expect(cells[0].textContent, 'the serial column counts from one').toBe(String(index + 1));
    expect(cells[6].querySelectorAll('.row-icon'), 'the actions hold three icons').toHaveLength(3);

    const manager = cells[4].textContent === 'Manager';
    expect(cells[4].classList.contains('role-manager'), manager
      ? 'the manager role wears the capital class'
      : 'a member role does not wear the manager class').toBe(manager);
  }

  expect(rows.filter((row) => row.querySelector('.role-manager')).length,
    'never more than one manager stands on the roster').toBeLessThanOrEqual(1);
  expect(container.querySelector('.note.warning'), 'no warning note on the page').toBeNull();
}

async function open(options) {
  mockFetch(options);
  const out = render(
    h(AuthProvider, null, h(MemoryRouter, { initialEntries: ['/admin/members'] }, h(Members))),
  );
  const expected = (options?.users ?? USERS).filter((user) => user.role !== 'ORG_ADMIN').length;
  await waitFor(() => {
    if (expected === 0) expect(out.container.querySelector('.table-wrap tbody')).toBeNull();
    else expect(out.container.querySelectorAll('.table-wrap tbody tr').length).toBe(expected);
  });
  return out;
}

beforeEach(() => window.localStorage.clear());

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the roster table', () => {
  it('marks the manager role word out in capitals and bold, and leaves the member rows plain', async () => {
    const { container } = await open();

    const rows = rowsOf(container);
    const karim = rows.find((row) => row.querySelectorAll('td')[1].textContent === 'Karim Uddin');
    const nadia = rows.find((row) => row.querySelectorAll('td')[1].textContent === 'Nadia Islam');

    expect(karim.querySelectorAll('td')[4].textContent, 'the word stays Manager in the markup')
      .toBe('Manager');
    expect(karim.querySelectorAll('td')[4].classList.contains('role-manager'), 'the manager cell is marked')
      .toBe(true);
    expect(nadia.querySelectorAll('td')[4].classList.contains('role-manager'), 'the member cell is not')
      .toBe(false);

    const rule = ruleOf('.role-manager');
    expect(rule, 'the manager role word is printed in capitals').toMatch(/text-transform:\s*uppercase/);
    expect(rule, 'and bold').toMatch(/font-weight:\s*700/);

    oneChecker(container);
  });

  it('stands the last added member on top of the table, whatever its status says', async () => {
    const { container } = await open();

    const names = rowsOf(container).map((row) => row.querySelectorAll('td')[1].textContent);
    expect(names, 'the newest account first, the oldest last').toEqual(EXPECTED_ORDER);
    expect(names[0], 'the newest row is an inactive account: the order is by day, not by status')
      .toBe('Tanvir Ahmed');

    oneChecker(container);
  });

  it('scrolls inside its own box, so the page itself never scrolls', async () => {
    const { container } = await open();

    const wrap = container.querySelector('.table-wrap');
    expect(wrap.classList.contains('table-scroll'), 'the roster table wears the scroll class').toBe(true);
    expect(container.querySelector('.table-wrap .table-scroll'), 'the class sits on the wrapper itself')
      .toBeNull();

    const rule = ruleOf('.table-scroll');
    expect(rule, 'the box has a height of its own').toMatch(/max-height:\s*\d+px/);
    expect(rule, 'and scrolls what does not fit').toMatch(/overflow-y:\s*auto/);
    expect(ruleOf('.table-scroll thead th'), 'the head row stays put while the rows travel')
      .toMatch(/position:\s*sticky/);

    oneChecker(container);
  });

  it('names the last member on a summary card of its own', async () => {
    const { container } = await open();

    const card = container.querySelector('.stats .stat-last');
    expect(card, 'the summary row carries the last member card').not.toBeNull();
    expect(card.querySelector('.stat-label').textContent, 'the card says what it is').toBe('Last member');
    expect(card.querySelector('strong').textContent, 'and names the last account added').toBe('Tanvir Ahmed');

    // the four numbers still stand beside it, on the same row
    const labels = [...container.querySelectorAll('.stats .stat-label')].map((node) => node.textContent);
    expect(labels, 'the five cards in order')
      .toEqual(['Total Members', 'Managers', 'Members', 'Active', 'Last member']);

    // every summary card is its icon, then one title over one data row, and nothing under them
    for (const stat of container.querySelectorAll('.stats .stat')) {
      const name = stat.querySelector('.stat-label').textContent;
      expect([...stat.children].map((node) => node.className), `the ${name} card: the icon column, then the text column`)
        .toEqual(['stat-mark', 'stat-text']);
      expect([...stat.querySelector('.stat-text').children].map((node) => node.className || node.tagName.toLowerCase()),
        `the ${name} card holds a title and one data row`).toEqual(['stat-label', 'strong']);
    }
    expect(container.querySelector('.stat-note'), 'no card carries a note line').toBeNull();

    oneChecker(container);
  });

  it('leaves the last member card blank when no account was added yet', async () => {
    const { container } = await open({ users: [ADMIN] });

    const card = container.querySelector('.stats .stat-last');
    expect(card.querySelector('strong').textContent, 'no name to print').toBe('—');
    expect(card.querySelector('.stat-text').children, 'still just the title and the data row').toHaveLength(2);
    expect(container.querySelectorAll('.table-wrap tbody tr'), 'no member row either').toHaveLength(0);
  });
});

describe('the summary cards and the hovers', () => {
  it('rises each summary card in on its own beat and lifts it under the pointer', () => {
    const rules = cssRules();
    const stat = ruleOf('.stat');

    expect(stat, 'the summary card declares an animation').toMatch(/animation:\s*stat-rise\s+500ms/);
    expect(stat, 'and eases its own move in over 500ms').toMatch(/transition:[^;]*500ms ease-in/);
    expect(CSS(), 'the rise is a keyframes block of its own').toMatch(/@keyframes\s+stat-rise\s*\{/);
    expect(ruleOf('.stat:hover'), 'the pointer lifts the card').toMatch(/transform:\s*translateY\(-3px\)/);
    expect(ruleOf('.stat::before'), 'the accent bar lights up on the same beat')
      .toMatch(/transition:\s*opacity\s+500ms ease-in/);

    // the five cards do not all arrive on one frame
    const delays = rules.filter(([sel]) => /^\.stat:nth-child\(\d\)$/.test(sel)).map(([, body]) => body.trim());
    expect(delays.length, 'a beat for every card').toBeGreaterThanOrEqual(4);
    expect(new Set(delays).size, 'each card has its own delay').toBe(delays.length);
  });

  it('sets the title and the data row in one size, one weight and one line height', () => {
    const declared = (selector, property) => {
      const found = ruleOf(selector).match(new RegExp(`(?:^|;|\\s)${property}:\\s*([^;]+)`));
      return found ? found[1].trim() : null;
    };

    for (const selector of ['.stat-label', '.stat strong']) {
      expect(declared(selector, 'font-size'), `${selector} reads at 14px`).toBe('14px');
    }
    expect(declared('.stat-label', 'font-weight'), 'the title carries a weight of its own')
      .not.toBeNull();
    expect(declared('.stat strong', 'font-weight'), 'the data row carries the same weight as the title')
      .toBe(declared('.stat-label', 'font-weight'));
    expect(declared('.stat', 'line-height'), 'one line height on the card, for both rows').not.toBeNull();
    for (const selector of ['.stat-label', '.stat strong']) {
      expect(declared(selector, 'line-height'), `${selector} takes the card's line height`).toBeNull();
    }

    // both rows in capitals and centred, set once on the card so neither row can drift
    expect(declared('.stat', 'text-transform'), 'the card sets its text in capitals').toBe('uppercase');
    expect(declared('.stat', 'text-align'), 'and centres it').toBe('center');
    for (const selector of ['.stat-label', '.stat strong']) {
      expect(ruleOf(selector), `${selector} keeps the card's capitals`).not.toMatch(/text-transform:/);
      expect(ruleOf(selector), `${selector} keeps the card's centring`).not.toMatch(/text-align:/);
    }

    // no card picks a size of its own
    for (const [selector, body] of cssRules().filter(([sel]) => /\.stat[\w.-]*/.test(sel) && sel !== '.stats')) {
      if (selector === '.stat-label' || selector === '.stat strong') continue;
      expect(body, `${selector} sets no font size of its own`).not.toMatch(/font-size:/);
      expect(body, `${selector} sets no font weight of its own`).not.toMatch(/font-weight:/);
    }
  });

  it('gives each card a colour of its own on its border, and keeps the card tight', () => {
    // a repeating set of five tones, one per card position, so any row of cards reads in colour
    const tones = cssRules()
      .filter(([sel]) => /^\.stat:nth-child\(5n\+[1-5]\)$/.test(sel))
      .map(([, body]) => (body.match(/--stat-tone:\s*([^;]+)/) ?? [])[1]?.trim())
      .filter(Boolean);
    expect(tones, 'five card positions each carry a tone').toHaveLength(5);
    expect(new Set(tones).size, 'and no two tones are the same').toBe(5);

    expect(ruleOf('.stat'), 'the card border is drawn in its tone').toMatch(/border:[^;]*var\(--stat-tone/);
    const band = ruleOf('.stat::before');
    expect(band, 'the band is filled with its tone').toMatch(/background:\s*var\(--stat-tone/);
    // the band runs down the left edge of the card, top to bottom, not across the top
    expect(band, 'the band sits on the left edge').toMatch(/(?:^|;|\s)left:\s*0\s*;/);
    expect(band, 'from the top').toMatch(/(?:^|;|\s)top:\s*0\s*;/);
    expect(band, 'to the bottom').toMatch(/(?:^|;|\s)bottom:\s*0\s*;/);
    expect(band, 'as a 6px upright stripe').toMatch(/(?:^|;|\s)width:\s*6px\s*;/);
    // no line divides the title from the value inside the card
    expect(ruleOf('.stat-label'), 'no divider under the title').not.toMatch(/border/);
    expect(band, 'it never stretches across the top').not.toMatch(/(?:^|;|\s)right:\s*0\s*;/);
    expect(band, 'and carries no height of its own').not.toMatch(/(?:^|;|\s)height:/);

    // tight, not floppy: no side of the card pads more than 10px, and its rows sit 4px apart
    const padding = (ruleOf('.stat').match(/(?:^|;|\s)padding:\s*([^;]+)/) ?? [])[1] ?? '';
    const sides = padding.trim().split(/\s+/).map((value) => parseFloat(value));
    expect(sides.length, 'the card declares its padding').toBeGreaterThan(0);
    for (const side of sides) {
      expect(side, `a padding of ${padding} stays at 10px or less`).toBeLessThanOrEqual(10);
    }
    expect(ruleOf('.stat'), 'the two rows sit close').toMatch(/gap:\s*4px/);
  });

  it('eases every hover outside the sign-in sheet in over 500ms', () => {
    const beats = cssRules()
      .filter(([sel, body]) => body.includes('transition:') && !LOCKED.test(sel))
      // the autofill trick holds its colours still for ever; it is not a hover
      .filter(([sel]) => !sel.includes('-webkit-autofill'))
      .map(([sel, body]) => [sel, (body.match(/transition:[^;]*/g) ?? []).join(' ')]);

    expect(beats.length, 'the sheet carries transitions outside the sign-in rules').toBeGreaterThan(8);
    for (const [sel, decl] of beats) {
      expect(decl, `${sel} eases in over 500ms`).toMatch(/500ms ease-in/);
      expect(decl, `${sel} carries no other beat`).not.toMatch(/\b\d+(\.\d+)?m?s\s+ease\b(?!-in)/);
    }

    // the ones the page actually puts under the pointer: every hover has a base rule on that beat
    const bases = [
      '.stat', '.stat::before', '.row-icon', '.members-add', '.sidebar-nav-link', '.notice-delete',
      '.ribbon-account-btn', '.ribbon-menu-item', '.setup-submit', '.tenant-info, .tenant-camera',
      '.field input, .field select, .field textarea',
    ];
    for (const selector of bases) {
      expect(ruleOf(selector), `${selector} eases in over 500ms`).toMatch(/transition:[^;]*500ms ease-in/);
    }
  });
});

describe('the add member sheet', () => {
  it('asks for no role and still saves the account as an active member', async () => {
    const { container } = await open();

    fireEvent.click(screen.getByRole('button', { name: 'Add New Member' }));
    await waitFor(() => expect(container.querySelector('.member-modal')).not.toBeNull());
    const sheet = container.querySelector('.member-modal');

    // a new account always joins as an active member: the sheet carries no role or status field
    expect(within(sheet).queryByLabelText('Role'), 'no role field').toBeNull();
    expect(within(sheet).queryByLabelText('Status'), 'no status field').toBeNull();

    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Sadia' } });
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Afrin' } });
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '01744444444' } });
    fireEvent.change(screen.getByLabelText('Short address'), { target: { value: 'House 9, Lake Road' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Add member' }));

    await screen.findByText('The account is created.');
    const post = calls.find((call) => call.method === 'POST');
    expect(post, 'the add went out').toBeTruthy();
    expect(JSON.parse(post.body).role, 'a new account joins as a member').toBe('MEMBER');
    expect(JSON.parse(post.body).status, 'and active').toBe('ACTIVE');
    expect(container.querySelector('.member-modal'), 'the sheet closed once the save landed').toBeNull();

    oneChecker(container);
  });
});
