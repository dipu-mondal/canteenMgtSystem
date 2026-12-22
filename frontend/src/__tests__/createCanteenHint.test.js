// @vitest-environment jsdom
// The create-canteen page opens the sign-in page's hint sheet: the same modal, the same head,
// one cross to close it, icon-marked lines. Each line it prints is a rule the page really keeps.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import { APP_SLOGAN, APP_TITLE } from '../lib/branding';
import CreateCanteen from '../pages/CreateCanteen';
import Login from '../pages/Login';

/** The six boxes in the order they sit in the card. */
const ORDER = ['Canteen name', 'Canteen slogan', 'Admin login id', 'Admin email', 'Password', 'Confirm password'];

const GOOD = {
  'Canteen name': 'Green Leaf Canteen',
  'Canteen slogan': 'Fresh & Tasty',
  'Admin login id': 'ruma.akter',
  'Admin email': 'ruma@example.test',
  Password: 'Strong@123',
  'Confirm password': 'Strong@123',
};

function source(name) {
  const path = ['..', '.', '../backend/app', 'backend/app'].map((dir) => resolve(process.cwd(), dir, name)).find(existsSync);
  return readFileSync(path, 'utf8');
}

function renderAt(path) {
  return render(
    h(
      AuthProvider,
      null,
      h(
        MemoryRouter,
        { initialEntries: [path] },
        h(
          Routes,
          null,
          h(Route, { path: '/create-canteen', element: h(CreateCanteen) }),
          h(Route, { path: '/login', element: h(Login) }),
          h(Route, { path: '/admin/setup', element: h('p', null, 'setup page') }),
        ),
      ),
    ),
  );
}

function renderPage() {
  return renderAt('/create-canteen');
}

function box(container, label) {
  return container.querySelector(`.signup-card input[aria-label="${label}"]`);
}

function fieldOf(container, label) {
  return box(container, label).closest('.signup-field');
}

/** Types a value into one box, leaves it, and reports whether the page calls it wrong. */
function marked(container, label, value) {
  const input = box(container, label);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
  const wrong = fieldOf(container, label).className.includes('signup-field--error');
  expect(input.getAttribute('aria-invalid'), 'aria-invalid agrees with the mark').toBe(String(wrong));
  return wrong;
}

/** Opens the sheet behind one box's icon and hands back the modal it put up. */
function openSheet(container, label) {
  fireEvent.click(fieldOf(container, label).querySelector('.signup-field-icon'));
  const dialog = screen.getByRole('dialog');
  modalChecker(dialog);
  return dialog;
}

function closeSheet(dialog) {
  fireEvent.click(dialog.querySelector('.auth-overlay-close'));
  expect(screen.queryByRole('dialog'), 'the cross closes the sheet').toBeNull();
}

/** What the sheet says, line by line. */
function sheetOf(dialog) {
  return {
    title: dialog.querySelector('h2').textContent.trim(),
    lines: [...dialog.querySelectorAll('ol > li')].map((item) => item.textContent.trim()),
  };
}

/** Every sheet this page opens keeps the shape the sign-in page's sheet has. */
function modalChecker(dialog) {
  expect(dialog.className, 'the modal is an overlay dialog').toContain('auth-overlay');
  expect(dialog.getAttribute('aria-modal')).toBe('true');

  const card = dialog.querySelector('.auth-overlay-card');
  expect(card, 'the sheet sits on one card').not.toBeNull();

  // one way out, and it is the cross: no words, no second control, nothing to fill in
  const closes = card.querySelectorAll('.auth-overlay-close');
  expect(closes.length, 'exactly one close control').toBe(1);
  expect(closes[0].getAttribute('aria-label')).toBe('Close');
  expect(closes[0].getAttribute('role')).toBe('button');
  expect(closes[0].textContent.trim(), 'the cross says nothing').toBe('');
  expect(card.querySelectorAll('button, input, select, textarea').length, 'nothing to fill in or press').toBe(0);

  // the head is the app's own: logo, title, slogan
  const head = card.querySelector('.auth-overlay-head');
  expect(head.querySelector('img'), 'the logo sits above the title').not.toBeNull();
  expect(head.querySelector('.auth-app-title').textContent).toBe(APP_TITLE);
  expect(head.querySelector('.slogan').textContent).toBe(APP_SLOGAN);

  // the body: a short heading, then at least two icon-marked lines
  const title = dialog.querySelector('h2').textContent.trim();
  expect(title.length, `"${title}" is short enough for one line`).toBeLessThanOrEqual(21);
  expect(title.split(/\s+/).length, `"${title}" is at most four words`).toBeLessThanOrEqual(4);
  expect(dialog.getAttribute('aria-label')).toBe(title);

  const lines = [...dialog.querySelectorAll('ol > li')];
  expect(lines.length, 'at least two lines').toBeGreaterThanOrEqual(2);
  for (const line of lines) {
    expect(line.textContent.trim(), 'no line is empty').not.toBe('');
    expect(line.querySelectorAll('svg').length, `"${line.textContent.trim()}" carries its own icon`).toBe(1);
  }
}

/** One place that holds every rule that must always hold in this file. */
function oneChecker(dialog) {
  // the two sheets the sign-in page prints come from the same place on both pages
  const sheets = source('src/lib/hintSheets.js');
  expect(sheets, 'the user id sheet is one shared sheet').toContain("title: 'HINT FOR USER ID'");
  expect(sheets, 'the password sheet is one shared sheet').toContain("title: 'HINTS FOR PASSWORD'");
  expect(source('src/pages/Login.jsx'), 'the sign-in page reads the shared sheets').toContain("from '../lib/hintSheets'");
  expect(source('src/pages/CreateCanteen.jsx'), 'the create-canteen page reads the shared sheets').toContain(
    "from '../lib/hintSheets'",
  );
  expect(source('src/components/AuthHintSheet.jsx'), 'both pages open the one sheet modal').toContain('auth-overlay-card');

  // the api keeps the same user id and password rules, so nothing the sheet allows is refused later
  const service = source('Services/CredentialService.php');
  const controller = source('Http/Controllers/Api/AuthController.php');
  expect(service).toMatch(/LOGIN_ID_MIN = 4/);
  expect(service).toMatch(/LOGIN_ID_MAX = 60/);
  expect(controller, 'the sign-up door asks for the user id rules').toContain('loginIdProblems(');
  expect(controller, 'the sign-up door asks for the password rules').toContain('passwordProblems(');

  if (dialog) modalChecker(dialog);
}

describe('the create-canteen page opens the sign-in page hint sheet', () => {
  afterEach(cleanup);

  it('opens it from every one of its six icons, and the cross or Escape closes it', () => {
    const { container } = renderPage();

    for (const label of ORDER) {
      const dialog = openSheet(container, label);
      closeSheet(dialog);
    }

    // Escape is the second way out
    const dialog = openSheet(container, 'Password');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog'), 'Escape closes the sheet').toBeNull();

    oneChecker(dialog);
  });

  it('reads the same as the sign-in page for the user id and the password, down to the markup', () => {
    const login = renderAt('/login').container;
    // on /login the two boxes are the user id and the password
    const loginId = [...login.querySelectorAll('.auth-card .auth-field')][0].querySelector('input');
    const loginPassword = [...login.querySelectorAll('.auth-card .auth-field')][1].querySelector('input');

    fireEvent.click(loginId.closest('.auth-field').querySelector('.auth-field-icon'));
    const signInIdDialog = screen.getByRole('dialog');
    const signInId = sheetOf(signInIdDialog);
    const skeleton = [...signInIdDialog.querySelectorAll('.auth-overlay-card *')].map((el) => `${el.tagName}.${el.className}`);
    closeSheet(signInIdDialog);

    fireEvent.click(loginPassword.closest('.auth-field').querySelector('.auth-field-icon'));
    const signInPassword = sheetOf(screen.getByRole('dialog'));
    closeSheet(screen.getByRole('dialog'));
    cleanup();

    const { container } = renderPage();
    const signUpIdDialog = openSheet(container, 'Admin login id');
    expect(sheetOf(signUpIdDialog), 'the user id sheet is the sign-in page sheet').toEqual(signInId);
    expect(
      [...signUpIdDialog.querySelectorAll('.auth-overlay-card *')].map((el) => `${el.tagName}.${el.className}`),
      'the modal is built the same way on both pages',
    ).toEqual(skeleton);
    closeSheet(signUpIdDialog);

    const signUpPasswordDialog = openSheet(container, 'Password');
    expect(sheetOf(signUpPasswordDialog), 'the password sheet is the sign-in page sheet').toEqual(signInPassword);
    closeSheet(signUpPasswordDialog);

    oneChecker();
  });

  it('prints the two sheets the sign-in page prints as they are', () => {
    const { container } = renderPage();

    expect(sheetOf(openSheet(container, 'Admin login id')).lines).toEqual([
      'Valid email is acceptable',
      'Alphanumeric value is acceptable',
      'Dot, underscore and dash signs are acceptable',
      'At least 4 characters',
      'Space are not allowed',
      'Any other special chars are forbidden',
    ]);
    closeSheet(screen.getByRole('dialog'));

    expect(sheetOf(openSheet(container, 'Password')).lines).toEqual([
      'At least one alpha letter.',
      'At least one numeric value.',
      'At least one uppercase.',
      'At least one lowercase.',
      'At least one special char.',
      'Password length 8 to 15 chars.',
    ]);
    closeSheet(screen.getByRole('dialog'));

    oneChecker();
  });

  it('keeps every line the canteen name and slogan sheets print', () => {
    const { container } = renderPage();

    expect(sheetOf(openSheet(container, 'Canteen name'))).toEqual({
      title: 'HINT FOR CANTEEN NAME',
      lines: [
        'The name of your canteen',
        'Letters, numbers and signs are acceptable',
        'Up to 120 characters',
        'Cannot be left empty',
      ],
    });
    closeSheet(screen.getByRole('dialog'));

    expect(sheetOf(openSheet(container, 'Canteen slogan'))).toEqual({
      title: 'HINT FOR SLOGAN',
      lines: [
        'A short tagline for your canteen',
        'Letters, numbers and signs are acceptable',
        'Up to 120 characters',
        'Cannot be left empty',
      ],
    });
    closeSheet(screen.getByRole('dialog'));

    // "Letters, numbers and signs are acceptable"
    expect(marked(container, 'Canteen name', 'Green Leaf Canteen')).toBe(false);
    expect(marked(container, 'Canteen name', 'Green Leaf #1 & Café')).toBe(false);
    expect(marked(container, 'Canteen slogan', 'Fresh & Tasty')).toBe(false);

    // "Up to 120 characters"
    expect(marked(container, 'Canteen name', 'a'.repeat(120)), 'exactly 120').toBe(false);
    expect(marked(container, 'Canteen name', 'a'.repeat(121)), 'one over 120').toBe(true);
    expect(marked(container, 'Canteen slogan', 'a'.repeat(120)), 'exactly 120').toBe(false);
    expect(marked(container, 'Canteen slogan', 'a'.repeat(121)), 'one over 120').toBe(true);

    oneChecker();
  });

  it('keeps every line the email sheet prints', () => {
    const { container } = renderPage();
    const dialog = openSheet(container, 'Admin email');
    expect(sheetOf(dialog)).toEqual({
      title: 'HINT FOR EMAIL',
      lines: [
        'A valid email address',
        'One @ sign with a domain after the dot',
        'Up to 190 characters',
        'Space is not allowed',
        'Cannot be left empty',
      ],
    });
    closeSheet(dialog);

    // "A valid email address" and "One @ sign with a domain after the dot"
    expect(marked(container, 'Admin email', 'ruma@example.test')).toBe(false);
    expect(marked(container, 'Admin email', 'ruma@01'), 'no dot in the domain').toBe(true);
    expect(marked(container, 'Admin email', 'ruma@@example.test'), 'two @ signs').toBe(true);

    // "Space is not allowed"
    expect(marked(container, 'Admin email', 'ruma @example.test'), 'a space inside').toBe(true);

    // "Up to 190 characters"
    const head = 'a'.repeat(177 - 'ruma'.length + 4); // 177 letters before the @ sign
    expect(marked(container, 'Admin email', `${head}@example.test`), 'exactly 190').toBe(false);
    expect(marked(container, 'Admin email', `${head}a@example.test`), 'one over 190').toBe(true);

    oneChecker();
  });

  it('keeps every line the user id and password sheets print, as the sign-in page does', () => {
    const { container } = renderPage();

    // user id
    expect(marked(container, 'Admin login id', 'ruma.akter')).toBe(false);
    expect(marked(container, 'Admin login id', 'ruma@example.test'), 'a whole email is a login id').toBe(false);
    expect(marked(container, 'Admin login id', 'ruma@01'), 'an @ sign without a whole address is not').toBe(true);
    expect(marked(container, 'Admin login id', 'ruma.akter_01')).toBe(false);
    expect(marked(container, 'Admin login id', 'MEM-123456'), 'the dash the sheet allows').toBe(false);
    expect(marked(container, 'Admin login id', 'ruma akter'), 'a space in the middle').toBe(true);
    expect(marked(container, 'Admin login id', 'ruma#akter'), 'a sign the sheet forbids').toBe(true);
    expect(marked(container, 'Admin login id', 'rum')).toBe(true);
    expect(marked(container, 'Admin login id', 'a'.repeat(60)), 'exactly 60').toBe(false);
    expect(marked(container, 'Admin login id', 'a'.repeat(61)), 'one over 60').toBe(true);

    // password: one refusal per line, and a value that keeps them all is let through
    expect(marked(container, 'Password', 'Strong@123')).toBe(false);
    const refused = {
      'At least one alpha letter.': '1234@678',
      'At least one numeric value.': 'NoDigitsHere@',
      'At least one uppercase.': 'alllower1@',
      'At least one lowercase.': 'ALLUPPER1@',
      'At least one special char.': 'NoSpecial12A',
      'Password length 8 to 15 chars.': 'Ab@1',
    };
    for (const [line, value] of Object.entries(refused)) {
      expect(marked(container, 'Password', value), `${value} breaks "${line}"`).toBe(true);
    }
    expect(marked(container, 'Password', 'Abcdefgh1234@67'), 'exactly fifteen').toBe(false);
    expect(marked(container, 'Password', 'Abcdefgh1234@678'), 'sixteen is past the window').toBe(true);

    oneChecker();
  });

  it('keeps every line the confirm sheet prints', () => {
    const { container } = renderPage();
    const dialog = openSheet(container, 'Confirm password');
    expect(sheetOf(dialog)).toEqual({
      title: 'HINT FOR CONFIRM',
      lines: ['Re-enter the password typed above', 'Must match the password exactly', 'A different value is refused', 'Cannot be left empty'],
    });
    closeSheet(dialog);

    fireEvent.change(box(container, 'Password'), { target: { value: 'Strong@123' } });
    expect(marked(container, 'Confirm password', 'Strong@123'), 'the same value').toBe(false);
    expect(marked(container, 'Confirm password', 'Strong@124'), 'a different value').toBe(true);
    expect(marked(container, 'Confirm password', 'strong@123'), 'the same letters in another case').toBe(true);

    oneChecker();
  });

  it('marks every box the sheets say cannot be left empty, without posting', () => {
    const fetchSpy = vi.fn(() => Promise.reject(new Error('no network in this test')));
    const original = globalThis.fetch;
    globalThis.fetch = fetchSpy;

    try {
      const { container } = renderPage();
      fireEvent.submit(container.querySelector('.signup-card'));

      for (const label of ORDER) {
        expect(fieldOf(container, label).className, `${label} is marked empty`).toContain('signup-field--error');
      }
      expect(fetchSpy, 'nothing empty reaches the api').not.toHaveBeenCalled();
      expect(container.querySelector('.note'), 'no sentence is written out for a box').toBeNull();

      oneChecker();
    } finally {
      globalThis.fetch = original;
    }
  });

  it('never posts a value its own sheet refuses', () => {
    const fetchSpy = vi.fn(() => Promise.reject(new Error('no network in this test')));
    const original = globalThis.fetch;
    globalThis.fetch = fetchSpy;

    try {
      for (const [label, value] of [
        ['Canteen name', 'a'.repeat(121)],
        ['Admin email', 'ruma@01'],
        ['Admin login id', 'ruma#akter'],
        ['Password', 'NoSpecial12A'],
        ['Confirm password', 'Strong@124'],
      ]) {
        const { container } = renderPage();
        for (const [key, good] of Object.entries(GOOD)) {
          if (key !== label) fireEvent.change(box(container, key), { target: { value: good } });
        }
        fireEvent.change(box(container, label), { target: { value } });
        fireEvent.submit(container.querySelector('.signup-card'));

        expect(fetchSpy, `${label} = ${value} must not reach the api`).not.toHaveBeenCalled();
        expect(fieldOf(container, label).className, `${label} is the box marked`).toContain('signup-field--error');
        oneChecker();
        cleanup();
      }
    } finally {
      globalThis.fetch = original;
    }
  });
});
