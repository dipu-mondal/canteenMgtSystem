// @vitest-environment jsdom
// The hint sheet behind each leading icon is the rule the sign-in page keeps, and the api keeps
// the same one. Every line the sheet prints is given a value it allows and a value it refuses.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import Login from '../pages/Login';

function backendSource(name) {
  const path = ['../backend/app', 'backend/app'].map((dir) => resolve(process.cwd(), dir, name)).find(existsSync);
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
          h(Route, { path: '/create-canteen', element: h('p', null, 'create canteen page') }),
          h(Route, { path: '/forgot-password', element: h('p', null, 'forgot password page') }),
        ),
      ),
    ),
  );
}

/** The two field boxes of the card, in the order the sheet names them. */
function fields(container) {
  const [idField, passwordField] = [...container.querySelectorAll('.auth-card .auth-field')];
  return { idField, passwordField, idInput: idField.querySelector('input'), passwordInput: passwordField.querySelector('input') };
}

/** Types a value into one field and reports whether the page calls it wrong. */
function marked(container, which, value) {
  const { idField, passwordField, idInput, passwordInput } = fields(container);
  const input = which === 'id' ? idInput : passwordInput;
  const field = which === 'id' ? idField : passwordField;

  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
  const wrong = field.className.includes('auth-field--error');
  // the mark is the whole of the answer: aria-invalid agrees with it and no sentence is printed
  expect(input.getAttribute('aria-invalid'), 'aria-invalid agrees with the mark').toBe(String(wrong));

  return wrong;
}

/** The listed lines of the hint sheet behind the icon of one field. */
function openSheet(container, which) {
  const { idField, passwordField } = fields(container);
  fireEvent.click((which === 'id' ? idField : passwordField).querySelector('.auth-field-icon'));
  const dialog = screen.getByRole('dialog');
  const lines = [...dialog.querySelectorAll('ol > li')].map((item) => item.textContent.trim());
  fireEvent.click(dialog.querySelector('.auth-overlay-close'));
  expect(screen.queryByRole('dialog'), 'the cross closes the sheet').toBeNull();
  return lines;
}

/** Every rule that must hold for both sheets after every test in this file. */
function oneChecker() {
  // the api keeps the same two rules, so a value the page allows is not refused one step later
  const service = backendSource('Services/CredentialService.php');
  const controller = backendSource('Http/Controllers/Api/AuthController.php');

  // the user id: four to sixty, no space, an email or letters/numbers/dot/underscore/dash
  expect(service, 'the api keeps the four to sixty length the sheet prints').toMatch(/LOGIN_ID_MIN = 4/);
  expect(service).toMatch(/LOGIN_ID_MAX = 60/);
  expect(service, 'the api forbids every character the sheet forbids').toContain('/^[A-Za-z0-9._-]+$/');
  expect(service, 'the api wants a whole email when an @ sign is there').toContain('/^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$/');

  // the password: eight to fifteen, letter, number, uppercase, lowercase, special
  expect(service).toContain('/[A-Za-z]/');
  expect(service).toContain('/[0-9]/');
  expect(service).toContain('/[A-Z]/');
  expect(service).toContain('/[a-z]/');
  expect(service).toContain('/[^A-Za-z0-9]/');
  expect(service, 'the api length answers match the sheet').toContain('at least 8 characters');
  expect(service).toContain('at most 15 characters');

  // the sign-in door runs both rule sets, and the temporary credentials obey the password one
  expect(controller, 'the login door asks for the user id rules').toContain('loginIdProblems(');
  expect(controller, 'the login door asks for the password rules').toContain('passwordProblems(');
  expect(service, 'a generated temporary password must pass the door it is handed out for').toMatch(
    /function generatePassword[\s\S]*?'@'/,
  );
}

describe('the hint sheet is the rule the sign-in page keeps', () => {
  afterEach(cleanup);

  it('prints the user id lines and keeps each of them', () => {
    const { container } = renderLogin();
    const lines = openSheet(container, 'id');

    expect(lines).toEqual([
      'Alphanumeric value is acceptable',
      'Dot, underscore and dash signs are acceptable',
      'At least 4 characters',
      'Space are not allowed',
      'Email is not allowed',
      'Any other special chars are forbidden',
    ]);

    // "Email is not allowed" - no address of any shape is a login id
    expect(marked(container, 'id', 'rifat@example.com'), 'a whole email address is refused').toBe(true);
    expect(marked(container, 'id', 'rifat@01'), 'an @ sign without a whole address is refused').toBe(true);
    expect(marked(container, 'id', 'rifat@@example.com')).toBe(true);

    // "Alphanumeric value is acceptable"
    expect(marked(container, 'id', 'rifat01')).toBe(false);
    expect(marked(container, 'id', 'RIFAT01')).toBe(false);

    // "Dot, underscore and dash signs are acceptable"
    for (const id of ['rifat.01', 'rifat_01', 'MEM-123456']) {
      expect(marked(container, 'id', id), `${id} is made of signs the sheet allows`).toBe(false);
    }

    // "Space are not allowed"
    expect(marked(container, 'id', 'rifat 01'), 'a space in the middle is refused').toBe(true);
    expect(marked(container, 'id', '  rifat01  '), 'room around the id is trimmed, not refused').toBe(false);

    // "Any other special chars are forbidden"
    for (const id of ['rifat#01', 'rifat01!', 'rifat$01', 'rifat/01']) {
      expect(marked(container, 'id', id), `${id} holds a sign the sheet forbids`).toBe(true);
    }

    // "At least 4 characters"
    expect(marked(container, 'id', 'rif')).toBe(true);
    expect(marked(container, 'id', 'rifa')).toBe(false);
    expect(marked(container, 'id', 'a'.repeat(60)), 'sixty is still inside the column').toBe(false);
    expect(marked(container, 'id', 'a'.repeat(61)), 'past sixty the column cannot hold it').toBe(true);

    oneChecker();
  });

  it('prints the password lines and keeps each of them', () => {
    const { container } = renderLogin();
    const lines = openSheet(container, 'password');

    expect(lines).toEqual([
      'At least one alpha letter.',
      'At least one numeric value.',
      'At least one uppercase.',
      'At least one lowercase.',
      'At least one special char.',
      'Password length 8 to 15 chars.',
    ]);

    // a value that keeps every line is the only one let through
    expect(marked(container, 'password', 'Secret@123')).toBe(false);

    // one refusal per line, and the field is the only thing that says so
    const refused = {
      'At least one alpha letter.': '1234@678',
      'At least one numeric value.': 'NoDigitsHere@',
      'At least one uppercase.': 'alllower1@',
      'At least one lowercase.': 'ALLUPPER1@',
      'At least one special char.': 'NoSpecial12A',
      'Password length 8 to 15 chars.': 'Ab@1',
    };

    for (const [line, value] of Object.entries(refused)) {
      expect(marked(container, 'password', value), `${value} breaks "${line}"`).toBe(true);
    }

    // fifteen is inside the window, sixteen is past it
    expect(marked(container, 'password', 'Abcdefgh1234@67'), 'exactly fifteen characters').toBe(false);
    expect(marked(container, 'password', 'Abcdefgh1234@678'), 'sixteen characters').toBe(true);

    oneChecker();
  });

  it('never posts a value either sheet refuses', async () => {
    const fetchSpy = vi.fn(() => Promise.reject(new Error('no network in this test')));
    const original = globalThis.fetch;
    globalThis.fetch = fetchSpy;

    try {
      for (const [id, password] of [
        ['rifat@01', 'Secret@123'],
        ['rifat#01', 'Secret@123'],
        ['rifat01', 'NoSpecial12A'],
        ['rifat01', 'Abcdefgh1234@678'],
      ]) {
        const { container } = renderLogin();
        const { idInput, passwordInput } = fields(container);
        fireEvent.change(idInput, { target: { value: id } });
        fireEvent.change(passwordInput, { target: { value: password } });
        fireEvent.submit(container.querySelector('.auth-card'));

        expect(fetchSpy, `${id} / ${password} must not reach the api`).not.toHaveBeenCalled();
        expect(container.querySelectorAll('.auth-field--error').length).toBeGreaterThan(0);
        oneChecker();
        cleanup();
      }
    } finally {
      globalThis.fetch = original;
    }
  });
});
