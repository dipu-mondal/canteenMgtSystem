// @vitest-environment jsdom
// What happens after the create-canteen form is sent: the new canteen's admin is NOT signed in
// by this page. The api answers with a token, but taking it would drop the admin straight onto
// the general setup gate and skip the portal, so the token is dropped and, once the success
// sheet is dismissed, the page sends them to the login form to sign in for themselves.
// The sheets themselves: SUCCESS ! / FAILED ! and the line the create-canteen work prints.
import { cleanup, fireEvent, render, screen, waitFor, act } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import CreateCanteen from '../pages/CreateCanteen';
import Login from '../pages/Login';
import { RESULT_LEADS, RESULT_MESSAGES } from '../lib/resultMessages';

const GOOD = {
  'Canteen name': 'Green Leaf Canteen',
  'Canteen slogan': 'Fresh & Tasty',
  'Admin login id': 'ruma.akter',
  Password: 'Strong@123',
  'Confirm password': 'Strong@123',
  'Admin email': 'ruma@example.test',
};

/** Exactly what the api answers for a canteen that was just opened: it raises a token. */
const CREATED = {
  token: 'fresh-token',
  user: { id: 9, name: 'Ruma Akter', role: 'ORG_ADMIN' },
  allowed_modules: ['ORG_ADMIN'],
  must_change_credentials: false,
  setup_completed: false,
  dashboard: '/admin/setup',
  subscription: { subscription_status: 'FREE_WINDOW', login_blocked: false },
};

function answerWith(status, body) {
  globalThis.fetch = (url) => {
    if (url !== '/api/auth/register-canteen') {
      return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve('') });
    }
    return Promise.resolve({ ok: status < 400, status, text: () => Promise.resolve(JSON.stringify(body)) });
  };
}

function renderPage() {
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
          // the real sign-in page: it is the one that would bounce a signed-in session onward
          h(Route, { path: '/login', element: h(Login) }),
          h(Route, { path: '*', element: h('p', null, 'elsewhere') }),
        ),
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

/** What must hold whatever the api said: the page never signs this admin in by itself. */
function neverSignedIn() {
  expect(window.localStorage.getItem('auth_token'), 'no token kept from a signup').toBeNull();
  expect(screen.queryByText('general setup page'), 'the setup gate is not this page’s doing').toBeNull();
}

/** The sign-in form itself, not a stand-in: its own guard sends a signed-in session onward. */
const onLoginPage = (container) => container.querySelector('.auth-card') !== null && container.querySelector('.signup-card') === null;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

beforeEach(() => {
  window.localStorage.clear();
});

describe('a canteen that was created', () => {
  it('shows the success sheet with its own line, and does not keep the token the api raised', async () => {
    answerWith(201, CREATED);
    const { container } = renderPage();
    fillAndSend();

    await waitFor(() => expect(container.querySelector('.auth-overlay')).not.toBeNull());
    const body = container.querySelector('.auth-overlay-body');
    expect(body.children[0].textContent, 'the upper-case verdict').toBe(RESULT_LEADS.success);
    expect(body.children[0].textContent).toBe('SUCCESS !');
    expect(body.children[2].textContent, 'the line for this work').toBe(RESULT_MESSAGES.createCanteen.success);

    neverSignedIn();

    // the overlay carries no button at all besides its cross, so nothing else can be pressed
    expect(container.querySelectorAll('.auth-overlay-body input, .auth-overlay-body button').length).toBe(0);
  });

  it('sends the admin to the login form, never onto the setup gate, once the cross is pressed', async () => {
    answerWith(201, CREATED);
    const { container } = renderPage();
    fillAndSend();

    await waitFor(() => expect(container.querySelector('.auth-overlay-close')).not.toBeNull());
    fireEvent.click(container.querySelector('.auth-overlay-close'));

    await waitFor(() => expect(onLoginPage(container), 'the sign-in form is where they land').toBe(true));
    expect(screen.queryByText('general setup page'), 'the setup gate is not where a signup lands').toBeNull();
    expect(screen.queryByText('elsewhere'), 'no other page either').toBeNull();
    neverSignedIn();
  });

  it('walks there on its own after a moment, with nobody pressing anything', async () => {
    vi.useFakeTimers();
    try {
      answerWith(201, CREATED);
      renderPage();
      fillAndSend();

      // let the fetch answer and the sheet come up
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(screen.getByText(RESULT_MESSAGES.createCanteen.success)).toBeTruthy();

      // the sheet bows out on its own
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000);
      });
      expect(screen.queryByText(RESULT_MESSAGES.createCanteen.success), 'the sheet is gone').toBeNull();
      expect(onLoginPage(document.body), 'the sign-in form is where it went').toBe(true);
      expect(screen.queryByText('general setup page')).toBeNull();
      neverSignedIn();
    } finally {
      vi.useRealTimers();
    }
  });

  it('stays put while the sheet is up: the admin is not carried off in the middle of it', async () => {
    answerWith(201, CREATED);
    const { container } = renderPage();
    fillAndSend();

    await waitFor(() => expect(container.querySelector('.auth-overlay')).not.toBeNull());
    expect(onLoginPage(container), 'not straight away').toBe(false);
    expect(screen.queryByText('general setup page')).toBeNull();
  });
});

describe('a canteen that could not be created', () => {
  it('shows the failure sheet with the create-canteen line and leaves the admin signed out', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    answerWith(500, { message: 'Server Error' });
    const { container } = renderPage();
    fillAndSend();

    await waitFor(() => expect(container.querySelector('.auth-overlay')).not.toBeNull());
    const body = container.querySelector('.auth-overlay-body');
    expect(body.children[0].textContent, 'the upper-case verdict').toBe(RESULT_LEADS.failure);
    expect(body.children[0].textContent).toBe('FAILED !');
    expect(body.children[2].textContent, 'the line for this work').toBe(RESULT_MESSAGES.createCanteen.failure);
    expect(container.querySelector('.auth-overlay-body [data-icon]').getAttribute('data-icon')).toBe('circle-xmark');

    neverSignedIn();

    fireEvent.click(container.querySelector('.auth-overlay-close'));
    await waitFor(() => expect(onLoginPage(container), 'the cross also walks them to the sign-in').toBe(true));
    expect(screen.queryByText('general setup page')).toBeNull();
    neverSignedIn();
  });

  it('folds the form back for a retry, with nothing kept from the failed attempt', async () => {
    answerWith(422, { message: 'The given data was invalid.', errors: { admin_login_id: ['That login id is taken.'] } });
    const { container } = renderPage();
    fillAndSend();

    // a 422 that names a field is answered on the field itself: no sheet over the form
    await waitFor(() => expect(container.querySelector('.signup-field--error')).not.toBeNull());
    expect(container.querySelector('.auth-overlay')).toBeNull();
    expect(onLoginPage(container), 'no sign-in page: the form is still here').toBe(false);
    neverSignedIn();
    expect(screen.getByRole('button', { name: /create my canteen/i }).disabled, 'the form can be sent again').toBe(false);
  });
});
