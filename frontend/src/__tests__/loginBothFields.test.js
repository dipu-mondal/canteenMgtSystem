// @vitest-environment jsdom
// The sign-in form marks its two fields together: when either one holds wrong data (a malformed
// user id, a password that breaks the rules, an empty field on a try, or credentials the api turns
// down), both the User id / Email field and the Password field carry the error mark. Fixing the
// data lifts the mark from both at once.
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import Login from '../pages/Login';

function renderLogin() {
  return render(
    h(AuthProvider, null,
      h(MemoryRouter, { initialEntries: ['/login'] },
        h(Routes, null, h(Route, { path: '/login', element: h(Login) })))),
  );
}

const idInput = (container) => container.querySelector('input[aria-label="User id / Email"]');
const wordInput = (container) => container.querySelector('input[aria-label="Password"]');
const marks = (container) => [idInput(container), wordInput(container)].map((input) => [
  input.closest('.auth-field').className.includes('auth-field--error'),
  input.getAttribute('aria-invalid'),
]);
const BOTH = [[true, 'true'], [true, 'true']];
const NONE = [[false, 'false'], [false, 'false']];

let original;
afterEach(() => {
  cleanup();
  if (original) globalThis.fetch = original;
  original = undefined;
});

describe('the sign-in fields share one error mark', () => {
  it('marks both fields when only the user id is wrong, and lifts both once it is fixed', () => {
    const { container } = renderLogin();
    fireEvent.change(idInput(container), { target: { value: 'ab' } });
    fireEvent.blur(idInput(container));
    expect(marks(container), 'a too-short user id marks both').toEqual(BOTH);

    fireEvent.change(idInput(container), { target: { value: 'admin1' } });
    expect(marks(container), 'a good user id clears both').toEqual(NONE);
  });

  it('marks both fields when only the password is wrong', () => {
    const { container } = renderLogin();
    fireEvent.change(idInput(container), { target: { value: 'admin1' } });
    fireEvent.change(wordInput(container), { target: { value: 'short' } });
    fireEvent.blur(wordInput(container));
    expect(marks(container)).toEqual(BOTH);

    fireEvent.change(wordInput(container), { target: { value: 'Admin@123' } });
    expect(marks(container)).toEqual(NONE);
  });

  it('marks both fields when one is left empty on a try', () => {
    const { container } = renderLogin();
    fireEvent.change(idInput(container), { target: { value: 'admin1' } });
    fireEvent.submit(container.querySelector('.auth-card'));
    expect(marks(container)).toEqual(BOTH);
  });

  it('marks both fields when the api turns the credentials down, and typing in either lifts both', async () => {
    original = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = () => {
      calls += 1;
      return Promise.resolve({
        ok: false,
        status: 422,
        text: () => Promise.resolve(JSON.stringify({
          message: 'These credentials do not match our records.',
          errors: { login_id: ['These credentials do not match our records.'] },
        })),
      });
    };

    const { container } = renderLogin();
    fireEvent.change(idInput(container), { target: { value: 'admin1' } });
    fireEvent.change(wordInput(container), { target: { value: 'Wrong@123' } });
    fireEvent.submit(container.querySelector('.auth-card'));
    await waitFor(() => expect(calls).toBe(1));
    await waitFor(() => expect(marks(container)).toEqual(BOTH));

    fireEvent.change(wordInput(container), { target: { value: 'Admin@123' } });
    expect(marks(container), 'a fresh try starts clean on both').toEqual(NONE);
  });

  it('keeps the red edge on a marked field while the cursor is in it', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const errorRule = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .find(([, list, body]) => list.split(',').map((s) => s.trim()).includes('.auth-field--error') && /border-color/.test(body));
    expect(errorRule, 'the error rule').toBeTruthy();
    const selectors = errorRule[1].split(',').map((s) => s.replace(/\s+/g, ' ').trim());
    // focus lights a plain field green; a marked field stays red even then, empty or not
    expect(selectors).toContain('.auth-field--error:focus-within');
  });

  it('leaves both fields plain while nothing is wrong', () => {
    const { container } = renderLogin();
    expect(marks(container)).toEqual(NONE);
    fireEvent.change(idInput(container), { target: { value: 'admin1' } });
    fireEvent.blur(idInput(container));
    expect(marks(container)).toEqual(NONE);
  });
});
