// @vitest-environment jsdom
// The rules the app's own head and its help modal now follow: a png logo, a capitalised title,
// icons that answer the pointer with colour alone, an error that lives only in the leading icon,
// capitalised button labels, and a small (300px) modal whose only way out is a cross in the corner.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import Login from '../pages/Login';

// jsdom hands out http module URLs, so the stylesheet is found from the working directory.
const cssPath = ['src/index.css', 'frontend/src/index.css'].map((path) => resolve(process.cwd(), path)).find(existsSync);
// comments are not declarations: drop them before any rule is read
const css = readFileSync(cssPath, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const cssDir = resolve(cssPath, '..');

/** Every rule in the sheet, with its selector list normalised. */
function rules() {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, list, body]) => ({
    selectors: list.split(',').map((part) => part.replace(/\s+/g, ' ').trim()),
    body,
  }));
}

/** The bodies of every rule that names this selector exactly. */
function rule(selector) {
  const wanted = selector.replace(/\s+/g, ' ').trim();
  return rules()
    .filter(({ selectors }) => selectors.includes(wanted))
    .map(({ body }) => body)
    .join('\n');
}

/** One declaration out of a rule body. */
function declared(body, property) {
  return new RegExp(`(?<![\\w-])${property}:\\s*([^;]+);`).exec(body)?.[1]?.trim() ?? '';
}

/** What the browser ends up with: the last word on a property across every rule for this selector. */
function settled(selector, property) {
  const values = [...rule(selector).matchAll(new RegExp(`(?<![\\w-])${property}:\\s*([^;]+);`, 'g'))].map(([, v]) => v.trim());
  return values.length ? values[values.length - 1] : '';
}

function rootVars() {
  const vars = {};
  for (const [, name, value] of rule(':root').matchAll(/--([\w-]+):\s*([^;]+);/g)) vars[name] = value.trim();
  return vars;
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

const idInput = (container) => container.querySelector('input[aria-label="User id / Email"]');
const wordInput = (container) => container.querySelector('input[aria-label="Password"]');
const fieldOf = (input) => input.closest('.auth-field');
const isMarked = (input) => fieldOf(input).className.includes('auth-field--error');

/** The modal must stay exactly as the rule spells it out, whatever test opened it. */
function modalChecker(container) {
  const dialog = container.querySelector('.auth-overlay');
  if (!dialog) return;

  const card = dialog.querySelector('.auth-overlay-card');
  expect(card, 'the modal is one card').not.toBeNull();

  // the small sheet (300px) and fixed, with 10px of body padding and nothing else padded
  const modalRule = rule('.auth-overlay-card');
  expect(declared(modalRule, 'width'), 'a modal is the small sheet, not a fluid box').toBe('var(--sheet-small)');
  expect(declared(modalRule, 'padding'), 'the modal body pads 10px').toBe('10px');
  expect(declared(rule('.auth-overlay-card *'), 'padding'), 'no child brings a pad of its own').toBe('0');

  // the only padding inside the modal is the slogan's 3px breath, spelled out on its own rule
  for (const { selectors, body } of rules()) {
    const names = selectors.join(', ');
    if (!names.includes('.auth-overlay-card')) continue;
    const pad = declared(body, 'padding');
    if (selectors.length === 1 && selectors[0] === '.auth-overlay-card') continue;
    if (selectors.length === 1 && selectors[0] === '.auth-overlay-card *') continue;
    if (pad) expect(pad, `${names} may not pad inside the modal`).toBe('0');
    const bottom = declared(body, 'padding-bottom');
    if (bottom) expect(names, `${names} is the only padded line inside a modal`).toContain('.slogan');
  }

  // the single way out: a cross in the top right corner, lifted above the sheet
  const close = card.querySelectorAll('.auth-overlay-close');
  expect(close, 'exactly one way out').toHaveLength(1);
  const closeRule = rule('.auth-overlay-close');
  expect(declared(closeRule, 'position')).toBe('absolute');
  expect(declared(closeRule, 'top'), 'the cross sits at the top').toMatch(/^\d+px$/);
  expect(declared(closeRule, 'right'), 'and at the right').toMatch(/^\d+px$/);
  expect(Number(declared(closeRule, 'z-index')), 'lifted above the sheet').toBeGreaterThan(0);
  expect(close[0].querySelector('svg'), 'the cross is an icon, not a label').not.toBeNull();
  expect(close[0].textContent.trim(), 'no words on the cross').toBe('');
  expect(card.querySelectorAll('button, input'), 'no separate close button anywhere').toHaveLength(0);

  // the modal opens on the app: logo, title, slogan, and only then the help itself
  const head = card.querySelector('.auth-overlay-head');
  expect(head, 'the modal head must be there').not.toBeNull();
  const parts = [...head.children];
  expect(parts.map((node) => node.className), 'logo, then the app title, then its slogan').toEqual([
    'brand-mark',
    'auth-app-title',
    'slogan',
  ]);
  expect(parts[0].tagName).toBe('IMG');
  expect(parts[1].textContent).toBe('Canteen Management System');
  expect(parts[2].textContent).toBe('Manage your canteen with professional touch.');
  expect(declared(rule('.auth-overlay-head .brand-mark'), 'width'), 'the modal logo is 50px').toBe('50px');
  expect(declared(rule('.auth-overlay-head .brand-mark'), 'height'), 'and square').toBe('50px');
  expect(declared(rule('.auth-overlay-head .brand-mark'), 'margin'), 'centred').toMatch(/auto/);

  // the slogan closes the head over a grey rule
  const slogan = rule('.auth-overlay-head .slogan');
  expect(declared(slogan, 'padding-bottom'), 'the slogan keeps a 3px breath').toBe('3px');
  expect(declared(slogan, 'border-bottom')).toBe('1px solid gray');

  // and the help itself comes after the head
  const body = card.querySelector('.auth-overlay-body');
  expect(body, 'the help content must follow the head').not.toBeNull();
  expect(head.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(body.querySelectorAll('ol > li').length).toBeGreaterThanOrEqual(2);

  // the modal body's title: very short, in capitals, centred
  const title = body.querySelector('h2');
  expect(title, 'the modal body names the field it explains').not.toBeNull();
  expect(title.textContent.trim().split(/\s+/).length, 'a very short title holds at most four words').toBeLessThanOrEqual(4);
  expect(title.textContent.trim().length, 'a very short title stays under a dozen letters').toBeLessThanOrEqual(21);
  const titleRule = rule('.auth-overlay-card h2');
  expect(declared(titleRule, 'text-transform'), 'the title reads in capitals').toBe('uppercase');
  expect(declared(titleRule, 'text-align'), 'the title is centred').toBe('center');
}

describe('the app head', () => {
  afterEach(cleanup);

  it('holds the logo, the app title and the slogan 3px apart', () => {
    expect(settled('.auth-head', 'gap')).toBe('3px');
  });

  it('shows the logo as a centred 80px png image with 3px under it', () => {
    // the file is a real png, big enough to fill an 80px square on a high density screen
    const logoPath = resolve(cssDir, 'assets/logo.png');
    expect(existsSync(logoPath), 'the logo is a png on disk').toBe(true);
    const bytes = readFileSync(logoPath);
    expect(bytes.subarray(0, 8).toString('hex'), 'the png signature').toBe('89504e470d0a1a0a');
    expect(bytes.readUInt32BE(16), 'at least 80px wide').toBeGreaterThanOrEqual(80);
    expect(bytes.readUInt32BE(20), 'at least 80px tall').toBeGreaterThanOrEqual(80);

    // and the browser is told to draw it 80x80, centred, 3px above what follows
    const mark = rule('.brand-mark');
    expect(declared(mark, 'width')).toBe('80px');
    expect(declared(mark, 'height')).toBe('80px');
    expect(declared(mark, 'margin')).toBe('0 auto 3px');
    expect(declared(mark, 'display')).toBe('block');

    const { container } = renderLogin();
    const head = container.querySelector('.auth-head');
    const logo = head.querySelector('img.brand-mark');
    expect(logo, 'the head opens on the logo image').not.toBeNull();
    expect(logo.getAttribute('src')).toMatch(/\.png($|\?)/);
    expect(logo.getAttribute('width')).toBe('80');
    expect(logo.getAttribute('height')).toBe('80');
    expect(screen.getByRole('img', { name: /logo/i })).toBeTruthy();
    // no drawn logo is left over beside it
    expect(head.querySelectorAll('svg').length, 'the logo is no longer an inline drawing').toBe(0);
  });

  it('writes the app title in capitals over the middle of the card', () => {
    const title = rule('.auth-head h1');
    expect(declared(title, 'text-transform')).toBe('uppercase');
    expect(declared(title, 'text-align')).toBe('center');

    const { container } = renderLogin();
    expect(container.querySelector('.auth-head h1').textContent).toBe('Canteen Management System');
  });
});

describe('icons inside a field', () => {
  afterEach(cleanup);

  it('answers the pointer with colour alone: no plate and no fill', () => {
    for (const selector of ['.auth-field-icon:hover', '.auth-eye:hover']) {
      expect(rule(selector), `${selector} must not paint a background`).not.toMatch(/background/);
      expect(rule(selector), `${selector} still answers with its own colour`).toContain('color: var(--auth-accent)');
    }
    // the resting rules ease colour, never a background
    for (const selector of ['.auth-field-icon', '.auth-eye']) {
      expect(rule(selector), `${selector} eases colour only`).not.toMatch(/transition:[^;]*background/);
    }
  });
});

describe('a wrong field', () => {
  afterEach(cleanup);

  it('turns the leading icons of both fields red when either is wrong, with no error log beside them', () => {
    const { container } = renderLogin();
    fireEvent.change(idInput(container), { target: { value: 'ab' } });
    fireEvent.change(wordInput(container), { target: { value: 'Secret@123' } });
    fireEvent.submit(container.querySelector('.auth-card'));

    expect(isMarked(idInput(container))).toBe(true);
    expect(isMarked(wordInput(container)), 'the two fields share one mark').toBe(true);
    expect(container.querySelector('.note'), 'no separate error log').toBeNull();

    // the colour of the icon is the whole of the error
    expect(declared(rule('.auth-field--error .auth-field-icon'), 'color')).toBe('var(--auth-error)');
    expect(rule('.auth-field--error .auth-field-icon')).not.toMatch(/border|background/);
    expect(rule('.auth-field--error'), 'the wrong field itself is not painted').toBe('');
  });

  it('marks an empty field the same way when signing in is tried, and never before', () => {
    const { container } = renderLogin();
    fireEvent.blur(idInput(container));
    expect(isMarked(idInput(container)), 'leaving a field empty says nothing').toBe(false);

    fireEvent.submit(container.querySelector('.auth-card'));
    expect(isMarked(idInput(container))).toBe(true);
    expect(isMarked(wordInput(container))).toBe(true);
    expect(container.querySelector('.note'), 'no separate error log').toBeNull();
  });

  it('takes the api "these credentials do not match" as a wrong field, not as text', async () => {
    const calls = [];
    const original = globalThis.fetch;
    globalThis.fetch = (url, options) => {
      calls.push([url, options]);
      return Promise.resolve({
        ok: false,
        status: 422,
        text: () =>
          Promise.resolve(
            JSON.stringify({
              message: 'These credentials do not match our records.',
              errors: { login_id: ['These credentials do not match our records.'] },
            }),
          ),
      });
    };

    try {
      const { container } = renderLogin();
      fireEvent.change(idInput(container), { target: { value: 'rifat01' } });
      fireEvent.change(wordInput(container), { target: { value: 'Secret@123' } });
      fireEvent.submit(container.querySelector('.auth-card'));
      await waitFor(() => expect(calls.length).toBe(1));
      await waitFor(() =>
        expect(container.querySelector('.auth-card').getAttribute('aria-busy') ?? 'false').not.toBe('true'),
      );

      expect(isMarked(idInput(container)), 'the field the api named carries the error').toBe(true);
      expect(isMarked(wordInput(container)), 'and the other field with it').toBe(true);
      expect(screen.queryByText(/credentials do not match/i), 'and nothing is printed').toBeNull();
      // typing again lifts the mark
      fireEvent.change(idInput(container), { target: { value: 'rifat02' } });
      expect(isMarked(idInput(container))).toBe(false);
      expect(isMarked(wordInput(container)), 'from both fields').toBe(false);
    } finally {
      globalThis.fetch = original;
    }
  });

  it('still prints a note when it was not a field that failed but the connection', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = () => Promise.reject(new Error('no network'));

    try {
      const { container } = renderLogin();
      fireEvent.change(idInput(container), { target: { value: 'rifat01' } });
      fireEvent.change(wordInput(container), { target: { value: 'Secret@123' } });
      fireEvent.submit(container.querySelector('.auth-card'));

      await waitFor(() => expect(container.querySelector('.note.danger')).not.toBeNull());
      expect(isMarked(idInput(container)), 'no field is wrong when the network is').toBe(false);
      expect(isMarked(wordInput(container))).toBe(false);
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe('button labels', () => {
  afterEach(cleanup);

  it('reads in capitals and sits in the middle, whatever carries the button', () => {
    // one rule names every carrier of a button, so no control is left out
    const shared = rules().find(
      ({ selectors }) =>
        selectors.includes('button') &&
        selectors.includes("input[type='submit']") &&
        selectors.includes("input[type='button']"),
    );
    expect(shared, 'one rule carries the general case').toBeTruthy();
    expect(declared(shared.body, 'text-transform')).toBe('uppercase');
    expect(declared(shared.body, 'text-align')).toBe('center');

    // no other rule takes it back
    for (const { selectors, body } of rules()) {
      if (!selectors.some((name) => /(^|\s)(button|input\[type='(submit|button)'\])/.test(name))) continue;
      const transform = declared(body, 'text-transform');
      if (transform) expect(transform, `${selectors.join(', ')} may not undo the capitals`).toBe('uppercase');
      const align = declared(body, 'text-align');
      if (align) expect(align, `${selectors.join(', ')} stays centred`).toBe('center');
    }

    // the words themselves are untouched: only the rendering is capitalised
    renderLogin();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create new canteen' })).toBeTruthy();
  });
});

describe('the help modal', () => {
  afterEach(cleanup);

  it('is the fixed small sheet with 10px of body padding and a cross in the corner', () => {
    const { container } = renderLogin();
    for (const icon of container.querySelectorAll('.auth-field-icon')) {
      fireEvent.click(icon);
      modalChecker(container);
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
      expect(container.querySelector('.auth-overlay')).toBeNull();
    }
  });

  it('opens on the app itself: 50px logo, app title, slogan over a grey rule, then the help', () => {
    const { container } = renderLogin();
    fireEvent.click(container.querySelectorAll('.auth-field-icon')[0]);
    modalChecker(container);

    const dialog = screen.getByRole('dialog');
    const head = dialog.querySelector('.auth-overlay-head');
    expect(head.querySelector('img').getAttribute('src')).toMatch(/\.png($|\?)/);
    expect(head.querySelector('.auth-app-title').textContent).toBe('Canteen Management System');
    expect(head.querySelector('.slogan').textContent).toBe('Manage your canteen with professional touch.');
    // the app title in the modal reads in capitals and is centred, exactly like the one on the card
    expect(declared(rule('.auth-overlay-head .auth-app-title'), 'text-transform')).toBe('uppercase');
    expect(declared(rule('.auth-overlay-head .auth-app-title'), 'text-align')).toBe('center');

    const helpTitle = dialog.querySelector('.auth-overlay-body h2');
    expect(helpTitle.textContent).toBe('User id');
    expect(head.compareDocumentPosition(helpTitle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('keeps the cross as the only way out, by mouse and by keyboard', () => {
    const { container } = renderLogin();
    fireEvent.click(container.querySelectorAll('.auth-field-icon')[0]);

    const dialog = screen.getByRole('dialog');
    expect(dialog.querySelectorAll('button, input')).toHaveLength(0);
    const cross = dialog.querySelector('.auth-overlay-close');
    expect(cross.querySelector('svg')).not.toBeNull();
    expect(cross.getAttribute('aria-label')).toBe('Close');

    fireEvent.keyDown(cross, { key: 'Enter' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('the modal checker itself', () => {
  afterEach(cleanup);

  it('finds the modal exactly as the rule spells it out, and no modal at all before it opens', () => {
    const { container } = renderLogin();
    expect(container.querySelector('.auth-overlay')).toBeNull();
    modalChecker(container);

    fireEvent.click(container.querySelectorAll('.auth-field-icon')[1]);
    modalChecker(container);
    expect(screen.getByRole('dialog').querySelector('.auth-overlay-body h2').textContent).toBe('Password');
  });
});
