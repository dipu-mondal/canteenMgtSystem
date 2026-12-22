// @vitest-environment jsdom
// Every sheet the app puts over a page — the pending one, the information one, and the two ends of
// a wait — holds its body in the one shared column, and that column steps 3px between its
// children (written as row-gap, the vertical step of a column, so the rule carries no `gap`
// shorthand). And no pending sheet tells the waiting user their "credentials" are being checked or
// saved: the sign-in sheet names the two boxes the user just filled, and the sheet a temporary
// user sees after signing in names the pair they are choosing. Every test ends with the one
// checker, which reads the stylesheet and the whole client for a pending line that still says it.
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import AuthHintSheet from '../components/AuthHintSheet';
import GeneralMessageOverlay from '../components/GeneralMessageOverlay';
import PendingOverlay from '../components/PendingOverlay';
import ResultOverlay from '../components/ResultOverlay';
import { LOGIN_ID_HINT } from '../lib/hintSheets';
import FirstLoginSetup from '../pages/FirstLoginSetup';
import Login from '../pages/Login';

const CSS = readFileSync(resolve(process.cwd(), 'src', 'index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const SRC = resolve(process.cwd(), 'src');

/** The declarations of one rule, `{ prop: value }`, with every selector normalised to one space. */
function declarations(selector) {
  const wanted = selector.replace(/\s+/g, ' ').trim();
  const rules = [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, head]) => head.replace(/\s+/g, ' ').trim() === wanted)
    .map(([, , body]) => body);

  return rules.flatMap((body) =>
    body
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const at = part.indexOf(':');
        return [part.slice(0, at).trim(), part.slice(at + 1).trim()];
      }),
  );
}

const valueOf = (selector, prop) => declarations(selector).find(([name]) => name === prop)?.[1];

/** Every file of the client, so the checker sees each pending line the app can print. */
function sourceFiles(dir = SRC) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sourceFiles(path);
    return /\.jsx?$/.test(entry.name) ? [path] : [];
  });
}

/** The vertical step the shared body declares between its children, however it is written. */
const verticalSteps = () =>
  declarations('.auth-overlay-body').filter(([name]) => name === 'gap' || name === 'row-gap');

/** The checker: the shared body steps 3px, and no pending line anywhere says "credentials". */
function oneChecker(container) {
  expect(verticalSteps(), 'the body column steps 3px, once').toEqual([['row-gap', '3px']]);

  const body = container.querySelector('.auth-overlay-body');
  expect(body, 'the sheet holds its body in the shared column').not.toBeNull();
  expect(body.children.length, 'the body has content to step between').toBeGreaterThan(1);

  // nothing the app prints while waiting tells the user their credentials are in play
  const offenders = sourceFiles()
    .filter((path) => /waiting\s*=\s*["'{`]|PendingOverlay[\s\S]{0,120}(message|label)\s*=\s*["'{`]/.test(readFileSync(path, 'utf8')))
    .filter((path) => /credential/i.test(pendingLinesOf(path)));
  expect(offenders, 'no pending line says "credentials"').toEqual([]);
}

/** Just the lines a file hands to a pending sheet: the `waiting=` value and any message= given. */
function pendingLinesOf(path) {
  const text = readFileSync(path, 'utf8');
  return [...text.matchAll(/waiting\s*=\s*"([^"]*)"|waiting\s*=\s*'([^']*)'|waiting:\s*'([^']*)'/g)]
    .map((m) => m[1] ?? m[2] ?? m[3])
    .join('\n');
}

const sheetOf = (container) => container.querySelector('.auth-overlay');
const lastLineOf = (container) => container.querySelector('.auth-overlay-body')?.lastElementChild?.textContent;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('the 3px step inside every sheet body', () => {
  it('is declared once on the shared body column other sheets build on', () => {
    expect(verticalSteps()).toEqual([['row-gap', '3px']]);
    expect(valueOf('.auth-overlay-body', 'display')).toBe('flex');
    expect(valueOf('.auth-overlay-body', 'flex-direction')).toBe('column');
  });

  it('carries the pending sheet, with the word please and the line of the wait stepped apart', () => {
    const { container } = render(h(PendingOverlay, { label: 'Please wait', message: 'Loading the report.' }));
    oneChecker(container);
    expect(lastLineOf(container)).toBe('Loading the report.');
    expect(container.querySelector('.auth-overlay-body').children.length).toBe(3);
  });

  it('carries the information sheet', () => {
    const { container } = render(h(GeneralMessageOverlay, { onClose: () => {} }));
    oneChecker(container);
    expect(lastLineOf(container)).toBe('System is processing data. Please wait for completion.');
  });

  it('carries the success sheet', () => {
    const { container } = render(
      h(ResultOverlay, { tone: 'success', operation: 'createCanteen', label: 'Canteen creation', onClose: () => {} }),
    );
    oneChecker(container);
    expect(lastLineOf(container)).toBe('Canteen created successfully. Please sign in to continue.');
  });

  it('carries the failure sheet', () => {
    const { container } = render(
      h(ResultOverlay, { tone: 'failure', operation: 'createCanteen', label: 'Canteen creation', onClose: () => {} }),
    );
    oneChecker(container);
    expect(lastLineOf(container)).toBe('Canteen creation failed. Please try again.');
  });

  it('carries the hint sheet a field opens, with the same body column', () => {
    const { container } = render(h(AuthHintSheet, { sheet: LOGIN_ID_HINT, onClose: () => {} }));
    oneChecker(container);
    expect(container.querySelector('.auth-overlay-body ol'), 'the list of rules').not.toBeNull();
  });
});

describe('what a pending sheet says while the user waits', () => {
  it('names the two boxes on the sign-in form, never credentials', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = vi.fn(() => new Promise(() => {}));

    try {
      const { container } = render(
        h(
          AuthProvider,
          null,
          h(
            MemoryRouter,
            { initialEntries: ['/login'] },
            h(Routes, null, h(Route, { path: '/login', element: h(Login) })),
          ),
        ),
      );

      fireEvent.change(container.querySelector('input[type="text"], input:not([type])'), {
        target: { value: 'rifat01' },
      });
      fireEvent.change(container.querySelector('input[type="password"]'), { target: { value: 'Secret@123' } });
      fireEvent.submit(container.querySelector('.auth-card'));

      await waitFor(() => expect(sheetOf(container)).not.toBeNull());
      oneChecker(container);

      expect(sheetOf(container).getAttribute('aria-label')).toBe('Verifying login');
      expect(lastLineOf(container)).toBe('Checking your user id and password.');
      expect(lastLineOf(container)).not.toMatch(/credential/i);
    } finally {
      globalThis.fetch = original;
    }
  });

  it('names the pair a temporary user is choosing on the sheet they see after signing in', async () => {
    const original = globalThis.fetch;
    window.localStorage.setItem('canteen.token', 'token');
    globalThis.fetch = vi.fn((url, init = {}) => {
      if (url === '/api/auth/me') {
        return Promise.resolve({
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              user: {
                id: 9,
                name: 'Kulsum Akter',
                login_id: 'temp0001',
                email: null,
                phone: null,
                role: 'MANAGER',
                canteen_id: 3,
                canteen_name: 'Rupa canteen',
                canteen_slogan: 'Fresh food every day',
                canteen_logo: null,
                canteen_initial: 'R',
              },
              must_change_credentials: true,
              allowed_modules: [],
              setup_completed: true,
              dashboard: '/first-login-setup',
              subscription: null,
            }),
        });
      }
      // the save never answers, so the pending sheet stays up for the look
      return new Promise(() => {});
    });

    try {
      const { container } = render(
        h(
          AuthProvider,
          null,
          h(
            MemoryRouter,
            { initialEntries: ['/first-login-setup'] },
            h(Routes, null, h(Route, { path: '/first-login-setup', element: h(FirstLoginSetup) })),
          ),
        ),
      );

      await waitFor(() => expect(container.querySelector('form')).not.toBeNull());
      const boxes = [...container.querySelectorAll('input')];
      fireEvent.change(boxes[0], { target: { value: 'kulsum01' } });
      fireEvent.change(boxes[1], { target: { value: 'Secret@123' } });
      fireEvent.change(boxes[2], { target: { value: 'Secret@123' } });
      fireEvent.submit(container.querySelector('form'));

      await waitFor(() => expect(sheetOf(container)).not.toBeNull());
      oneChecker(container);

      expect(lastLineOf(container)).toBe('Saving your new login id and password.');
      expect(lastLineOf(container)).not.toMatch(/credential/i);
    } finally {
      globalThis.fetch = original;
    }
  });
});
