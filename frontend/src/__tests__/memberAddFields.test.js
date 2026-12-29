// @vitest-environment jsdom
// Four things the admin asked for on top of the members page: the add sheet is a wide sheet
// (600px) that also takes the User id, the Password and the Status of the new account; the ribbon
// greets the signed-in user and never the canteen (an org admin reads ORG ADMIN); and the canteen
// setup page shows no "loading" line while the notices travel.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import { splitSentences } from '../components/OverlayShell';
import NoticesTable from '../components/NoticesTable';
import Ribbon from '../components/Ribbon';
import Members from '../pages/Members';
import AdminSetup from '../pages/AdminSetup';

const CANTEEN = 'Green Leaf Canteen';

const sessionOf = (user, canteenName = CANTEEN) => ({
  user: {
    id: 1,
    name: 'Ruma Akter',
    role: 'ORG_ADMIN',
    canteen_id: 3,
    canteen_name: canteenName,
    canteen_slogan: null,
    canteen_logo: null,
    canteen_initial: 'G',
    ...user,
  },
  must_change_credentials: false,
  allowed_modules: [],
  setup_completed: true,
  dashboard: '/admin/members',
  subscription: null,
});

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
];

const CREATED = {
  user: { id: 9, name: 'Nadia Islam', role: 'MEMBER', login_id: 'nadia01', status: 'ACTIVE', must_change_credentials: true },
  temporary_credentials: { login_id: 'nadia01', password: 'Temp@1234' },
};

const CSS_SOURCE = () => readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');

/** The declarations of the one rule a selector opens in the stylesheet, or an empty string. */
const ruleFor = (selector) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const found = CSS_SOURCE().match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`));
  return found ? found[1] : '';
};

let calls;

function mockFetch(session = sessionOf({})) {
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

    if (path.endsWith('/auth/me')) return answer(session);
    if (path.endsWith('/admin/users') && method === 'GET') return answer({ users: USERS });
    if (path.endsWith('/admin/users') && method === 'POST') return answer(CREATED, 201);
    return answer({});
  });
}

/** The checker for the add sheet: the cross waits for its click, the fields hold no words of their own. */
function sheetChecker(sheet) {
  expect(sheet, 'the sheet is up').not.toBeNull();
  expect(sheet.querySelectorAll('.auth-overlay-close'), 'one cross, never two').toHaveLength(1);
  const form = sheet.querySelector('form.member-form');
  expect(form, 'the add form is inside').not.toBeNull();
  expect(form.querySelectorAll('label'), 'no label element in the add form').toHaveLength(0);
  for (const line of form.querySelectorAll('.field')) {
    if (line.querySelector('input')) {
      expect(line.textContent.trim(), 'an input line prints no words of its own').toBe('');
    }
    expect(line.querySelectorAll('.field-wrap'), 'one control to a line').toHaveLength(1);
  }
}

async function openMembers() {
  mockFetch();
  const out = render(
    h(AuthProvider, null, h(MemoryRouter, { initialEntries: ['/admin/members'] }, h(Members))),
  );
  // the only member's name stands twice on the page — on the last member card and on its row — so
  // the wait is on the rows themselves
  await waitFor(() => expect(out.container.querySelectorAll('tbody tr').length).toBe(1));
  return out;
}

async function openAddSheet(container) {
  fireEvent.click(screen.getByRole('button', { name: 'Add New Member' }));
  await waitFor(() => expect(container.querySelector('.member-modal')).not.toBeNull());
  return container.querySelector('.member-modal');
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('the add sheet is a wide sheet', () => {
  it('paints the add sheet at 600px and the view sheet at the same big size', async () => {
    const { container } = await openMembers();
    const sheet = await openAddSheet(container);

    const card = sheet.querySelector('.member-modal-card');
    expect(card.className, 'the add sheet wears the wide class').toContain('member-modal-wide');

    const declarations = (selector) => ruleFor(selector).split(';').map((part) => part.trim()).filter(Boolean);
    expect(declarations('.member-modal-card.member-modal-wide'), 'the wide sheet is the big (600px) sheet')
      .toContain('width: var(--sheet-big)');
    expect(declarations('.member-modal-card.member-modal-wide'), 'and capped at 600px')
      .toContain('max-width: var(--sheet-big)');
    expect(declarations('.member-modal-card'), 'the view sheet is the small (300px) sheet').toContain('width: var(--sheet-small)');

    sheetChecker(sheet);

    fireEvent.click(sheet.querySelector('.auth-overlay-close'));
    await waitFor(() => expect(container.querySelector('.member-modal')).toBeNull());

    fireEvent.click(container.querySelector('[aria-label="View Karim Uddin"]'));
    await waitFor(() => expect(container.querySelector('.member-modal')).not.toBeNull());
    const viewCard = container.querySelector('.member-modal .member-modal-card');
    expect(viewCard.className, 'the view sheet is big too: two columns of facts need the room').toContain('member-modal-wide');
  });
});

describe('the add form asks for the sign-in details', () => {
  it('takes the User id and the Password as text fields, and asks for no role or status', async () => {
    const { container } = await openMembers();
    const sheet = await openAddSheet(container);

    const userId = screen.getByLabelText('User id');
    expect(userId.getAttribute('placeholder'), 'the placeholder names the field').toBe('User id');
    expect(userId.getAttribute('type'), 'the user id is plain text').toBe('text');
    expect(userId.value, 'the user id starts empty').toBe('');

    const password = screen.getByLabelText('Password');
    expect(password.getAttribute('placeholder'), 'the placeholder names the field').toBe('Password');
    expect(password.getAttribute('type'), 'the password is hidden').toBe('password');
    expect(password.value, 'the password starts empty').toBe('');

    // a new account always joins as an active member: neither is asked for on the add sheet
    expect(within(sheet).queryByLabelText('Role'), 'no role field').toBeNull();
    expect(within(sheet).queryByLabelText('Status'), 'no status field').toBeNull();
    expect(sheet.querySelectorAll('select'), 'no select on the add sheet').toHaveLength(0);

    sheetChecker(sheet);
  });

  it('sends the typed user id and password, and joins the account as an active member', async () => {
    const { container } = await openMembers();
    const sheet = await openAddSheet(container);

    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Nadia' } });
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Islam' } });
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '01733333333' } });
    fireEvent.change(screen.getByLabelText('Short address'), { target: { value: 'House 7, College Road' } });
    fireEvent.change(screen.getByLabelText('User id'), { target: { value: 'nadia01' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Temp@1234' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add member' }));

    await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true));
    const post = calls.find((call) => call.method === 'POST');
    expect(post.path).toContain('/api/admin/users');
    const body = JSON.parse(post.body);
    expect(body.login_id, 'the typed user id travels').toBe('nadia01');
    expect(body.password, 'the typed password travels').toBe('Temp@1234');
    expect(body.status, 'the account is active').toBe('ACTIVE');
    expect(body.role, 'the account is a member').toBe('MEMBER');

    // a successful save takes the add sheet down and the success sheet carries the notice alone:
    // the user id and the password were typed on the sheet and are never echoed back
    const result = await screen.findByText('The account is created.');
    expect(container.querySelector('.member-modal'), 'the add sheet closes on success').toBeNull();
    expect(result.closest('.auth-overlay'), 'the notice sits on the success sheet').not.toBeNull();
    expect(container.textContent, 'the success sheet names no user id').not.toContain('nadia01');
    expect(container.textContent, 'the success sheet names no password').not.toContain('Temp@1234');
    expect(container.querySelector('.note.warning'), 'no warning note anywhere on the page').toBeNull();

    // opening the sheet again starts clean: the password hidden, nothing typed
    const again = await openAddSheet(container);
    expect(screen.getByLabelText('Password').getAttribute('type'), 'the password opens hidden').toBe('password');
    expect(screen.getByLabelText('First name').value, 'the next member opens empty').toBe('');
    sheetChecker(again);
  });

  it('leaves the user id and the password empty when the admin does not type them', async () => {
    const { container } = await openMembers();
    const sheet = await openAddSheet(container);

    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Nadia' } });
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Islam' } });
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '01733333333' } });
    fireEvent.change(screen.getByLabelText('Short address'), { target: { value: 'House 7, College Road' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add member' }));

    await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true));
    const body = JSON.parse(calls.find((call) => call.method === 'POST').body);
    expect(body.login_id, 'an empty user id lets the server pick one').toBe('');
    expect(body.password, 'an empty password lets the server pick one').toBe('');
    expect(body.status, 'the status still travels').toBe('ACTIVE');

    sheetChecker(sheet);
  });
});

describe('the add sheet carries no note warning container', () => {
  it('closes behind a plain success notice that echoes no credentials', async () => {
    const { container } = await openMembers();
    const sheet = await openAddSheet(container);

    // the sheet the admin is looking at holds the form and nothing flagged beside it
    expect(sheet.querySelector('.note'), 'the open add sheet has no note box').toBeNull();
    expect(sheet.querySelectorAll('.note.warning'), 'and no warning container').toHaveLength(0);

    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Nadia' } });
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Islam' } });
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '01733333333' } });
    fireEvent.change(screen.getByLabelText('Short address'), { target: { value: 'House 7, College Road' } });
    fireEvent.change(screen.getByLabelText('User id'), { target: { value: 'nadia01' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Temp@1234' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Add member' }));

    const notice = await screen.findByText('The account is created.');
    expect(notice.closest('.auth-overlay'), 'the notice lives on the success sheet').not.toBeNull();
    expect(notice.closest('.member-modal'), 'never inside the add sheet').toBeNull();
    expect(container.querySelector('.note.warning'), 'the page carries no warning container').toBeNull();
    expect(container.querySelector('.member-modal'), 'and the add sheet is gone').toBeNull();
    expect(container.textContent, 'the success sheet echoes no user id').not.toContain('nadia01');
    expect(container.textContent, 'the success sheet echoes no password').not.toContain('Temp@1234');
  });
});

describe('the password field carries an eye at its end', () => {
  it('sits last in the field, flips the typed characters, and opens hidden again', async () => {
    const { container } = await openMembers();
    const sheet = await openAddSheet(container);

    const password = screen.getByLabelText('Password');
    const line = password.closest('.field');
    const eye = line.querySelector('.field-eye');
    expect(eye, 'the eye is in the password line').not.toBeNull();
    expect(eye.parentElement, 'inside the field wrap').toBe(password.parentElement);
    expect(password.parentElement.lastElementChild, 'and it is the last thing there, after the input').toBe(eye);
    expect(eye.getAttribute('aria-label'), 'the eye says what it does').toBe('Show password');
    expect(eye.querySelector('svg'), 'it is an icon, not words').not.toBeNull();
    expect(eye.textContent, 'no text in the eye').toBe('');

    // the leading hint icon is untouched: the eye is the only icon on the right
    expect(line.querySelectorAll('.field-icon'), 'the hint is still one icon').toHaveLength(1);
    expect(ruleFor('.field-eye'), 'the eye sits at the right edge').toMatch(/right:\s*9px/);
    expect(ruleFor('.field-wrap:has(.field-eye) > input'), 'and the typed text stops short of it')
      .toMatch(/padding-right:\s*30px/);

    fireEvent.change(password, { target: { value: 'Temp@1234' } });
    expect(password.getAttribute('type'), 'the password opens hidden').toBe('password');

    fireEvent.click(eye);
    expect(screen.getByLabelText('Password').getAttribute('type'), 'the eye shows the text').toBe('text');
    expect(screen.getByLabelText('Password').value, 'without losing what was typed').toBe('Temp@1234');
    expect(eye.getAttribute('aria-label'), 'and the eye now offers to hide it').toBe('Hide password');

    fireEvent.click(eye);
    expect(screen.getByLabelText('Password').getAttribute('type'), 'a second click hides it again').toBe('password');

    // the keyboard reaches the eye too
    fireEvent.keyDown(eye, { key: 'Enter' });
    expect(screen.getByLabelText('Password').getAttribute('type'), 'Enter flips it').toBe('text');

    // closing the sheet puts the eye back to hidden for the next member
    fireEvent.click(sheet.querySelector('.auth-overlay-close'));
    await openAddSheet(container);
    expect(screen.getByLabelText('Password').getAttribute('type'), 'the next add opens hidden').toBe('password');
  });
});

describe('the canteen setup page carries only the form', () => {
  it('shows no notices board and never asks for the notices', async () => {
    mockFetch();
    const { container } = render(
      h(AuthProvider, null, h(MemoryRouter, { initialEntries: ['/admin/setup'] }, h(AdminSetup))),
    );

    await waitFor(() => expect(calls.some((call) => call.path.endsWith('/admin/setup'))).toBe(true));
    await waitFor(() => expect(container.querySelector('.setup-submit')).not.toBeNull());

    expect(container.querySelector('.notices-container'), 'no notices container on the setup page').toBeNull();
    expect(container.querySelector('table'), 'and no board either').toBeNull();
    expect(calls.some((call) => call.path.includes('/admin/notices')), 'the page never asks for notices')
      .toBe(false);
    expect(container.querySelectorAll('form'), 'the form is what the page is').toHaveLength(1);
  });
});

describe('a sheet line never eats a dotted login id', () => {
  it('cuts a sentence only where a full stop is followed by a space or the end', () => {
    expect(splitSentences('The account is created. Login id nadia.islam, password Temp@1234.'))
      .toEqual(['The account is created.', 'Login id nadia.islam, password Temp@1234.']);
    expect(splitSentences('One line with no stop')).toEqual(['One line with no stop']);
    expect(splitSentences('')).toEqual([]);
  });
});

describe('the ribbon greets the signed-in user', () => {
  function renderRibbon(user) {
    window.localStorage.setItem('canteen.token', 'token');
    mockFetch(sessionOf(user));
    const { container } = render(
      h(AuthProvider, null, h(MemoryRouter, { initialEntries: ['/admin/members'] }, h(Ribbon, { groups: [] }))),
    );
    return container;
  }

  it('greets the member by their own name, not the canteen', async () => {
    const container = renderRibbon({ name: 'Rifat Hasan', role: 'MEMBER' });
    await waitFor(() => expect(container.querySelector('.ribbon-greeting')).not.toBeNull());

    const greeting = container.querySelector('.ribbon-greeting').textContent;
    await waitFor(() => expect(container.querySelector('.ribbon-greeting').textContent).toContain('Rifat Hasan'));
    expect(container.querySelector('.ribbon-greeting').textContent, 'the canteen is not the user')
      .not.toContain(CANTEEN);
    expect(greeting.length, 'the greeting prints something').toBeGreaterThan(0);
  });

  it('greets the org admin as ORG ADMIN, never as the canteen', async () => {
    const container = renderRibbon({ name: 'Ruma Akter', role: 'ORG_ADMIN' });
    await waitFor(() => expect(container.querySelector('.ribbon-greeting').textContent).toContain('ORG ADMIN'));

    const greeting = container.querySelector('.ribbon-greeting').textContent;
    expect(greeting, 'never the canteen name').not.toContain(CANTEEN);
    expect(greeting, 'the admin own name is not the greeting').not.toContain('Ruma Akter');
  });

  it('greets the manager by their own name too', async () => {
    const container = renderRibbon({ name: 'Karim Uddin', role: 'MANAGER' });
    await waitFor(() => expect(container.querySelector('.ribbon-greeting').textContent).toContain('Karim Uddin'));
    expect(container.querySelector('.ribbon-greeting').textContent).not.toContain(CANTEEN);
  });
});

describe('the canteen setup page shows no loading line', () => {
  it('renders nothing while the notices are on their way and the board when they land', async () => {
    let settle;
    globalThis.fetch = vi.fn(() => new Promise((resolve) => { settle = resolve; }));

    const { container } = render(h(NoticesTable));

    expect(container.firstChild, 'the setup page prints nothing at all while the notices travel').toBeNull();
    expect(container.textContent, 'the page carries no word while the notices travel').toBe('');
    expect(container.querySelector('table'), 'no empty table either').toBeNull();

    settle({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ notices: [{ id: 4, title: 'মাসিক সভা', created_at: '2026-12-01T00:00:00.000000Z' }] }),
    });

    await waitFor(() => expect(container.querySelector('table')).not.toBeNull());
    expect(container.textContent, 'the notice title is on the board').toContain('মাসিক সভা');
    expect(container.children, 'the board is the only thing the page printed').toHaveLength(1);
  });

  it('renders nothing when the notices come back empty or fail', async () => {
    globalThis.fetch = vi.fn(() => Promise.resolve({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ notices: [] }),
    }));
    const empty = render(h(NoticesTable));
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());
    expect(empty.container.textContent, 'an empty board prints nothing').toBe('');
    cleanup();

    globalThis.fetch = vi.fn(() => Promise.resolve({
      ok: false,
      status: 500,
      text: async () => JSON.stringify({ message: 'boom' }),
    }));
    const failed = render(h(NoticesTable));
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());
    expect(failed.container.textContent, 'a failed fetch prints nothing, not a loading line').toBe('');
  });
});
