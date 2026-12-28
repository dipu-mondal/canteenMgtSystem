// @vitest-environment jsdom
// Two things the signed-in shell has to get right: the name printed beside the account mark, and
// what the screen shows while a canteen logo travels to the api. An org admin is the canteen and
// not a person, so that one place reads ORG ADMIN; everyone else reads their own name. And the
// logo upload keeps the page it started on: the pending sheet first, then the good end or the bad
// one, never a blank screen. Every test ends with the one checker that holds those two together.
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import Ribbon from '../components/Ribbon';
import SidebarBrand from '../components/SidebarBrand';
import { RESULT_MESSAGES } from '../lib/resultMessages';

const CANTEEN = 'Rupa canteen';

function sessionOf(user) {
  return {
    user: {
      id: 7,
      name: '',
      login_id: 'rupa01',
      email: 'rupa@example.test',
      phone: null,
      role: 'MEMBER',
      canteen_id: 3,
      canteen_name: CANTEEN,
      canteen_slogan: 'Fresh food every day',
      canteen_logo: null,
      canteen_initial: 'R',
      ...user,
    },
    must_change_credentials: false,
    allowed_modules: [],
    setup_completed: true,
    dashboard: '/member',
    subscription: null,
  };
}

/** A fetch that answers the routes it was given; the value named `hold:<route>` is settled by hand. */
function answerWith(handlers) {
  const calls = [];
  globalThis.fetch = vi.fn(async (url, init = {}) => {
    const key = `${(init.method ?? 'GET').toUpperCase()} ${url}`;
    calls.push(key);
    const answer = handlers[key];
    if (answer === undefined) throw new Error(`no answer wired for ${key}`);
    const { status = 200, body = null } = await answer();
    return {
      ok: status >= 200 && status < 300,
      status,
      text: async () => (body === null ? '' : JSON.stringify(body)),
    };
  });
  return calls;
}

const NAME_OF = (container) => container.querySelector('.ribbon-account-name')?.textContent;
const sheetLabel = (container) => container.querySelector('.auth-overlay')?.getAttribute('aria-label');

/** The checker: the page never leaves, and it never wears two sheets at once. */
function oneChecker(container, { page }) {
  expect(container.querySelector(page), 'the page the user was on is still there').not.toBeNull();
  expect(container.querySelectorAll('.auth-overlay').length, 'never more than one sheet').toBeLessThan(2);
  const sheet = container.querySelector('.auth-overlay');
  if (sheet) {
    expect(sheet.getAttribute('role'), 'a dialog').toBe('dialog');
    expect(sheet.getAttribute('aria-modal'), 'over the page').toBe('true');
  }
}

function renderRibbon(user) {
  window.localStorage.setItem('canteen.token', 'token');
  answerWith({ 'GET /api/auth/me': () => ({ body: sessionOf(user) }) });
  const { container } = render(
    h(AuthProvider, null, h(MemoryRouter, { initialEntries: ['/member'] }, h(Ribbon, { groups: [] }))),
  );
  return container;
}

function renderSidebar(user) {
  window.localStorage.setItem('canteen.token', 'token');
  const calls = answerWith({
    'GET /api/auth/me': () => ({ body: sessionOf(user) }),
    'POST /api/admin/logo': () => new Promise((settle) => { held.logo = settle; }),
  });
  const { container } = render(
    h(
      AuthProvider,
      null,
      h(
        MemoryRouter,
        { initialEntries: ['/admin/setup'] },
        h(
          'div',
          { className: 'content' },
          h(SidebarBrand, { logo: null, initial: 'R', name: CANTEEN }),
        ),
      ),
    ),
  );
  return { container, calls };
}

const held = { logo: null };

function pickLogo(container) {
  const file = new File(['x'], 'logo.png', { type: 'image/png' });
  fireEvent.change(container.querySelector('.tenant-file'), { target: { files: [file] } });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
  held.logo = null;
});

describe('the name beside the account mark in the ribbon', () => {
  it('prints an ordinary user their own name, not the canteen', async () => {
    const container = renderRibbon({ name: 'Rifat Hasan', role: 'MEMBER' });

    await waitFor(() => expect(NAME_OF(container)).toBe('Rifat Hasan'));
    oneChecker(container, { page: '.ribbon' });

    expect(NAME_OF(container), 'never the canteen name').not.toBe(CANTEEN);
    // the greeting names the signed-in user too, never the canteen
    expect(container.querySelector('.ribbon-greeting').textContent).toContain('Rifat Hasan');
    expect(container.querySelector('.ribbon-greeting').textContent).not.toContain(CANTEEN);
    // a member is a person: the account mark is their own photo (their initial until there is one)
    const mark = container.querySelector('.ribbon-account-btn .tenant-logo');
    expect(mark).not.toBeNull();
    expect(mark.getAttribute('aria-label')).toBe('Rifat Hasan photo');
  });

  it('prints a manager their own name too', async () => {
    const container = renderRibbon({ name: 'Kulsum Akter', role: 'MANAGER' });

    await waitFor(() => expect(NAME_OF(container)).toBe('Kulsum Akter'));
    oneChecker(container, { page: '.ribbon' });
  });

  it('prints ORG ADMIN for an org admin, whatever person is on the account', async () => {
    const container = renderRibbon({ name: 'Rupa Khatun', role: 'ORG_ADMIN' });

    await waitFor(() => expect(NAME_OF(container)).toBe('ORG ADMIN'));
    oneChecker(container, { page: '.ribbon' });

    expect(NAME_OF(container), 'the person is never named here').not.toContain('Rupa Khatun');
    expect(NAME_OF(container), 'the canteen is not named here either').not.toBe(CANTEEN);

    // the Org Admin is the canteen itself: both marks are the canteen logo
    for (const mark of container.querySelectorAll('.ribbon-id .tenant-logo, .ribbon-account-btn .tenant-logo')) {
      expect(mark.getAttribute('aria-label') ?? mark.getAttribute('alt')).toBe(`${CANTEEN} logo`);
      expect(mark.classList.contains('tenant-logo--photo'), 'the canteen logo keeps its own look').toBe(false);
    }
  });

  it('shows a member\'s own photo beside the page name and in the account capsule', async () => {
    const container = renderRibbon({ name: 'Rifat Hasan', role: 'MEMBER', photo: '/storage/member-photos/3/rifat.jpg' });

    await waitFor(() => expect(NAME_OF(container)).toBe('Rifat Hasan'));
    const marks = [...container.querySelectorAll('.ribbon-id img.tenant-logo, .ribbon-account-btn img.tenant-logo')];
    expect(marks, 'both pictures are the photo').toHaveLength(2);
    for (const mark of marks) {
      expect(mark.getAttribute('src')).toBe('/storage/member-photos/3/rifat.jpg');
      expect(mark.getAttribute('alt')).toBe('Rifat Hasan photo');
      expect(mark.classList.contains('tenant-logo--photo'), 'the photo wears the thin circle').toBe(true);
    }
  });
});

describe('the sheets a logo upload raises', () => {
  it('puts the pending sheet up while the file is on its way, then the success sheet, and keeps the page', async () => {
    globalThis.URL.createObjectURL = vi.fn(() => 'blob:preview');
    const { container, calls } = renderSidebar({ name: 'Rupa Khatun', role: 'ORG_ADMIN' });
    await waitFor(() => expect(calls).toContain('GET /api/auth/me'));
    oneChecker(container, { page: '.tenant-brand' });

    pickLogo(container);

    // the wait: the shared pending sheet, named for this work, with nothing to press
    await waitFor(() => expect(sheetLabel(container)).toBe('Canteen logo'));
    oneChecker(container, { page: '.tenant-brand' });
    const pending = container.querySelector('.auth-overlay');
    const body = pending.querySelector('.auth-overlay-body');
    expect(body.lastElementChild.textContent, 'the line the user reads last').toBe('Uploading the logo.');
    expect(pending.querySelectorAll('button, input, select, textarea').length, 'nothing to press on it').toBe(0);

    // the api answers: the good end, on the page that started the upload
    held.logo({ status: 200, body: { message: 'Logo saved.' } });
    await waitFor(() =>
      expect(container.querySelector('.auth-overlay-body')?.textContent).toContain(
        RESULT_MESSAGES.tenantLogo.success,
      ),
    );
    oneChecker(container, { page: '.tenant-brand' });
    expect(container.querySelector('.auth-overlay').textContent, 'the good word').toContain('SUCCESS !');
    expect(container.querySelector('.tenant-brand'), 'the sidebar is still on screen').not.toBeNull();
  });

  it('raises the failed sheet when the api refuses, and still keeps the page', async () => {
    globalThis.URL.createObjectURL = vi.fn(() => 'blob:preview');
    const { container, calls } = renderSidebar({ name: 'Rupa Khatun', role: 'ORG_ADMIN' });
    await waitFor(() => expect(calls).toContain('GET /api/auth/me'));

    pickLogo(container);
    await waitFor(() => expect(sheetLabel(container)).toBe('Canteen logo'));

    held.logo({ status: 422, body: { message: 'The logo must be a square image.' } });
    await waitFor(() =>
      expect(container.querySelector('.auth-overlay-body')?.textContent).toContain(
        RESULT_MESSAGES.tenantLogo.failure,
      ),
    );
    oneChecker(container, { page: '.tenant-brand' });
    expect(container.querySelector('.auth-overlay').textContent, 'the bad word').toContain('FAILED !');
    expect(container.querySelector('.tenant-brand'), 'the sidebar is still on screen').not.toBeNull();
  });

  it('names both ends of the logo wait in the shared copy file', () => {
    expect(RESULT_MESSAGES.tenantLogo, 'the operation the sidebar names').toBeTruthy();
    expect(RESULT_MESSAGES.tenantLogo.success).toMatch(/logo/i);
    expect(RESULT_MESSAGES.tenantLogo.failure).toMatch(/logo/i);
  });
});
