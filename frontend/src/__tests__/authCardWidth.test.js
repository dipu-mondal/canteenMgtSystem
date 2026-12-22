// @vitest-environment jsdom
// The sign-in card is 400px wide; the page that opens a canteen asks for more, so it
// carries the wide modifier and gets 600px. Checked on the sheet and on the rendered DOM.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { cleanup, render } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import Login from '../pages/Login';
import CreateCanteen from '../pages/CreateCanteen';
import ForgotPassword from '../pages/ForgotPassword';
import FirstLoginSetup from '../pages/FirstLoginSetup';
import Suspended from '../pages/Suspended';

const cssPath = ['src/index.css', 'frontend/src/index.css'].map((path) => resolve(process.cwd(), path)).find(existsSync);
const css = readFileSync(cssPath, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The body of the first rule whose selector list names this selector exactly. */
function rule(selector) {
  for (const [, list, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (list.split(',').map((part) => part.trim()).includes(selector)) return body;
  }
  return '';
}

/** The px value of max-width in a rule body, or NaN. */
function maxWidth(selector) {
  const value = /max-width:\s*(\d+(?:\.\d+)?)px/.exec(rule(selector))?.[1];
  return value === undefined ? Number.NaN : Number(value);
}

/** The page source of every auth card, so the wide modifier can be traced to one page. */
const AUTH_PAGES = ['Login', 'CreateCanteen', 'ForgotPassword', 'FirstLoginSetup', 'Suspended'];

function pageSource(name) {
  const path = ['src/pages', 'frontend/src/pages'].map((dir) => resolve(process.cwd(), dir, `${name}.jsx`)).find(existsSync);
  return readFileSync(path, 'utf8');
}

/** Every rule that must hold for the card widths, on the sheet and on the pages. */
function oneChecker() {
  // the base card is the sign-in sheet, 100% up to 400px
  expect(maxWidth('.auth-card'), 'the base card caps at 400px').toBe(400);
  expect(rule('.auth-card'), 'the base card fills the page until the cap').toMatch(/width:\s*100%/);

  // the wide modifier lifts the cap to 600px and never shrinks the sheet
  expect(maxWidth('.signup-card'), 'the wide card caps at 600px').toBe(600);
  expect(maxWidth('.signup-card'), 'the wide card is wider than the base card').toBeGreaterThan(maxWidth('.auth-card'));
  expect(
    rule('.signup-card'),
    'the wide modifier only moves the cap, it keeps width: 100% from the base',
  ).not.toMatch(/(?<!max-)width:\s*\d+px/);

  // the wide modifier belongs to the create-canteen page alone
  const wide = AUTH_PAGES.filter((name) => pageSource(name).includes('signup-card'));
  expect(wide, 'exactly the create-canteen page wears the wide card').toEqual(['CreateCanteen']);
  for (const name of AUTH_PAGES) {
    expect(pageSource(name), `${name} still uses the shared card`).toContain('auth-card');
  }
}

/** jsdom starts with no sheet, so the real one is injected once for the rendered checks. */
function installSheet() {
  if (document.getElementById('app-sheet')) return;
  const style = document.createElement('style');
  style.id = 'app-sheet';
  style.textContent = css;
  document.head.append(style);
}

/** Renders one page inside the real provider and router. */
function renderPage(Page) {
  installSheet();
  return render(
    h(
      AuthProvider,
      null,
      h(
        MemoryRouter,
        { initialEntries: ['/page'] },
        h(
          Routes,
          null,
          h(Route, { path: '/page', element: h(Page) }),
          h(Route, { path: '/login', element: h('p', null, 'sign in form') }),
        ),
      ),
    ),
  );
}

describe('auth card widths', () => {
  afterEach(cleanup);

  it('keeps the shared sheet rules and the one page that widens it', () => {
    oneChecker();
  });

  it('gives the sign-in card the 400px sheet and no wide modifier', () => {
    const { container } = renderPage(Login);
    const card = container.querySelector('.auth-card');
    expect(card, 'the sign-in card').not.toBeNull();
    expect(card.classList.contains('signup-card'), 'sign-in stays on the 400px sheet').toBe(false);

    // 400px on the sign-in page, measured against the same rule the sheet declares
    const base = getComputedStyle(card).maxWidth;
    expect(Number.parseFloat(base), 'sign-in renders at the 400px cap').toBe(400);
    oneChecker();
  });

  it('gives the create-canteen card the wide 600px sheet', () => {
    const { container } = renderPage(CreateCanteen);
    const card = container.querySelector('.auth-card');
    expect(card, 'the create-canteen card').not.toBeNull();
    expect(card.classList.contains('signup-card'), 'create canteen wears the wide modifier').toBe(true);

    const wide = getComputedStyle(card).maxWidth;
    expect(Number.parseFloat(wide), 'create canteen renders at the 600px cap').toBe(600);
    oneChecker();
  });

  it('keeps the other secondary pages on the 400px sheet', () => {
    for (const Page of [ForgotPassword, FirstLoginSetup, Suspended]) {
      renderPage(Page);
      const card = document.querySelector('.auth-card');
      expect(card, `${Page.name} renders the shared card`).not.toBeNull();
      expect(card.classList.contains('signup-card'), `${Page.name} stays on the 400px sheet`).toBe(false);
      cleanup();
    }
    oneChecker();
  });

  it('reads the wide modifier as a real width on the sheet, not a guess', () => {
    // a sheet with the wide modifier removed must fail the scan, proving the guard bites
    const broken = css.replace(/\.signup-card\s*\{[^}]*\}/, '');
    const scan = (sheet) => {
      let cap = Number.NaN;
      for (const [, list, body] of sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        if (list.trim() === '.signup-card') cap = Number(/max-width:\s*(\d+)px/.exec(body)?.[1]);
      }
      return cap;
    };
    expect(scan(broken), 'the broken sheet has no wide cap').toBeNaN();
    expect(scan(css), 'the real sheet has the 600px cap').toBe(600);
    oneChecker();
  });
});
