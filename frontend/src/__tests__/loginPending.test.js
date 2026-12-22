// @vitest-environment jsdom
// While the sign-in request is on its way the form shows the shared pending sheet, and the
// submit control keeps the very words it had. The sheet leaves the moment the api answers,
// either way. Each test ends with the one checker that holds the button and the sheet together.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import { APP_SLOGAN, APP_TITLE } from '../lib/branding';
import Login from '../pages/Login';

function source(name) {
  const path = ['..', '.', '../backend/app', 'backend/app'].map((dir) => resolve(process.cwd(), dir, name)).find(existsSync);
  return readFileSync(path, 'utf8');
}

function renderLogin() {
  return render(
    h(
      AuthProvider,
      null,
      h(
        MemoryRouter,
        { initialEntries: ['/login'] },
        h(
          Routes,
          null,
          h(Route, { path: '/login', element: h(Login) }),
          h(Route, { path: '/**', element: h('p', null, 'somewhere else') }),
        ),
      ),
    ),
  );
}

const submitOf = (container) => container.querySelector('.auth-card input[type="submit"]');

function fill(container, id = 'rifat01', word = 'Secret@123') {
  fireEvent.change(screen.getByLabelText(/user id \/ email/i), { target: { value: id } });
  fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: word } });
}

/** The checker: the label never moves, and the sheet is up exactly while the api is silent. */
function oneChecker(container, { pending }) {
  const submit = submitOf(container);
  expect(submit, 'the one submit control').not.toBeNull();
  expect(submit.value, 'the submit words never move').toBe('Sign in');
  expect(container.querySelectorAll('.auth-overlay').length, 'never more than one sheet').toBeLessThan(2);

  if (pending) {
    expect(container.querySelector('.auth-overlay'), 'the sheet is up while the api is silent').not.toBeNull();
    expect(submit.disabled, 'a second press is refused').toBe(true);
  } else {
    expect(container.querySelector('.auth-overlay'), 'no sheet once the api has answered').toBeNull();
    expect(submit.disabled, 'the form takes a press again').toBe(false);
  }
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the pending sheet on the sign-in form', () => {
  it('puts the built sheet up, and leaves the submit label exactly as it was', async () => {
    const original = globalThis.fetch;
    let answer;
    const fetchSpy = vi.fn(() => new Promise((settle) => { answer = settle; }));
    globalThis.fetch = fetchSpy;

    try {
      const { container } = renderLogin();
      oneChecker(container, { pending: false });

      fill(container);
      fireEvent.submit(container.querySelector('.auth-card'));
      await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));

      // the label is the same word before, during and after: no busy wording is ever swapped in
      oneChecker(container, { pending: true });
      expect(screen.getByRole('button', { name: 'Sign in' }), 'still called Sign in').toBeTruthy();

      // the very sheet the create-canteen form already showed, with the app head and one line
      const dialog = container.querySelector('.auth-overlay');
      expect(dialog.getAttribute('role')).toBe('dialog');
      expect(dialog.getAttribute('aria-modal')).toBe('true');
      expect(dialog.getAttribute('aria-label')).toBe('Verifying login');
      expect(dialog.querySelector('.auth-overlay-head .brand-mark'), 'the app logo').not.toBeNull();
      expect(dialog.querySelector('.auth-overlay-head .auth-app-title').textContent).toBe(APP_TITLE);
      expect(dialog.querySelector('.auth-overlay-head .slogan').textContent).toBe(APP_SLOGAN);
      expect(dialog.querySelectorAll('.auth-overlay-body svg').length, 'the spinner').toBeGreaterThan(0);
      expect(dialog.querySelector('.auth-overlay-body .muted').textContent).toBe('Your data is being processing.');
      expect(dialog.querySelectorAll('button, input, select, textarea').length, 'nothing to press on it').toBe(0);

      // the api refuses: the sheet leaves, the mark the api named lands on its field
      answer({
        ok: false,
        status: 422,
        text: () => Promise.resolve(JSON.stringify({
          message: 'These credentials do not match our records.',
          errors: { login_id: ['These credentials do not match our records.'] },
        })),
      });

      await vi.waitFor(() => expect(container.querySelector('.auth-overlay')).toBeNull());
      oneChecker(container, { pending: false });
      expect(container.querySelector('.auth-field--error'), 'the field it named carries the mark').not.toBeNull();
    } finally {
      globalThis.fetch = original;
    }
  });

  it('takes the sheet down when the connection drops, and lets the form be pressed again', async () => {
    const original = globalThis.fetch;
    let fail;
    globalThis.fetch = vi.fn(() => new Promise((_, reject) => { fail = reject; }));

    try {
      const { container } = renderLogin();
      fill(container);
      fireEvent.submit(container.querySelector('.auth-card'));
      await vi.waitFor(() => expect(fail, 'the request left the browser').toBeTypeOf('function'));
      oneChecker(container, { pending: true });

      fail(new Error('no network'));

      await vi.waitFor(() => expect(container.querySelector('.auth-overlay')).toBeNull());
      oneChecker(container, { pending: false });
    } finally {
      globalThis.fetch = original;
    }
  });

  it('is the same shared sheet the two forms sit under', () => {
    const login = source('src/pages/Login.jsx');
    const create = source('src/pages/CreateCanteen.jsx');

    // one component, imported by both forms: the sheet was built once and is reused
    expect(login).toContain("import PendingOverlay from '../components/PendingOverlay'");
    expect(create).toContain("import PendingOverlay from '../components/PendingOverlay'");
    expect(login).toContain('{busy && <PendingOverlay label="Verifying login" />}');
    expect(create).toContain('{busy && <PendingOverlay label="Creating canteen" />}');

    // the words on the submit control are fixed: its value is a plain word, never an expression
    // that could swap a second label in while the request is out
    const submitLine = login.split('\n').find((line) => line.includes('type="submit"'));
    expect(submitLine, 'the submit control is on a line of its own').toBeTruthy();
    expect(submitLine, 'the label cannot move: it is a fixed word').not.toMatch(/value=\{/);
    expect(submitLine).toContain('value="Sign in"');
    expect(submitLine).toContain('disabled={busy}');
  });
});
