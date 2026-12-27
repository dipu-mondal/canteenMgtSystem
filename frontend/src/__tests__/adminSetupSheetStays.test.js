// @vitest-environment jsdom
// The canteen setup form: a saved setup keeps its success sheet until the cross is pressed, and a
// select in a field takes the same green wash as a filled text box once it holds a value.
import { cleanup, fireEvent, render, screen, act } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import AdminSetup from '../pages/AdminSetup';
import { RESULT_MESSAGES } from '../lib/resultMessages';

const CSS = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');

const SESSION = {
  user: { id: 1, name: 'Ruma Akter', role: 'ORG_ADMIN' },
  role: 'ORG_ADMIN',
  canteen_name: 'Green Leaf Canteen',
  canteen_logo_url: null,
  must_change_credentials: false,
  setup_completed: false,
  allowed_modules: ['ORG_ADMIN'],
  subscription: { subscription_status: 'FREE_WINDOW', login_blocked: true },
};

const CANTEEN = {
  canteen: {
    name: 'Green Leaf Canteen',
    slogan: 'Fresh every day',
    email: 'green@test.local',
    address: 'House 4, Station Road, Dhanmondi, Dhaka',
    division: 'Dhaka',
    district: 'Dhaka',
    thana: 'Dhanmondi',
    area: 'Station Road',
    phone: '01700000000',
  },
};

/** The save is the only write; everything else the page asks for is answered read-only. */
function mockFetch() {
  globalThis.fetch = vi.fn((url, options = {}) => {
    const path = String(url);
    const method = options.method ?? 'GET';
    const answer = (body) => Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(JSON.stringify(body)) });

    if (path.endsWith('/auth/me')) return answer(SESSION);
    if (path.endsWith('/admin/notices')) return answer({ notices: [] });
    if (path.endsWith('/admin/setup') && method === 'GET') return answer(CANTEEN);
    if (path.endsWith('/admin/setup') && method === 'POST') return answer({ canteen: CANTEEN.canteen });
    return answer({});
  });
}

/** The one checker: the sheet is up, it carries one cross, and nothing inside it closes it. */
function oneChecker(container) {
  const sheet = container.querySelector('.auth-overlay');
  expect(sheet, 'the saved sheet is up').not.toBeNull();
  const crosses = container.querySelectorAll('.auth-overlay-close');
  expect(crosses.length, 'exactly one cross').toBe(1);
  expect(crosses[0].getAttribute('aria-label'), 'and it is named Close').toBe('Close');
  expect(
    container.querySelectorAll('.auth-overlay-body button, .auth-overlay-body input[type="submit"]').length,
    'no button inside the sheet but the cross',
  ).toBe(0);
  expect(
    container.querySelectorAll('[role="dialog"]').length,
    'one sheet at a time',
  ).toBe(1);
}

function renderSetup() {
  mockFetch();
  return render(
    h(
      AuthProvider,
      null,
      h(
        MemoryRouter,
        { initialEntries: ['/admin/setup'] },
        h(
          Routes,
          null,
          h(Route, { path: '/admin/setup', element: h(AdminSetup) }),
          h(Route, { path: '/admin/dashboard', element: h('p', null, 'the dashboard is on screen') }),
          h(Route, { path: '*', element: h('p', null, 'elsewhere') }),
        ),
      ),
    ),
  );
}

beforeEach(() => window.localStorage.clear());

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the canteen setup sheet', () => {
  it('stays after the save through a long wait, and its cross is what walks on', async () => {
    vi.useFakeTimers();
    const { container } = renderSetup();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    fireEvent.click(container.querySelector('.setup-submit'));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(screen.getByText(RESULT_MESSAGES.generalSetup.success), 'the saved sheet comes up').toBeTruthy();
    oneChecker(container);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30000);
    });

    expect(screen.getByText(RESULT_MESSAGES.generalSetup.success), 'still saying the same thing').toBeTruthy();
    expect(screen.queryByText('the dashboard is on screen'), 'nobody was walked off the page').toBeNull();
    oneChecker(container);

    fireEvent.click(container.querySelector('.auth-overlay-close'));

    expect(container.querySelector('.auth-overlay'), 'the cross takes the sheet down').toBeNull();
    expect(screen.getByText('the dashboard is on screen'), 'and lands on the dashboard').toBeTruthy();
  });

  it('a refused save closes on its cross and stays on the form', async () => {
    vi.useFakeTimers();
    const { container } = renderSetup();

    globalThis.fetch = vi.fn((url, options = {}) => {
      const path = String(url);
      const method = options.method ?? 'GET';
      const answer = (body, status = 200) => Promise.resolve({
        ok: status < 400, status, text: () => Promise.resolve(JSON.stringify(body)),
      });

      if (path.endsWith('/auth/me')) return answer(SESSION);
      if (path.endsWith('/admin/notices')) return answer({ notices: [] });
      if (path.endsWith('/admin/setup') && method === 'GET') return answer(CANTEEN);
      if (path.endsWith('/admin/setup') && method === 'POST') return answer({ message: 'The setup was refused.' }, 422);
      return answer({});
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    fireEvent.click(container.querySelector('.setup-submit'));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(screen.getByText(RESULT_MESSAGES.generalSetup.failure), 'the bad end is on screen').toBeTruthy();
    oneChecker(container);

    fireEvent.click(container.querySelector('.auth-overlay-close'));

    expect(container.querySelector('.auth-overlay'), 'the cross takes the sheet down').toBeNull();
    expect(screen.queryByText('the dashboard is on screen'), 'a refused save never leaves the form').toBeNull();
    expect(container.querySelector('.setup-submit'), 'the form is still there').not.toBeNull();
  });
});

describe('a select that holds a value', () => {
  it('reads its fill from the option it shows, not from an attribute React never writes', () => {
    // a controlled select carries no value attribute, so testing that attribute can never tell
    // a filled box from an empty one: every select rule has to key on the option that is checked
    const selectRules = CSS.match(/\.field[^{}]*select[^{}]*\{/g) ?? [];
    expect(selectRules.length, 'the stylesheet styles its selects').toBeGreaterThan(0);
    for (const rule of selectRules) {
      expect(rule, `${rule.trim()} must not key on the select's own value attribute`)
        .not.toMatch(/select(?:\[value|:not\(\[value)/);
    }
    expect(CSS, 'the fill comes from the option that is showing')
      .toContain(".field select:not(:focus):not(:disabled):not(:has(option[value='']:checked))");
    expect(CSS, 'and it uses the same green wash as a filled text box')
      .toMatch(/\.field select:not\(:focus\):not\(:disabled\):not\(:has\(option\[value=''\]:checked\)\)\s*\{\s*--field-plate: var\(--auth-filled\);/);
  });

  it('paints the plate the field decided on, so a filled select is green and an empty one is not', () => {
    const select = CSS.slice(CSS.indexOf('.field-wrap > select {'), CSS.indexOf('.field-wrap > input:disabled,'));
    expect(select, 'the select block exists').not.toBe('');
    expect(select, 'the background is the field plate').toContain('background-color: var(--field-plate);');
    expect(select, 'not a hardcoded empty-field colour').not.toContain('background-color: var(--auth-field);');
    expect(select, 'and nothing paints it filled unconditionally').not.toContain('background-color: var(--auth-filled);');
    expect(CSS, 'a disabled select keeps its grey').toMatch(/\.field-wrap > select:disabled \{ background-color: var\(--auth-hover\);/);
  });
});
