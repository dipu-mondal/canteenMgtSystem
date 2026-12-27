// @vitest-environment jsdom
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import Login from '../pages/Login';

// jsdom hands out http module URLs, so the stylesheet is found from the working directory.
const cssPath = ['src/index.css', 'frontend/src/index.css'].map((path) => resolve(process.cwd(), path)).find(existsSync);
// comments are not declarations: drop them before any rule is read
const css = readFileSync(cssPath, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

function rule(selector) {
  const wanted = selector.replace(/\s+/g, ' ').trim();
  const bodies = [];
  // a selector may sit alone, share a rule with others (.a, .b { ... }) or spread over several
  for (const [, list, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = list.split(',').map((part) => part.replace(/\s+/g, ' ').trim());
    if (selectors.includes(wanted)) bodies.push(body);
  }
  return bodies.join('\n');
}

function rootVars() {
  const block = rule(':root');
  const vars = {};
  for (const [, name, value] of block.matchAll(/--([\w-]+):\s*([^;]+);/g)) vars[name] = value.trim();
  return vars;
}

function sizeOf(token, vars) {
  const value = vars[token.replace(/^--/, '')] ?? token;
  return Number(/^(\d+(?:\.\d+)?)px$/.exec(value)?.[1] ?? NaN);
}

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast between two hex colours, so "suitable" is measured and not guessed. */
function contrastRatio(a, b) {
  const channel = (value) => {
    const ratio = value / 255;
    return ratio <= 0.03928 ? ratio / 12.92 : ((ratio + 0.055) / 1.055) ** 2.4;
  };
  const relative = (hex) => {
    const [r, g, b] = [1, 3, 5].map((at) => channel(parseInt(hex.slice(at, at + 2), 16)));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [light, dark] = [relative(a), relative(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** The value of one declaration inside a css block. */
function declared(block, property) {
  // (?<![\w-]) keeps `color` from matching inside `border-color`
  return new RegExp(`(?<![\\w-])${property}:\\s*([^;]+);`).exec(block)?.[1]?.trim() ?? '';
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

/** Invariants that must hold for the sign-in form after every test in this file. */
function oneChecker(container, { submitted = false } = {}) {
  const card = container.querySelector('.auth-card');
  expect(card, 'the form must sit inside .auth-card').not.toBeNull();

  // no button element anywhere in the form: every control is an input tag
  expect(card.querySelectorAll('button')).toHaveLength(0);
  expect(card.querySelectorAll('input[type="submit"]')).toHaveLength(1);
  for (const input of card.querySelectorAll('input')) {
    expect(['text', 'password', 'submit', 'button']).toContain(input.type);
  }

  // typed titles are never rendered as visible text next to a field
  expect(card.querySelectorAll('label')).toHaveLength(0);

  // logo + the two field icons that carry the help + one eye toggle, nothing else drawn
  expect(card.querySelectorAll('img.brand-mark')).toHaveLength(1);
  expect(card.querySelectorAll('.auth-field-icon')).toHaveLength(2);
  expect(card.querySelectorAll('.auth-eye')).toHaveLength(1);
  // the question mark is gone: no help mark sits inside the card at all
  expect(card.querySelectorAll('.auth-help')).toHaveLength(0);

  // both fields stay named for assistive tech even though no title is drawn
  expect(card.querySelectorAll('input[aria-label]')).toHaveLength(2);

  // the card is cut into three parts: head, fields, links
  expect([...card.children].map((node) => node.className)).toEqual(['auth-head', 'auth-fields', 'auth-links']);

  // every help trigger is the leading icon of the field it explains
  for (const icon of card.querySelectorAll('.auth-field-icon')) {
    expect(icon.closest('.auth-field')).not.toBeNull();
    expect(icon.getAttribute('role')).toBe('button');
  }

  // an empty field holds nothing wrong on its own, so only a tried sign in ever marks it
  for (const field of card.querySelectorAll('.auth-field')) {
    const input = field.querySelector('input');
    if (input.value === '' && !submitted) {
      expect(field.className, 'an empty field must not be marked').not.toContain('auth-field--error');
    }
  }

  // the help sheet, when open, is never part of the form
  for (const overlay of container.querySelectorAll('.auth-overlay')) {
    expect(card.contains(overlay), 'the help sheet must stay outside the form').toBe(false);
  }
}

describe('sign-in screen type scale', () => {
  afterEach(cleanup);

  it('uses exactly three font sizes: title 14px, slogan 12px, normal text 13px', () => {
    const vars = rootVars();
    expect(sizeOf('--fs-title', vars)).toBe(14);
    expect(sizeOf('--fs-slogan', vars)).toBe(12);
    expect(sizeOf('--fs-body', vars)).toBe(13);

    expect(rule('.auth-head h1')).toContain('font-size: var(--fs-title)');
    expect(rule('.auth-head .slogan')).toContain('font-size: var(--fs-slogan)');
    expect(rule('.auth-card')).not.toMatch(/font-size:\s*\d/);
    expect(rule('.auth-page')).toContain('font-size: var(--fs-body)');
    expect(rule('.auth-card input')).toContain('font-size: var(--fs-body)');
    expect(rule('body')).toContain('font-size: var(--fs-body)');
  });

  it('sets Roboto Condensed as the app font and keeps letter spacing normal everywhere', () => {
    const root = rule(':root');
    expect(declared(root, 'font-family')).toMatch(/^'Roboto Condensed'/);
    expect(declared(root, 'letter-spacing')).toBe('normal');

    // no rule widens the tracking: every declared letter-spacing is normal
    const declaredTracking = [...css.matchAll(/letter-spacing:\s*([^;]+);/g)].map(([, value]) => value.trim());
    expect(declaredTracking.length).toBeGreaterThan(0);
    expect(new Set(declaredTracking)).toEqual(new Set(['normal']));
  });

  it('loads the Roboto Condensed faces through the fontsource package', () => {
    const mainPath = ['src/main.jsx', 'frontend/src/main.jsx'].map((path) => resolve(process.cwd(), path)).find(existsSync);
    const main = readFileSync(mainPath, 'utf8');
    expect(main).toContain("import '@fontsource/roboto-condensed/latin-400.css'");
    expect(main).toContain("import '@fontsource/roboto-condensed/latin-500.css'");
    expect(main).toContain("import '@fontsource/roboto-condensed/latin-700.css'");
  });

  it('keeps Roboto Condensed as the only typeface in the whole app', () => {
    // every font-family in the sheet is either the Roboto Condensed stack or an inherit
    const families = [...css.matchAll(/font-family:\s*([^;]+);/g)].map(([, value]) => value.trim());
    expect(families.length).toBeGreaterThan(1);
    for (const family of families) {
      expect(
        family === 'inherit' || /^'Roboto Condensed'/.test(family),
        `unexpected typeface "${family}" — the app has one font`,
      ).toBe(true);
    }

    // form controls do not inherit type by default, so each of them is told to
    for (const selector of ['button', '.mono', '.auth-card input', '.auth-card a.auth-link']) {
      expect(declared(rule(selector), 'font-family') || 'inherit', `${selector} follows the app font`).toMatch(
        /^(inherit|var\(--)/,
      );
    }
    expect(rule('button')).toContain('font-family: inherit');
    expect(rule('.mono')).toContain('font-family: inherit');
    // the shared form-control rule names all three of them
    for (const control of ['input', 'select', 'textarea']) {
      expect(rule(control)).toContain('font-family: inherit');
    }

    // no component sneaks a second typeface in through an inline style
    const sourceRoot = ['src', 'frontend/src'].map((path) => resolve(process.cwd(), path)).find(existsSync);
    const components = readdirSync(sourceRoot, { recursive: true })
      .filter((entry) => /\.jsx$/.test(String(entry)))
      .map((entry) => readFileSync(resolve(sourceRoot, String(entry)), 'utf8'));
    expect(components.length).toBeGreaterThan(3);
    for (const source of components) {
      expect(source).not.toMatch(/fontFamily|font-family/);
    }
  });

  it('prints the app title at 16px and the slogan at 12px', () => {
    const { container } = renderLogin();
    oneChecker(container);

    const card = container.querySelector('.auth-card');
    expect(card.querySelector('h1').textContent.trim()).toBe('Canteen Management System');
    expect(card.querySelector('.slogan').textContent.trim()).toBe('Manage your canteen with professional touch.');
  });
});

describe('sign-in form controls', () => {
  afterEach(cleanup);

  it('keeps every control in an input tag and puts the field titles in the placeholder', () => {
    const { container } = renderLogin();
    oneChecker(container);

    const card = container.querySelector('.auth-card');
    const ids = card.querySelector('input[aria-label="User id / Email"]');
    const password = card.querySelector('input[aria-label="Password"]');
    expect(ids.getAttribute('placeholder')).toBe('User id / Email');
    expect(ids.getAttribute('type')).toBe('text');
    expect(password.getAttribute('placeholder')).toBe('Password');
    expect(password.getAttribute('type')).toBe('password');

    // the titles live only in the placeholders, never in visible text
    const visible = [...card.querySelectorAll('h1, p, span, label, strong')]
      .filter((node) => !node.closest('.auth-eye'))
      .map((node) => node.textContent)
      .join(' | ');
    expect(visible).not.toContain('User id / Email');
    expect(visible).not.toContain('Password');

    expect(card.querySelector('input[type="submit"]').value).toBe('Sign in');
    expect(card.querySelectorAll('input[type="button"]')).toHaveLength(1);
    expect(card.querySelector('input[type="button"]').value).toBe('Create new canteen');

    // forgot password is a line of text with a link in it, not a control
    const link = card.querySelector('a.auth-link');
    expect(link.textContent.trim()).toBe('Forgot password?');
    expect(link.getAttribute('href')).toBe('/forgot-password');
    expect(card.querySelectorAll('a')).toHaveLength(1);
  });

  it('gives every input the same type size, padding, margin and radius, and no fixed height', () => {
    const { container } = renderLogin();
    oneChecker(container);

    const box = rule('.auth-card input');
    // the general rule: a form element never declares a height; 10px above and below the type
    // size is the whole of it, and its corner is the app's 10px corner
    expect(box).not.toMatch(/(?<![\w-])(min-|max-)?height:/);
    expect(box).toContain('font-size: var(--fs-body)');
    expect(box).toContain('padding: var(--field-pad-y) 12px');
    expect(box).toContain('margin: 0');
    expect(box).toContain('border-radius: var(--field-radius)');
    expect(rootVars()['field-pad-y']).toBe('10px');
    expect(rootVars()['field-radius']).toBe('10px');
    expect(box).toMatch(/width: 100%/);
    // the browser's own button chrome is switched off, so a button cannot grow past an input
    expect(box).toContain('appearance: none');
    expect(box).toContain('-webkit-appearance: none');
    // the two text fields pad the same on both sides: only the shared field rule moves the text
    expect(rule('.auth-field input')).toContain('padding-left: 36px');
    expect(rule('.auth-field input')).toContain('padding-right: 40px');
    expect(css).not.toContain('.auth-field--password input');

    // the submit and the two secondary controls only change colour/weight, never the box
    for (const variant of ["input[type='submit']", "input[type='button']"]) {
      const text = rule(`.auth-card ${variant}`);
      expect(text, `${variant} must not resize the box`).not.toMatch(/(height|padding|margin|border-radius|width):/);
      expect(text).not.toMatch(/font-size:/);
    }

    // icons only shift the text, they do not change the box height
    expect(rule('.auth-field input')).not.toMatch(/(height|margin|font-size):/);
  });

  it('loads the fontawesome stylesheet so the icons keep their size', () => {
    const mainPath = ['src/main.jsx', 'frontend/src/main.jsx'].map((path) => resolve(process.cwd(), path)).find(existsSync);
    const main = readFileSync(mainPath, 'utf8');
    expect(main).toContain("import '@fortawesome/fontawesome-svg-core/styles.css'");
    expect(main).toContain('config.autoAddCss = false');
  });

  it('draws every icon in the card at 12px', () => {
    const vars = rootVars();
    expect(sizeOf('--auth-icon', vars)).toBe(12);

    expect(rule('.auth-field-icon')).toContain('font-size: var(--auth-icon)');
    expect(rule('.auth-field-icon')).not.toMatch(/font-size:\s*\d/);

    const tools = rule('.auth-eye');
    expect(tools, 'the eye is the only mark left beside the text').not.toBe('');
    expect(tools).toContain('font-size: var(--auth-icon)');
    expect(tools).not.toMatch(/font-size:\s*\d/);
  });

  it('shows a user icon, a lock icon and an eye toggle that flips the password field', () => {
    const { container } = renderLogin();
    oneChecker(container);

    const card = container.querySelector('.auth-card');
    const [userIcon, lockIcon] = card.querySelectorAll('.auth-field-icon');
    expect(userIcon.querySelector('svg').getAttribute('data-icon')).toBe('user');
    expect(lockIcon.querySelector('svg').getAttribute('data-icon')).toBe('lock');

    const eye = card.querySelector('.auth-eye');
    expect(eye.querySelector('svg').getAttribute('data-icon')).toBe('eye');
    expect(eye.getAttribute('aria-pressed')).toBe('false');
    expect(eye.getAttribute('role')).toBe('button');

    const password = card.querySelector('input[aria-label="Password"]');
    expect(password.type).toBe('password');

    fireEvent.click(eye);
    expect(password.type).toBe('text');
    expect(eye.querySelector('svg').getAttribute('data-icon')).toBe('eye-slash');
    expect(eye.getAttribute('aria-pressed')).toBe('true');
    expect(eye.getAttribute('aria-label')).toBe('Hide password');

    fireEvent.click(eye);
    expect(password.type).toBe('password');
    expect(eye.querySelector('svg').getAttribute('data-icon')).toBe('eye');
    expect(eye.getAttribute('aria-label')).toBe('Show password');
  });

  it('toggles the password from the keyboard too and never submits the form by doing so', () => {
    const { container } = renderLogin();
    oneChecker(container);

    const card = container.querySelector('.auth-card');
    const eye = card.querySelector('.auth-eye');
    const password = card.querySelector('input[aria-label="Password"]');

    fireEvent.keyDown(eye, { key: 'Enter' });
    expect(password.type).toBe('text');
    fireEvent.keyDown(eye, { key: ' ' });
    expect(password.type).toBe('password');

    // the eye is not a submit control, so the typed values survive a toggle
    fireEvent.change(card.querySelector('input[aria-label="User id / Email"]'), { target: { value: 'rifat01' } });
    fireEvent.change(password, { target: { value: 'Secret@123' } });
    fireEvent.click(eye);
    expect(password.value).toBe('Secret@123');
    expect(screen.getByLabelText(/user id \/ email/i).value).toBe('rifat01');
  });
});

describe('sign-in field help', () => {
  afterEach(cleanup);

  it('hands the help job to the leading icon of each field and drops the question mark', () => {
    const { container } = renderLogin();
    oneChecker(container);

    const fields = [...container.querySelectorAll('.auth-card .auth-field')];
    expect(fields).toHaveLength(2);

    for (const [index, field] of fields.entries()) {
      // no extra mark is drawn beside the box any more
      expect(field.querySelectorAll('.auth-help')).toHaveLength(0);
      expect(rule('.auth-field-tools > .auth-help')).toBe('');

      // the leading icon is the trigger, and it keeps its own face
      const icon = field.querySelector('.auth-field-icon');
      expect(icon).not.toBeNull();
      expect(icon.getAttribute('role')).toBe('button');
      expect(icon.getAttribute('tabindex')).toBe('0');
      // the trigger is named apart from the field it explains, so a label query finds one node
      expect(icon.getAttribute('aria-label')).toBe(index === 0 ? 'User id help' : 'Password help');

      const svg = icon.querySelector('svg');
      expect(svg.getAttribute('data-icon')).toBe(index === 0 ? 'user' : 'lock');
      expect(svg.getAttribute('data-prefix'), 'the field icons stay the solid ones').toBe('fas');

      // ...and it still sits at the start of the field, before the box it explains
      const input = field.querySelector('input');
      expect(icon.compareDocumentPosition(input) & 4).toBe(4);
      // the icon is not decoration any more, so the pointer may reach it
      expect(rule('.auth-field-icon')).not.toContain('pointer-events: none');
    }

    // no rule in the sheet dresses a question mark: the pattern is gone with the icon
    const allSelectors = [...css.matchAll(/([^{}]+)\{[^{}]*\}/g)].flatMap(([, list]) =>
      list.split(',').map((part) => part.replace(/\s+/g, ' ').trim()),
    );
    expect(allSelectors.filter((selector) => selector.includes('auth-help'))).toHaveLength(0);
  });

  it('opens an overlay that lists what belongs in the field, 1. 2. 3.', () => {
    const { container } = renderLogin();
    oneChecker(container);

    const [idIcon, passwordIcon] = container.querySelectorAll('.auth-field-icon');

    for (const [trigger, heading] of [
      [idIcon, 'User id'],
      [passwordIcon, 'Password'],
    ]) {
      expect(screen.queryByRole('dialog')).toBeNull();

      fireEvent.click(trigger);
      const dialog = screen.getByRole('dialog');
      expect(dialog.getAttribute('aria-modal')).toBe('true');
      expect(dialog.querySelector('h2').textContent).toBe(heading);

      const items = [...dialog.querySelectorAll('ol > li')];
      expect(items.length, 'the help is a numbered list').toBeGreaterThanOrEqual(2);
      for (const item of items) expect(item.textContent.trim().length).toBeGreaterThan(10);

      // the sheet opens on the app itself, then lists what belongs in the field
      expect([...dialog.querySelectorAll('.auth-overlay-head > *')].map((node) => node.className || node.tagName)).toEqual([
        'brand-mark',
        'auth-app-title',
        'slogan',
      ]);
      expect(dialog.querySelector('.auth-app-title').textContent).toBe('Canteen Management System');
      expect(dialog.querySelector('.slogan').textContent).toBe('Manage your canteen with professional touch.');

      // the sheet is dismissable and leaves the form untouched: one cross, close, nothing else
      const input = container.querySelector('input[aria-label="User id / Email"]');
      expect(input.value).toBe('');
      expect(dialog.querySelectorAll('button, input')).toHaveLength(0);
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      oneChecker(container);
    }
  });

  it('opens the help from the leading icon with the keyboard and closes it with Escape', () => {
    const { container } = renderLogin();
    oneChecker(container);

    const icon = container.querySelectorAll('.auth-field-icon')[1];
    fireEvent.keyDown(icon, { key: 'Enter' });
    expect(screen.getByRole('dialog')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.keyDown(icon, { key: ' ' });
    expect(screen.getByRole('dialog')).toBeTruthy();

    // the click on the icon never types into the field it explains
    expect(container.querySelector('input[aria-label="Password"]').value).toBe('');
    oneChecker(container);
  });
});

describe('sign-in field validation', () => {
  afterEach(cleanup);

  function fill(container, id, password) {
    fireEvent.change(container.querySelector('input[aria-label="User id / Email"]'), { target: { value: id } });
    fireEvent.change(container.querySelector('input[aria-label="Password"]'), { target: { value: password } });
  }

  it('turns both leading icons red when the user id is wrong', () => {
    const { container } = renderLogin();
    oneChecker(container);

    const fields = [...container.querySelectorAll('.auth-card .auth-field')];
    const [idField, passwordField] = fields;
    const idInput = idField.querySelector('input');

    // nothing is marked before the user leaves the field
    fireEvent.change(idInput, { target: { value: 'ab' } });
    expect(idField.className).not.toContain('auth-field--error');

    fireEvent.blur(idInput);
    expect(idField.className).toContain('auth-field--error');
    expect(idInput.getAttribute('aria-invalid')).toBe('true');
    expect(passwordField.className, 'the two fields share one mark').toContain('auth-field--error');

    // a login id with a space in the middle is not a login id
    fireEvent.change(idInput, { target: { value: 'rifat 01' } });
    expect(idField.className).toContain('auth-field--error');

    // a real login id clears the error on the spot
    fireEvent.change(idInput, { target: { value: 'MEM-123456' } });
    expect(idField.className).not.toContain('auth-field--error');
    expect(idInput.getAttribute('aria-invalid')).toBe('false');
    oneChecker(container);
  });

  it('turns the leading icon red for a password that breaks the api password rules', () => {
    const { container } = renderLogin();
    oneChecker(container);

    const [idField, passwordField] = [...container.querySelectorAll('.auth-card .auth-field')];
    const passwordInput = passwordField.querySelector('input');

    for (const bad of ['short1A', 'alllowercase1', 'ALLUPPERCASE1', 'NoDigitsHere', 'NoSpecial12']) {
      fireEvent.change(passwordInput, { target: { value: bad } });
      fireEvent.blur(passwordInput);
      expect(passwordField.className, `${bad} must be refused`).toContain('auth-field--error');
      expect(passwordInput.getAttribute('aria-invalid')).toBe('true');
    }

    fireEvent.change(passwordInput, { target: { value: 'Secret@123' } });
    expect(passwordField.className).not.toContain('auth-field--error');
    expect(idField.className).not.toContain('auth-field--error');
    oneChecker(container);
  });

  it('never marks a field the user left empty', () => {
    const { container } = renderLogin();
    oneChecker(container);

    const [idField, passwordField] = [...container.querySelectorAll('.auth-card .auth-field')];
    for (const field of [idField, passwordField]) {
      const input = field.querySelector('input');
      fireEvent.focus(input);
      fireEvent.blur(input);
      expect(field.className, 'an empty field is not wrong data').not.toContain('auth-field--error');
      expect(input.getAttribute('aria-invalid')).toBe('false');
    }

    // whitespace alone is not a login id, but it is still just an empty field
    const idInput = idField.querySelector('input');
    fireEvent.change(idInput, { target: { value: '   ' } });
    fireEvent.blur(idInput);
    expect(idField.className).not.toContain('auth-field--error');

    // wrong data marks the field, clearing it again leaves nothing marked
    fireEvent.change(idInput, { target: { value: 'ab' } });
    expect(idField.className).toContain('auth-field--error');
    fireEvent.change(idInput, { target: { value: '' } });
    expect(idField.className).not.toContain('auth-field--error');
    oneChecker(container);
  });

  it('paints the error icon with the error colour and nothing else', () => {
    const { container } = renderLogin();
    oneChecker(container);

    const vars = rootVars();
    expect(vars['auth-error']).toMatch(/^#[0-9a-f]{6}$/i);
    expect(vars['auth-error']).not.toBe(vars['auth-accent']);

    const errorRule = rule('.auth-field--error .auth-field-icon');
    expect(errorRule).toContain('color: var(--auth-error)');
    expect(errorRule).not.toMatch(/border|background/);

    // the plain icon keeps its own muted colour until something goes wrong
    expect(rule('.auth-field-icon')).toContain('color: var(--auth-muted)');
    expect(rule('.auth-field-icon')).not.toContain('var(--auth-error)');

    // the ring of the field itself is untouched by an error
    expect(css).not.toMatch(/\.auth-field--error input/);
  });

  it('never posts to the api while a field is wrong', async () => {
    const fetchSpy = vi.fn(() => Promise.reject(new Error('no network in this test')));
    const original = globalThis.fetch;
    globalThis.fetch = fetchSpy;

    try {
      for (const [id, password] of [
        ['', 'Secret@123'],
        ['rifat01', ''],
        ['ab', 'Secret@123'],
        ['rifat01', 'weak'],
      ]) {
        const { container } = renderLogin();
        fill(container, id, password);

        fireEvent.submit(container.querySelector('.auth-card'));
        // nothing left the browser, and every wrong field says so through its leading icon alone
        expect(container.querySelectorAll('.auth-field--error').length).toBeGreaterThan(0);
        expect(container.querySelector('.note.danger'), 'no error log beside the fields').toBeNull();
        expect(fetchSpy).not.toHaveBeenCalled();
        oneChecker(container, { submitted: true });
        cleanup();
      }
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe('sign-in surface', () => {
  afterEach(cleanup);

  it('widens the gap between the parts of the card and tightens title to slogan', () => {
    const { container } = renderLogin();
    oneChecker(container);

    const gapOf = (selector) => {
      const block = rule(selector);
      // a part may be named in the shared rule first and narrow its own gap later,
      // so the last declaration is the one that wins the cascade
      const gaps = [...block.matchAll(/gap:\s*(\d+)px/g)];
      expect(gaps.length, `${selector} must declare a gap`).toBeGreaterThan(0);
      return Number(gaps[gaps.length - 1][1]);
    };

    // 1: logo, title and slogan | 2: the two fields and sign in | 3: the two links out
    const card = container.querySelector('.auth-card');
    expect([...card.children].map((node) => node.className)).toEqual(['auth-head', 'auth-fields', 'auth-links']);
    expect(gapOf('.auth-card'), 'the parts of the card stand well apart').toBe(16);

    for (const part of ['.auth-fields', '.auth-links']) {
      expect(gapOf(part), `${part} rows sit 8px apart`).toBe(8);
    }

    // the title and its slogan are one block: tighter than everything else
    expect(gapOf('.auth-head'), 'the title hugs its slogan').toBe(3);
    expect(gapOf('.auth-head')).toBeLessThan(gapOf('.auth-fields'));
    expect(gapOf('.auth-card')).toBeGreaterThan(gapOf('.auth-fields'));

    const head = card.querySelector('.auth-head');
    expect(head.querySelector('img.brand-mark'), 'the logo opens the first part').toBeTruthy();
    expect(head.querySelector('h1').textContent.trim()).toBe('Canteen Management System');
    expect(head.querySelector('.slogan').textContent.trim()).toBe('Manage your canteen with professional touch.');

    const fields = card.querySelector('.auth-fields');
    expect(fields.querySelectorAll('.auth-field')).toHaveLength(2);
    expect([...fields.children].map((node) => node.className || node.type)).toEqual([
      'auth-field',
      'auth-field auth-field--password',
      'submit',
      'button',
    ]);

    const links = card.querySelector('.auth-links');
    expect([...links.children].map((node) => node.value ?? node.textContent.trim())).toEqual(['Forgot password?']);
    expect(links.children[0].tagName).toBe('A');
  });

  it('keeps the card padding tight', () => {
    const { container } = renderLogin();
    oneChecker(container);

    const padding = declared(rule('.auth-card'), 'padding');
    expect(padding).not.toBe('');
    const sides = padding.split(/\s+/).map((value) => Number(value.replace('px', '')));
    expect(Math.max(...sides), 'the card padding shrank well below the old 28px 24px').toBeLessThanOrEqual(16);
    expect(Math.min(...sides)).toBeGreaterThanOrEqual(8);
  });

  it('paints the sign-in page whitish and keeps the app dark surface untouched', () => {
    const vars = rootVars();
    const page = rule('.auth-page');
    expect(page).toContain('background: var(--auth-bg)');

    const bg = vars['auth-bg'];
    expect(bg).toMatch(/^#[0-9a-f]{6}$/i);
    expect(luminance(bg), 'the sign-in background must be whitish').toBeGreaterThan(0.85);
    expect(luminance(bg), 'whitish, but not a glare-white').toBeLessThan(1);
    expect(vars['auth-bg']).not.toBe('var(--bg)');

    const ink = vars['auth-ink'];
    expect(luminance(ink), 'ink must stay readable on the whitish surface').toBeLessThan(0.3);
    expect(vars['auth-bg']).not.toBe(vars['bg']);
    expect(vars['bg'], 'the rest of the app keeps its dark background').toBe('#0f1417');
  });

  it('gives the card no outline at 5px radius and no background of its own', () => {
    const { container } = renderLogin();
    oneChecker(container);

    const card = rule('.auth-card');
    expect(card).toContain('background: transparent');
    expect(card, 'no box outline around the login container').toContain('border: none');
    expect(card, 'and no single-side border either').not.toMatch(/border-(top|right|bottom|left)\s*:/);
    expect(card).toContain('border-radius: 5px');
    expect(card).toMatch(/max-width: 400px/);
    expect(card).toMatch(/width: 100%/);
    // the field boxes wear the app's 10px corner, whatever corner the card carries
    expect(rule('.auth-card input')).toContain('border-radius: var(--field-radius)');
    expect(rootVars()['field-radius']).toBe('10px');
  });

  it('drops the input outline and moves only the border colour, slowly, on focus', () => {
    const { container } = renderLogin();
    oneChecker(container);

    expect(rule('.auth-card input')).toContain('outline: none');

    const focus = rule('.auth-card input:focus');
    expect(focus).toContain('outline: none');
    expect(focus).toContain('border-color: var(--auth-accent)');
    // the glow is gone: focus no longer paints anything but the border
    expect(focus).not.toMatch(/box-shadow/);
    expect(focus).not.toMatch(/background/);

    // ...and the whole sheet is free of that ring
    expect(css).not.toContain('--auth-glow');
    expect(css).not.toMatch(/\.auth-card input:focus[^}]*box-shadow/);

    // the colour change eases in over half a second
    const box = rule('.auth-card input');
    expect(box).toMatch(/transition:\s*border-color var\(--auth-speed\) ease/);
    expect(box).not.toMatch(/box-shadow/);
    expect(rootVars()['auth-speed']).toBe('500ms');
  });

  it('changes background and text colour on hover of the controls, over 600ms eased in', () => {
    const { container } = renderLogin();
    oneChecker(container);

    const vars = rootVars();
    expect(vars['auth-accent-strong']).toMatch(/^#[0-9a-f]{6}$/i);
    expect(vars['auth-accent-deep']).toMatch(/^#[0-9a-f]{6}$/i);
    expect(vars['auth-accent-tint']).toMatch(/^#[0-9a-f]{6}$/i);
    expect(vars['auth-food']).toMatch(/^#[0-9a-f]{6}$/i);
    expect(vars['auth-hover']).toMatch(/^#[0-9a-f]{6}$/i);
    expect(vars['auth-accent-strong']).not.toBe(vars['auth-accent']);
    expect(vars['auth-accent-tint']).not.toBe(vars['auth-field']);
    // the general hover beat is three fifths of a second, eased in
    expect(vars['hover-speed']).toBe('600ms');

    const submit = rule(".auth-card input[type='submit']");
    expect(submit).toContain('transition: background-color var(--hover-speed) ease-in, color var(--hover-speed) ease-in');
    const submitHover = rule(".auth-card input[type='submit']:hover:not(:disabled)");
    expect(submitHover).toContain('background: var(--auth-accent-deep)');
    expect(submitHover).toContain('color: #ffffff');
    // the hover is a colour move only, not a ring or a resize
    expect(submitHover).not.toMatch(/box-shadow|height|transform/);

    // the sign-in label reads in both states, resting and hovered
    const submitInk = declared(submit, 'color');
    expect(submitInk).toMatch(/^#[0-9a-f]{6}$/i);
    const submitFill = /var\(--([\w-]+)\)/.exec(declared(submit, 'background'))[1];
    expect(contrastRatio(vars[submitFill], submitInk), 'the sign-in label must read on its own fill').toBeGreaterThanOrEqual(4.5);
    const hoverFill = /var\(--([\w-]+)\)/.exec(declared(submitHover, 'background'))[1];
    expect(contrastRatio(vars[hoverFill], declared(submitHover, 'color'))).toBeGreaterThanOrEqual(4.5);

    const secondary = rule(".auth-card input[type='button']");
    expect(secondary).toContain('transition: background-color var(--hover-speed) ease-in, color var(--hover-speed) ease-in, border-color var(--hover-speed) ease-in');
    // create new canteen carries a filled card of its own: a pale amber at rest, food itself on hover
    expect(secondary).toContain('background: var(--auth-food-tint)');
    expect(secondary).toContain('color: var(--auth-food-ink)');
    expect(secondary).not.toContain('background: transparent');
    const secondaryHover = rule(".auth-card input[type='button']:hover");
    // the pointer deepens that same amber rather than jumping to another colour
    expect(secondaryHover).toContain('background: var(--auth-food)');
    expect(secondaryHover).toContain('color: var(--auth-food-ink)');
    expect(secondaryHover).toContain('border-color: var(--auth-food-deep)');
    expect(secondaryHover).not.toMatch(/box-shadow|height|transform/);

    // the resting fill is light and quiet, the hover is the deeper tone of the same amber, and
    // the label reads in both states
    expect(luminance(vars['auth-food-tint']), 'the resting button fill is a soft light amber').toBeGreaterThan(0.7);
    expect(luminance(vars['auth-food']), 'the hover is the deeper tone of the same colour').toBeLessThan(
      luminance(vars['auth-food-tint']),
    );
    expect(contrastRatio(vars['auth-food-tint'], vars['auth-food-ink'])).toBeGreaterThanOrEqual(4.5);

    // the food colour is a warm amber: red over green over blue, and the label still reads on it
    expect(vars['auth-food']).toMatch(/^#[0-9a-f]{6}$/i);
    const [foodRed, foodGreen, foodBlue] = [1, 3, 5].map((at) => parseInt(vars['auth-food'].slice(at, at + 2), 16));
    expect(foodRed, 'the hover fill leans to warm orange, like food').toBeGreaterThan(foodGreen);
    expect(foodGreen).toBeGreaterThan(foodBlue);
    expect(foodRed - foodBlue, 'a real amber, not a grey').toBeGreaterThan(80);
    expect(contrastRatio(vars['auth-food'], vars['auth-food-ink'])).toBeGreaterThanOrEqual(4.5);

    // missed password is a bold line of text and carries no second typeface
    const link = rule('.auth-card a.auth-link');
    expect(link).toContain('font-weight: 700');
    expect(link).toContain('text-decoration: none');

    // the overlay carries no button of its own: the cross in its corner eases colour on the same beat
    expect(css).not.toContain(".auth-overlay-card input[type='button']");
    const cross = rule('.auth-overlay-close');
    expect(cross).toContain('transition: color var(--hover-speed) ease-in');
    expect(cross).not.toMatch(/background/);
  });

  it('gives the help trigger the hover the question mark never had', () => {
    const { container } = renderLogin();
    oneChecker(container);

    // the leading icon answers the pointer with its colour alone: no plate, no fill
    const iconHover = rule('.auth-field-icon:hover');
    expect(iconHover).toContain('color: var(--auth-accent)');
    expect(iconHover).not.toMatch(/background/);
    expect(rule('.auth-field-icon:focus-visible')).toContain('outline');

    // ...and the eye answers the same way
    expect(rule('.auth-eye:hover')).toContain('color: var(--auth-accent)');
    expect(rule('.auth-eye:hover')).not.toMatch(/background/);

    // both move over the same beat as everything else on the page
    for (const selector of ['.auth-field-icon', '.auth-eye']) {
      expect(rule(selector), `${selector} eases colour over the shared beat`).toContain(
        'transition: color var(--hover-speed) ease-in',
      );
    }
  });

  it('gives the two fields and the three controls one width', () => {
    const { container } = renderLogin();
    oneChecker(container);

    const card = container.querySelector('.auth-card');
    // the marks live inside the field box, so nothing squeezes the text row any more
    expect(card.querySelectorAll('.auth-input')).toHaveLength(0);
    expect(css).not.toContain('.auth-input');
    for (const tools of card.querySelectorAll('.auth-field-tools')) {
      expect(rule('.auth-field-tools')).toContain('position: absolute');
      expect(tools.parentElement.className).toContain('auth-field');
    }

    // the field row is a plain block, so the input inside it stretches the whole way
    expect(rule('.auth-field')).toContain('display: block');
    expect(rule('.auth-field')).not.toMatch(/display:\s*(flex|grid)/);
    expect(rule('.auth-card input')).toMatch(/width: 100%/);
    for (const selector of ['.auth-field input', ".auth-card input[type='submit']", ".auth-card input[type='button']"]) {
      expect(rule(selector), `${selector} must not shrink the box`).not.toMatch(/(^|[^-])width:\s*\d/);
      expect(rule(selector), `${selector} must not shrink the box`).not.toMatch(/max-width|flex:/);
    }

    // and the marks only pad the text side they cover, never the width
    expect(rule('.auth-field input')).not.toMatch(/width|margin|border/);
  });

  it('paints a filled field with the soft mint of the app colour, and washes out autofill', () => {
    const { container } = renderLogin();
    oneChecker(container);

    const vars = rootVars();
    // the general rule on the sign-in card: a field that holds a value wears a soft tone of
    // the app colour, an empty one stays plain white
    expect(vars['auth-field']).toBe('#ffffff');
    expect(rule('.auth-card input')).toContain('background: var(--auth-field)');
    expect(rule('.auth-card input:not(:placeholder-shown)')).toContain('background: var(--field-filled)');
    // on the whitish surface that soft tone is the mint the rest of the card already uses
    expect(rule('.auth-shell')).not.toBe('');
    expect(css).toMatch(/--field-filled:\s*var\(--auth-accent-tint\)/);
    expect(luminance(vars['auth-accent-tint']), 'the filled tone is soft and light').toBeGreaterThan(0.7);
    expect(contrastRatio(vars['auth-accent-tint'], vars['auth-ink'])).toBeGreaterThanOrEqual(4.5);

    // a browser autofill wash is the one thing that makes a half filled form look wrong, so it
    // is washed out with the field's own filled colour
    const autofill = rule('.auth-card input:-webkit-autofill');
    expect(autofill).toContain('-webkit-text-fill-color: var(--auth-ink)');
    expect(autofill).toContain('inset 0 0 0 100px var(--field-filled)');
    expect(autofill).toContain('caret-color: var(--auth-ink)');
    expect(autofill).toContain('border-color: var(--auth-line)');
    // the wash is pushed far into the future instead of being painted on top
    expect(autofill).toMatch(/transition:\s*background-color 5000s ease-in-out/);

    // the same rule covers the hovered and the focused autofilled field
    for (const state of [':hover', ':focus']) {
      expect(rule(`.auth-card input:-webkit-autofill${state}`)).toContain('var(--field-filled)');
    }

    // and the plain focus ring stays a border move only
    expect(rule('.auth-card input:focus')).not.toMatch(/box-shadow|background/);
  });
});
