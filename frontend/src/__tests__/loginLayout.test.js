// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import Login from '../pages/Login';
import CreateCanteen from '../pages/CreateCanteen';
import ForgotPassword from '../pages/ForgotPassword';

// jsdom hands out http module URLs, so the stylesheet is found from the working directory.
const cssPath = ['src/index.css', 'frontend/src/index.css'].map((path) => resolve(process.cwd(), path)).find(existsSync);
const css = readFileSync(cssPath, 'utf8');

function cssRule(selector) {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? '' : css.slice(start, css.indexOf('}', start));
}

// The test files are plain .js, so the tree is built without JSX.
function renderPortal() {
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

/** Every rule the sign-in portal layout has to keep, checked on the rendered DOM. */
function assertPortalRules(container) {
  const page = container.querySelector('.auth-page');
  expect(page).not.toBeNull();

  const card = container.querySelector('.auth-card');
  expect(card, 'the form must sit inside .auth-card').not.toBeNull();
  expect(page.contains(card), 'the card must be a child of the centred page').toBe(true);

  // One submit control, and the two secondary controls must never submit the form.
  // Every control is an input tag, so the form holds no button element at all.
  expect(card.querySelectorAll('button')).toHaveLength(0);
  const submits = card.querySelectorAll('input[type="submit"]');
  expect(submits).toHaveLength(1);
  expect(card.querySelectorAll('input[type="button"]')).toHaveLength(1);
  // the create-canteen control belongs to the form segment, under sign in
  expect(card.querySelector('.auth-fields').contains(card.querySelector('input[type="button"]'))).toBe(true);
  expect(card.querySelector('.auth-links').querySelector('input[type="button"]')).toBeNull();
  expect(card.querySelectorAll('a.auth-link')).toHaveLength(1);

  // The one portal keeps a single login id field and a single password field.
  const typed = [...card.querySelectorAll('input')].filter((input) => !['submit', 'button'].includes(input.type));
  expect(typed).toHaveLength(2);
  expect(card.querySelectorAll('input[type="password"]')).toHaveLength(1);
  expect(card.querySelectorAll('img, svg[aria-label]')).toHaveLength(1);
}

describe('sign-in portal layout', () => {
  afterEach(cleanup);

  it('centres the form and caps the container at 400px', () => {
    const page = cssRule('.auth-page');
    expect(page).toContain('min-height: 100vh');
    expect(page).toContain('display: grid');
    expect(page).toContain('place-items: center');

    const card = cssRule('.auth-card');
    const width = Number(/max-width:\s*(\d+)px/.exec(card)?.[1]);
    expect(width).toBe(400);
    expect(card).toContain('width: 100%');
  });

  it('stacks logo, title, slogan, user id, password, sign in, create canteen, forgot password in that order', () => {
    const { container } = renderPortal();
    assertPortalRules(container);

    const card = container.querySelector('.auth-card');
    const steps = [...card.querySelectorAll('img.brand-mark, h1, .slogan, input, button, a.auth-link')].map((node) => {
      if (node.matches('img.brand-mark')) return 'logo';
      if (node.matches('h1')) return 'title';
      if (node.matches('.slogan')) return 'slogan';
      if (node.matches('a.auth-link')) return 'forgot-password';
      if (node.matches('input')) {
        if (node.type === 'submit') return 'sign-in';
        if (node.type === 'button') return node.value === 'Create new canteen' ? 'create-new-canteen' : 'forgot-password';
        return /password/i.test(node.getAttribute('aria-label') ?? '') ? 'password' : 'user-id';
      }
      return 'button';
    });

    expect(steps).toEqual([
      'logo',
      'title',
      'slogan',
      'user-id',
      'password',
      'sign-in',
      'create-new-canteen',
      'forgot-password',
    ]);

    expect(screen.getByRole('img', { name: /logo/i })).toBeTruthy();
    expect(card.querySelector('h1').textContent.trim()).toBe('Canteen Management System');
    expect(card.querySelector('.slogan').textContent.trim()).toBe('Manage your canteen with professional touch.');
    expect(screen.getByLabelText(/user id \/ email/i).tagName).toBe('INPUT');
    expect(screen.getByLabelText(/^password$/i).type).toBe('password');
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create new canteen' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Forgot password?' })).toBeTruthy();
  });

  it('opens the create-canteen control and the forgot-password link', () => {
    renderPortal();

    fireEvent.click(screen.getByRole('button', { name: 'Create new canteen' }));
    expect(screen.getByText('create canteen page')).toBeTruthy();
    cleanup();

    renderPortal();
    fireEvent.click(screen.getByRole('link', { name: 'Forgot password?' }));
    expect(screen.getByText('forgot password page')).toBeTruthy();
  });

  it('never posts to the login api from a secondary control', () => {
    const fetchSpy = vi.fn(() => Promise.reject(new Error('no network in this test')));
    const original = globalThis.fetch;
    globalThis.fetch = fetchSpy;

    try {
      for (const [role, name] of [
        ['button', 'Create new canteen'],
        ['link', 'Forgot password?'],
      ]) {
        renderPortal();
        // a filled form would post on submit, so only a real type="button" keeps it local
        fireEvent.change(screen.getByLabelText(/user id \/ email/i), { target: { value: 'rifat01' } });
        fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: 'Secret@123' } });
        fireEvent.click(screen.getByRole(role, { name }));
        // the form is gone, so the click navigated instead of submitting
        expect(screen.queryByRole('button', { name: 'Sign in' })).toBeNull();
        cleanup();
      }
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = original;
    }
  });

  it('renders both secondary pages in the same card and returns to the sign-in form', () => {
    // both wear the shared sign-in head: the page names itself on its own control
    for (const [Page, heading] of [
      [CreateCanteen, 'Canteen Management System'],
      [ForgotPassword, 'Forgot password'],
    ]) {
      const { container } = render(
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

      expect(container.querySelector('.auth-page .auth-card')).not.toBeNull();
      expect(container.querySelector('.auth-card h1').textContent.trim()).toBe(heading);
      expect(container.querySelectorAll('.auth-card img.brand-mark')).toHaveLength(1);
      if (Page === CreateCanteen) {
        expect(container.querySelector('.auth-card input[type="submit"]').value).toBe('Create new canteen');
      }

      fireEvent.click(screen.getByRole('button', { name: 'Back to sign in' }));
      expect(screen.getByText('sign in form')).toBeTruthy();
      cleanup();
    }
  });

  it('submits the trimmed login id and the password through the form', async () => {
    const calls = [];
    const original = globalThis.fetch;
    globalThis.fetch = (url, options) => {
      calls.push({ url, body: JSON.parse(options.body) });
      return Promise.resolve({
        ok: true,
        status: 200,
        text: () =>
          Promise.resolve(
            JSON.stringify({ token: 't', role: 'MEMBER', allowed_modules: ['MEMBER'], subscription: { login_blocked: false } }),
          ),
      });
    };

    try {
      renderPortal();
      fireEvent.change(screen.getByLabelText(/user id \/ email/i), { target: { value: '  rifat01  ' } });
      fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: 'Secret@123' } });
      fireEvent.submit(screen.getByRole('button', { name: 'Sign in' }).closest('form'));
      await vi.waitFor(() => expect(calls).toHaveLength(1));
      expect(calls[0].url).toBe('/api/auth/login');
      expect(calls[0].body).toEqual({ login_id: 'rifat01', password: 'Secret@123' });
    } finally {
      globalThis.fetch = original;
    }
  });
});
