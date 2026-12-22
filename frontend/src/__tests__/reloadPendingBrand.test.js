// @vitest-environment jsdom
// A signed-in page that is reloaded opens its pending sheet before the api has answered, so at
// that moment there is no session to read. The browser keeps the canteen it just signed in, and
// the sheet opens on that canteen's logo, name and slogan — never on the app's own — until the
// session answers and takes over. A visitor with no token sees the app, whatever is left in
// storage, and signing out drops the kept canteen. Every test ends with the one checker, which
// reads the rendered head rule by rule: one title, one line, one mark, and no canteen without a
// token.
import { cleanup, render, waitFor } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider, useAuth } from '../auth/AuthContext';
import ProtectedRoute from '../auth/ProtectedRoute';
import { OverlayHead } from '../components/OverlayShell';
import PendingOverlay from '../components/PendingOverlay';
import { getToken, setToken } from '../lib/api';
import { APP_SLOGAN, APP_TITLE, forgetBrand, rememberBrand, rememberedBrand, sheetBrand } from '../lib/branding';

const CANTEEN = {
  logo: '/storage/logos/rupa.png',
  initial: 'R',
  name: 'Rupa canteen',
  slogan: 'Fresh food every day',
};

const RENAMED = {
  logo: '/storage/logos/rupa-new.png',
  initial: 'R',
  name: 'Rupa canteen and bakery',
  slogan: 'Baked every morning',
};

/** A session answer the way the api hands one over. */
function sessionOf(canteen = CANTEEN) {
  return {
    user: {
      id: 7,
      name: 'Ruma Akter',
      login_id: 'rupa01',
      email: null,
      phone: null,
      role: 'MEMBER',
      canteen_id: 3,
      canteen_name: canteen.name,
      canteen_slogan: canteen.slogan,
      canteen_logo: canteen.logo,
      canteen_initial: canteen.initial,
    },
    must_change_credentials: false,
    allowed_modules: ['MEMBER'],
    setup_completed: true,
    dashboard: '/member/dashboard',
    subscription: null,
  };
}

const text = (body) => async () => JSON.stringify(body);

/** The head a kept brand must render: its name as the title, its line as the slogan. */
const onCanteen = (canteen) => ({ title: canteen.name, slogan: canteen.slogan, logo: canteen.logo });

/** What the sheet head prints, or null where no head is on screen. */
function headOf(container) {
  const head = container.querySelector('.auth-overlay-head');
  if (!head) return null;

  const title = head.querySelector('.auth-app-title')?.textContent ?? null;
  const slogan = head.querySelector('.slogan')?.textContent ?? null;
  const mark = head.querySelector('.tenant-logo') ?? head.querySelector('.brand-mark') ?? null;

  return {
    title,
    slogan,
    canteen: Boolean(head.querySelector('.tenant-logo')),
    app: Boolean(head.querySelector('.brand-mark')),
    logo: mark?.tagName === 'IMG' ? mark.getAttribute('src') : null,
  };
}

/** The checker: a head prints one title, one line and one mark, and only a token sees a canteen. */
function oneChecker(container, expected) {
  const head = headOf(container);
  expect(head, 'a sheet head is on screen').not.toBeNull();
  expect(head.title, 'one title').toBeTruthy();
  expect(head.slogan, 'one line under it').toBeTruthy();
  expect(head.canteen !== head.app, 'exactly one mark, never both').toBe(true);

  // the three lines always tell the same story: the app's pair, or one canteen's pair
  if (!head.canteen) {
    expect(head.title, 'the app introduces itself').toBe(APP_TITLE);
    expect(head.slogan, 'the app with its own line').toBe(APP_SLOGAN);
  }
  expect(head.title === APP_TITLE && head.slogan !== APP_SLOGAN, 'an app title with a canteen line').toBe(false);

  // a visitor with no token waiting for a session is nobody's canteen
  let token = null;
  try {
    token = getToken();
  } catch {
    token = null;
  }
  if (!token) {
    expect(head.canteen, 'no canteen for a visitor').toBe(false);
    expect(head.title, 'the app opens for a visitor').toBe(APP_TITLE);
  }

  if (expected) {
    expect(head.title, 'the title the sheet must open on').toBe(expected.title);
    if (expected.slogan) expect(head.slogan, 'the line under it').toBe(expected.slogan);
    if (expected.logo !== undefined) expect(head.logo, 'the mark beside it').toBe(expected.logo);
  }
}

/** A protected user page whose session answer the test decides when to hand over. */
function userPageWithHeldAnswer() {
  let answer = null;
  const original = globalThis.fetch;

  globalThis.fetch = vi.fn((url) => {
    if (url === '/api/auth/me') {
      return new Promise((resolve) => {
        answer = resolve;
      });
    }
    return Promise.resolve({ ok: true, status: 200, text: text(null) });
  });

  const view = render(
    h(
      AuthProvider,
      null,
      h(
        MemoryRouter,
        { initialEntries: ['/member/dashboard'] },
        h(
          Routes,
          null,
          h(
            Route,
            { path: '/member/dashboard', element: h(ProtectedRoute, { module: 'MEMBER' }, h('div', null, 'member page')) },
          ),
          h(Route, { path: '/login', element: h('div', null, 'portal') }),
        ),
      ),
    ),
  );

  return {
    ...view,
    respond: (canteen) =>
      answer({ ok: true, status: 200, text: text(sessionOf(canteen)) }),
    restore: () => {
      globalThis.fetch = original;
    },
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('the brand a sheet opens on while the session is on its way', () => {
  it('keeps a canteen only while a token waits for it, and forgets it on request', () => {
    expect(sheetBrand(null), 'nothing kept, nobody signed in').toBeNull();

    rememberBrand(sessionOf(CANTEEN));
    expect(rememberedBrand()).toEqual(CANTEEN);
    expect(sheetBrand(null), 'typed in but no token to answer for it').toBeNull();

    setToken('token');
    expect(sheetBrand(null), 'the kept canteen while the session is on its way').toEqual(CANTEEN);
    expect(sheetBrand(sessionOf(RENAMED)), 'a live session outranks what was kept').toEqual(RENAMED);

    forgetBrand();
    expect(rememberedBrand(), 'forgotten').toBeNull();
    expect(sheetBrand(null), 'no canteen to open on any more').toBeNull();
  });

  it('opens a reloaded user page on the canteen kept in the browser, not on the app', () => {
    setToken('token');
    rememberBrand(sessionOf(CANTEEN));

    const page = userPageWithHeldAnswer();
    try {
      const sheet = page.container.querySelector('.auth-overlay');
      expect(sheet, 'the pending sheet is up while the session is on its way').not.toBeNull();
      expect(sheet.getAttribute('aria-label'), 'the sheet names the wait').toBe('Please wait.');
      expect(page.container.querySelector('.auth-overlay-body').lastElementChild.textContent).toBe(
        'Loading your workspace.',
      );

      oneChecker(page.container, onCanteen(CANTEEN));
      expect(headOf(page.container).title, 'the canteen, not the app').not.toBe(APP_TITLE);
    } finally {
      page.restore();
    }
  });

  it('steps to the live session when the api answers, canteen renamed and all', async () => {
    setToken('token');
    rememberBrand(sessionOf(CANTEEN));

    const page = userPageWithHeldAnswer();
    try {
      oneChecker(page.container, onCanteen(CANTEEN));

      page.respond(RENAMED);

      await waitFor(() => expect(page.container.textContent).toContain('member page'));
      expect(rememberedBrand(), 'the kept canteen follows the session that answered').toEqual(RENAMED);

      // a second reload now opens on the renamed canteen, not the one kept before it
      cleanup();
      const again = userPageWithHeldAnswer();
      try {
        oneChecker(again.container, onCanteen(RENAMED));
      } finally {
        again.restore();
      }
    } finally {
      page.restore();
    }
  });

  it('shows the logo the canteen uploaded once a session has answered with it', async () => {
    setToken('token');
    rememberBrand(sessionOf({ ...CANTEEN, logo: null, initial: 'R' }));

    const page = userPageWithHeldAnswer();
    try {
      expect(headOf(page.container).logo, 'no logo yet, the letter stands in').toBeNull();
      expect(page.container.querySelector('.tenant-logo--initial'), 'the drawn circle').not.toBeNull();

      page.respond(CANTEEN);
      await waitFor(() => expect(page.container.textContent).toContain('member page'));

      cleanup();
      const again = userPageWithHeldAnswer();
      try {
        oneChecker(again.container, onCanteen(CANTEEN));
      } finally {
        again.restore();
      }
    } finally {
      page.restore();
    }
  });

  it('opens on the app for a visitor, whatever a previous visit left in storage', () => {
    rememberBrand(sessionOf(CANTEEN));
    expect(rememberedBrand(), 'the previous visit is still in storage').toEqual(CANTEEN);

    const { container } = render(h(AuthProvider, null, h(OverlayHead)));
    oneChecker(container, { title: APP_TITLE, slogan: APP_SLOGAN });
    expect(container.textContent, 'not a word of the canteen').not.toContain(CANTEEN.name);
  });

  it('drops the kept canteen when the user signs out', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = vi.fn((url) =>
      Promise.resolve({
        ok: true,
        status: 200,
        text: text(url === '/api/auth/login' ? { ...sessionOf(CANTEEN), token: 'fresh-token' } : null),
      }),
    );

    let auth = null;
    function Probe() {
      auth = useAuth();
      return h(OverlayHead);
    }

    try {
      const { container } = render(
        h(AuthProvider, null, h(MemoryRouter, { initialEntries: ['/'] }, h(Probe))),
      );

      await waitFor(() => expect(auth?.loading).toBe(false));
      await auth.login('rupa01', 'Secret@123');
      await waitFor(() => expect(rememberedBrand()).toEqual(CANTEEN));
      oneChecker(container, onCanteen(CANTEEN));

      await auth.logout();

      expect(getToken(), 'the token is gone').toBeNull();
      expect(rememberedBrand(), 'the canteen goes with it').toBeNull();
      await waitFor(() => oneChecker(container, { title: APP_TITLE, slogan: APP_SLOGAN }));
    } finally {
      globalThis.fetch = original;
    }
  });

  it('drops the kept canteen when the api refuses the session on reload', async () => {
    const original = globalThis.fetch;
    setToken('stale-token');
    rememberBrand(sessionOf(CANTEEN));
    globalThis.fetch = vi.fn(() =>
      Promise.resolve({ ok: false, status: 401, text: text({ message: 'Unauthenticated.' }) }),
    );

    try {
      const { container } = render(
        h(
          AuthProvider,
          null,
          h(MemoryRouter, { initialEntries: ['/member/dashboard'] }, h(Routes, null, h(Route, { path: '*', element: h(OverlayHead) }))),
        ),
      );

      await waitFor(() => expect(rememberedBrand()).toBeNull());
      expect(getToken(), 'the refused token is gone').toBeNull();
      oneChecker(container, { title: APP_TITLE, slogan: APP_SLOGAN });
    } finally {
      globalThis.fetch = original;
    }
  });

  it('leaves the shared pending sheet unchanged for a plain sheet with no provider', () => {
    const { container } = render(h(PendingOverlay, { label: 'Please wait.', message: 'Loading the report.' }));
    oneChecker(container, { title: APP_TITLE, slogan: APP_SLOGAN });
  });
});
