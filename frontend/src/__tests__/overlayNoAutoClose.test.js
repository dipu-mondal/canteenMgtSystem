// @vitest-environment jsdom
// The rule: no sheet in the app ever takes itself down. Only the pending sheet is allowed to
// come and go with the page's own wait; a finished sheet — success, failure, an information
// note, a hint — stays until the cross in its corner is pressed. Nothing in the client may
// schedule a way out of a sheet: the only timer in the whole app is the ribbon's clock.
import { cleanup, fireEvent, render, screen, act } from '@testing-library/react';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import CreateCanteen from '../pages/CreateCanteen';
import Login from '../pages/Login';
import { RESULT_MESSAGES } from '../lib/resultMessages';

const SRC = resolve(process.cwd(), 'src');

const GOOD = {
  'Canteen name': 'Green Leaf Canteen',
  'Canteen slogan': 'Fresh & Tasty',
  'Admin login id': 'ruma.akter',
  Password: 'Strong@123',
  'Confirm password': 'Strong@123',
  'Admin email': 'ruma@example.test',
};

const CREATED = {
  token: 'fresh-token',
  user: { id: 9, name: 'Ruma Akter', role: 'ORG_ADMIN' },
  allowed_modules: ['ORG_ADMIN'],
  must_change_credentials: false,
  setup_completed: false,
  dashboard: '/admin/setup',
  subscription: { subscription_status: 'FREE_WINDOW', login_blocked: false },
};

/** Every client source file outside the tests, with its text. */
function sources(dir = SRC) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (name === '__tests__' || name === 'node_modules') continue;
      out.push(...sources(path));
      continue;
    }
    if (/\.(jsx|js)$/.test(name)) {
      out.push({ path: relative(SRC, path).replace(/\\/g, '/'), text: readFileSync(path, 'utf8') });
    }
  }
  return out;
}

const FILES = sources();

/** Anything that could bring a sheet down on its own: a timer, a frame, a scheduled callback. */
const SCHEDULER = /\b(setTimeout|setInterval|requestAnimationFrame|setImmediate)\s*\(/;

/** The files that are allowed a scheduler at all: the ribbon, for its one-second clock. */
const CLOCK_ONLY = ['components/Ribbon.jsx'];

/** The one rule, checked on every sheet a test draws: a way out exists and it is the cross. */
function oneChecker(container, { closed = false } = {}) {
  const sheet = container.querySelector('.auth-overlay');
  if (closed) {
    expect(sheet, 'the sheet is down once the cross was pressed').toBeNull();
    return;
  }
  expect(sheet, 'the sheet is still up').not.toBeNull();
  const crosses = container.querySelectorAll('.auth-overlay-close');
  expect(crosses.length, 'exactly one cross').toBe(1);
  expect(crosses[0].getAttribute('aria-label'), 'and it is named Close').toBe('Close');
  // nothing inside the sheet's body is a second way out
  const controls = container.querySelectorAll(
    '.auth-overlay-body button, .auth-overlay-body input[type="button"], .auth-overlay-body input[type="submit"]',
  );
  expect(controls.length, 'no button inside the sheet but the cross').toBe(0);

  // the whole client schedules nothing but the ribbon's clock
  const scheduling = FILES.filter((file) => SCHEDULER.test(file.text)).map((file) => file.path);
  expect(scheduling, 'no source schedules a way out of a sheet').toEqual(CLOCK_ONLY);
}

function answerWith(status, body) {
  globalThis.fetch = (url) => {
    if (url !== '/api/auth/register-canteen') {
      return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve('') });
    }
    return Promise.resolve({ ok: status < 400, status, text: () => Promise.resolve(JSON.stringify(body)) });
  };
}

function answerLoginWith(status, body) {
  globalThis.fetch = (url) => {
    if (url !== '/api/auth/login') {
      return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve('') });
    }
    return Promise.resolve({ ok: status < 400, status, text: () => Promise.resolve(JSON.stringify(body)) });
  };
}

function renderSignup() {
  return render(
    h(
      AuthProvider,
      null,
      h(
        MemoryRouter,
        { initialEntries: ['/create-canteen'] },
        h(
          Routes,
          null,
          h(Route, { path: '/create-canteen', element: h(CreateCanteen) }),
          h(Route, { path: '/admin/setup', element: h('p', null, 'general setup page') }),
          h(Route, { path: '/login', element: h(Login) }),
          h(Route, { path: '*', element: h('p', null, 'elsewhere') }),
        ),
      ),
    ),
  );
}

function renderLogin() {
  return render(
    h(
      AuthProvider,
      null,
      h(
        MemoryRouter,
        { initialEntries: ['/login'] },
        h(Routes, null, h(Route, { path: '/login', element: h(Login) }), h(Route, { path: '*', element: h('p', null, 'elsewhere') })),
      ),
    ),
  );
}

function fillAndSend() {
  for (const [label, value] of Object.entries(GOOD)) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  fireEvent.click(screen.getByRole('button', { name: /create my canteen/i }));
}

/** Let the answer land, then hold the sheet up through a long, quiet wait. */
async function waitAndSeeItStay(container, line, ms = 30000) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(container.querySelector('.auth-overlay'), 'the sheet comes up with the answer').not.toBeNull();
  expect(screen.getByText(line)).toBeTruthy();

  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

  expect(container.querySelector('.auth-overlay'), 'still up after a long wait').not.toBeNull();
  expect(screen.getByText(line), 'the same sheet, saying the same thing').toBeTruthy();
  oneChecker(container);
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

beforeEach(() => {
  window.localStorage.clear();
});

describe('no sheet takes itself down', () => {
  it('the creation success sheet stays for a long wait, and only its cross leaves', async () => {
    vi.useFakeTimers();
    answerWith(201, CREATED);
    const { container } = renderSignup();
    fillAndSend();

    await waitAndSeeItStay(container, RESULT_MESSAGES.createCanteen.success);
    expect(container.querySelector('.signup-card'), 'the form is still behind the sheet').not.toBeNull();

    // the cross is the way out, and it still goes where it should: the sign-in form
    fireEvent.click(container.querySelector('.auth-overlay-close'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    oneChecker(container, { closed: true });
    expect(container.querySelector('.auth-card'), 'the sign-in form is now on screen').not.toBeNull();
    expect(container.querySelector('.signup-card')).toBeNull();
    expect(screen.queryByText('general setup page')).toBeNull();
  });

  it('the creation failure sheet stays for a long wait too', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    answerWith(500, { message: 'Server Error' });
    const { container } = renderSignup();
    fillAndSend();

    await waitAndSeeItStay(container, RESULT_MESSAGES.createCanteen.failure);
    expect(container.querySelector('.signup-card')).not.toBeNull();
    oneChecker(container);
  });

  it('a sign-in the server could not answer stays up as a failure sheet', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    answerLoginWith(500, { message: 'Server Error' });
    const { container } = renderLogin();

    fireEvent.change(screen.getByLabelText('User id / Email'), { target: { value: 'ruma.akter' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Strong@123' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await waitAndSeeItStay(container, RESULT_MESSAGES.login.failure);
    oneChecker(container);
  });

  it('schedules nothing anywhere but the ribbon clock', () => {
    const scheduling = FILES.filter((file) => SCHEDULER.test(file.text)).map((file) => file.path);
    expect(scheduling).toEqual(CLOCK_ONLY);
  });

  it('keeps the scheduled clock honest: it only reads the time', () => {
    const ribbon = FILES.find((file) => file.path === CLOCK_ONLY[0]);
    expect(ribbon, 'the ribbon is where the one timer lives').toBeTruthy();
    const lines = ribbon.text.split('\n').filter((line) => SCHEDULER.test(line));
    expect(lines.length, 'one scheduler in the ribbon').toBe(1);
    expect(lines[0], 'and it is the clock').toMatch(/setInterval\(\s*\(\)\s*=>\s*setNow\(new Date\(\)\)/);
    expect(ribbon.text, 'nothing in the ribbon closes a sheet on a timer').not.toMatch(
      /set(Timeout|Interval)\([^)]*(close|dismiss|setOpen|setSheet)/i,
    );
  });
});
