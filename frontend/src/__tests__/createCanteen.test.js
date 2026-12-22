// @vitest-environment jsdom
// The create-canteen page against the BRD and the api it posts to:
//   BR-16 / BR-17 / BR-24  a canteen and its first admin, one year free from today, one login id
//   BR-01 + 2.3            the page asks nothing of the general setup; the new admin lands on it
//   BR-23                  the organisation admin is not a dining member, so no member fields
// The api's own keys are the form's keys, so what is typed is exactly what is posted.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AuthProvider } from '../auth/AuthContext';
import CreateCanteen from '../pages/CreateCanteen';

afterEach(cleanup);

beforeEach(() => {
  window.localStorage.clear();
});

/** The keys the api accepts for a new tenant and its first admin. */
const API_KEYS = [
  'name',
  'slogan',
  'admin_login_id',
  'admin_email',
  'admin_password',
];

const GOOD = {
  'Canteen name': 'Green Leaf Canteen',
  'Canteen slogan': 'Fresh & Tasty',
  'Admin login id': 'ruma.akter',
  Password: 'Strong@123',
  'Confirm password': 'Strong@123',
  'Admin email': 'ruma@example.test',
};

const CREATED = {
  token: 'fresh-token',
  user: { id: 9, name: 'Ruma Akter', role: 'ORG_ADMIN' },
  allowed_modules: ['ORG_ADMIN'],
  must_change_credentials: false,
  setup_completed: false,
  dashboard: '/admin/setup',
  subscription: { subscription_status: 'FREE_WINDOW', login_blocked: false },
};

/** One response for the register call; every other call gets an empty ok. */
function answerWith(status, body) {
  const calls = [];
  globalThis.fetch = (url, options) => {
    calls.push({ url, method: options?.method, body: options?.body ? JSON.parse(options.body) : undefined });
    if (url !== '/api/auth/register-canteen') {
      return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve('') });
    }
    return Promise.resolve({ ok: status < 400, status, text: () => Promise.resolve(JSON.stringify(body)) });
  };
  return calls;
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
          h(Route, { path: '/login', element: h('p', null, 'sign in form') }),
          h(Route, { path: '*', element: h('p', null, 'elsewhere') }),
        ),
      ),
    ),
  );
}

const box = (label) => screen.getByLabelText(label);
const submit = () => screen.getByRole('button', { name: /create my canteen/i });
const type = (label, value) => fireEvent.change(box(label), { target: { value } });

/** Fills every box with a valid answer, then changes what the caller names. */
function fill(overrides = {}) {
  for (const [label, value] of Object.entries({ ...GOOD, ...overrides })) type(label, value);
}

/** Invariants that must hold after any attempt on this page. */
function oneChecker(container, calls) {
  // nothing the page posts may fall outside the api's keys, and the confirm box is never sent
  for (const call of calls.filter((entry) => entry.url === '/api/auth/register-canteen')) {
    expect(Object.keys(call.body).sort(), 'the page posts the api keys and nothing else').toEqual(
      Object.keys(call.body).filter((key) => API_KEYS.includes(key)).sort(),
    );
    expect(call.body, "the confirm box is the form's own check").not.toHaveProperty('confirm_password');
    expect(call.body.name, 'a name always travels with a canteen').toBeTruthy();
  }
  // every box on the page carries a title: the general form rule reads it from the placeholder
  for (const input of container.querySelectorAll('.signup-card input:not([type="submit"]):not([type="button"]), .signup-card textarea')) {
    expect((input.getAttribute('placeholder') ?? '').trim(), 'a real title, not a blank').not.toBe('');
  }
}

describe('the create-canteen page asks for what the BRD says a new canteen is', () => {
  it('asks for the canteen and its first admin, and stops there', () => {
    const { container } = renderPage();

    for (const label of Object.keys(GOOD)) {
      expect(box(label), `${label} must be on the page`).toBeTruthy();
    }

    // BR-01: the general setup is the next page's work, not this one's
    // (Canteen slogan is asked here; the setup fields all wait after this page)
    for (const setupField of [/logo/i, /meal/i, /price/i, /cut-?off/i, /slot/i]) {
      expect(screen.queryByLabelText(setupField), `${setupField} belongs to the setup gate`).toBeNull();
    }
    // BR-23: the organisation admin is not a dining member
    expect(screen.queryByLabelText(/member/i)).toBeNull();
    // and nothing is asked that the api has nowhere to store
    for (const ghost of [/বাংলা/i, /bengali/i, /division/i, /district/i, /upazila/i, /post ?code/i]) {
      expect(screen.queryByLabelText(ghost), `${ghost} is not a column on the api`).toBeNull();
    }

    oneChecker(container, []);
  });

  it('names the required and optional boxes correctly', () => {
    const { container } = renderPage();

    const required = Object.keys(GOOD);
    for (const label of required) {
      expect(box(label).required, `${label} is required`).toBe(true);
    }

    // the two groups the card shows, in the order the api reads them
    expect([...container.querySelectorAll('.auth-field-group h3')].map((head) => head.textContent)).toEqual([
      'Canteen',
      'Organization admin',
    ]);

    oneChecker(container, []);
  });

  it('promises no mail it does not send, and offers one way forward', () => {
    const { container } = renderPage();

    // the page it replaces claimed the credentials were emailed; nothing here sends mail
    expect(container.textContent).not.toMatch(/e-?mail(ed)? (the )?credentials/i);
    // one action on the card: the form posts once, and the only other control is the way back
    expect(container.querySelectorAll('.signup-card input[type="submit"]')).toHaveLength(1);
    expect(container.querySelectorAll('.auth-links input[type="button"]')).toHaveLength(1);

    oneChecker(container, []);
  });
});

describe('nothing reaches the api until the page is happy with the answer', () => {
  it('marks the empty required boxes, moves the cursor there and posts nothing', () => {
    const calls = answerWith(201, CREATED);
    const { container } = renderPage();

    fireEvent.submit(submit().closest('form'));

    const posted = calls.filter((call) => call.url === '/api/auth/register-canteen');
    expect(posted, 'an empty form never leaves the page').toHaveLength(0);
    for (const label of Object.keys(GOOD)) {
      expect(box(label).getAttribute('aria-invalid'), `${label} is required`).toBe('true');
    }
    // the cursor goes to the first empty one
    expect(document.activeElement).toBe(box('Canteen name'));

    oneChecker(container, calls);
  });

  it('holds back a password the api would refuse, in each of its six ways', () => {
    const calls = answerWith(201, CREATED);
    const { container } = renderPage();

    // BR-25, the six lines of the password sheet
    for (const weak of ['Sh0rt@a', 'ALLUPPERCASE@1', 'alllowercase@1', 'NoDigitsHere@', 'NoSpecial1234', 'LongPassword@1234']) {
      fill({ Password: weak, 'Confirm password': weak });
      fireEvent.submit(submit().closest('form'));
      expect(box('Password').getAttribute('aria-invalid'), `${weak} must not be posted`).toBe('true');
    }

    expect(calls.filter((call) => call.url === '/api/auth/register-canteen'), 'a weak password never leaves').toHaveLength(0);

    oneChecker(container, calls);
  });

  it('holds back two passwords that do not match, and a login id or email of the wrong shape', () => {
    const calls = answerWith(201, CREATED);
    const { container } = renderPage();

    fill({ 'Confirm password': 'Strong@124' });
    fireEvent.submit(submit().closest('form'));
    expect(box('Confirm password').getAttribute('aria-invalid'), 'a confirm that disagrees is wrong').toBe('true');
    expect(box('Password').getAttribute('aria-invalid'), 'the password itself is fine').toBe('false');

    fill({ 'Confirm password': 'Strong@123', 'Admin login id': 'ab' });
    fireEvent.submit(submit().closest('form'));
    expect(box('Admin login id').getAttribute('aria-invalid'), 'a three-letter login id is too short').toBe('true');

    fill({ 'Admin login id': 'has space' });
    fireEvent.submit(submit().closest('form'));
    expect(box('Admin login id').getAttribute('aria-invalid'), 'a login id with a gap in it').toBe('true');

    fill({ 'Admin login id': 'a@b' });
    fireEvent.submit(submit().closest('form'));
    expect(box('Admin login id').getAttribute('aria-invalid'), 'an @ sign has to be a whole email').toBe('true');

    fill({ 'Admin login id': 'ruma.akter', 'Admin email': 'not-an-email' });
    fireEvent.submit(submit().closest('form'));
    expect(box('Admin email').getAttribute('aria-invalid'), 'an email has to look like one').toBe('true');

    expect(calls.filter((call) => call.url === '/api/auth/register-canteen')).toHaveLength(0);

    oneChecker(container, calls);
  });

  it('never lets the confirm box reach the api, and posts the api keys', async () => {
    const calls = answerWith(201, CREATED);
    const { container } = renderPage();

    fill();
    fireEvent.submit(submit().closest('form'));

    await waitFor(() => expect(calls.filter((call) => call.url === '/api/auth/register-canteen')).toHaveLength(1));

    const [posted] = calls.filter((call) => call.url === '/api/auth/register-canteen');
    expect(posted.method).toBe('POST');
    expect(posted.body).toEqual({
      name: 'Green Leaf Canteen',
      slogan: 'Fresh & Tasty',
      admin_login_id: 'ruma.akter',
      admin_email: 'ruma@example.test',
      admin_password: 'Strong@123',
    });

    oneChecker(container, calls);
  });

  it('sends the trimmed answers, so a stray space is never part of a login id', async () => {
    const calls = answerWith(201, CREATED);
    const { container } = renderPage();

    fill({ 'Canteen name': '  Green Leaf Canteen  ', 'Admin login id': '  ruma.akter  ' });
    fireEvent.submit(submit().closest('form'));

    await waitFor(() => expect(calls.filter((call) => call.url === '/api/auth/register-canteen')).toHaveLength(1));

    const [posted] = calls.filter((call) => call.url === '/api/auth/register-canteen');
    expect(posted.body.name).toBe('Green Leaf Canteen');
    expect(posted.body.admin_login_id).toBe('ruma.akter');

    oneChecker(container, calls);
  });
});

describe('what the api answers, the page follows', () => {
  it('walks the new admin straight to the setup gate, with the session it was handed (BR-01)', async () => {
    const calls = answerWith(201, CREATED);
    const { container } = renderPage();

    fill();
    fireEvent.submit(submit().closest('form'));

    // 2.3: a brand new canteen's admin belongs on /admin/setup, not on a dashboard
    await waitFor(() => expect(screen.getByText('general setup page')).toBeTruthy());
    expect(screen.queryByText('sign in form'), 'the new admin is not sent back to the portal').toBeNull();

    // the session the api handed over is the one the app now carries
    expect(window.localStorage.getItem('canteen.token')).toBe('fresh-token');

    oneChecker(container, calls);
  });

  it('marks the one box the api turned down and says nothing else', async () => {
    const calls = answerWith(422, {
      message: 'The login id has already been taken.',
      errors: { admin_login_id: ['The login id has already been taken.'] },
    });
    const { container } = renderPage();

    fill();
    fireEvent.submit(submit().closest('form'));

    await waitFor(() => expect(box('Admin login id').getAttribute('aria-invalid')).toBe('true'));
    expect(box('Canteen name').getAttribute('aria-invalid'), 'the other boxes are not blamed').toBe('false');
    expect(container.querySelector('.note.danger'), 'a named box is answer enough').toBeNull();
    expect(screen.queryByText('general setup page'), 'a refused canteen opens nothing').toBeNull();
    expect(document.activeElement).toBe(box('Admin login id'));

    // typing in the box it named clears the mark
    type('Admin login id', 'ruma.akter2');
    expect(box('Admin login id').getAttribute('aria-invalid')).toBe('false');

    oneChecker(container, calls);
  });

  it('falls back to the note when the api names a box this form has no room for', async () => {
    const calls = answerWith(422, {
      message: 'The given data was invalid.',
      errors: { something_else: ['The something else field is required.'] },
    });
    const { container } = renderPage();

    fill();
    fireEvent.submit(submit().closest('form'));

    await waitFor(() => expect(container.querySelector('.note.danger')).toBeTruthy());
    expect(container.querySelector('.note.danger').textContent).toMatch(/something else/i);
    expect(screen.queryByText('general setup page')).toBeNull();

    oneChecker(container, calls);
  });

  it('shows the note and stays put when the server or the line gives way', async () => {
    const calls = answerWith(500, { message: 'Server Error' });
    const { container } = renderPage();

    fill();
    fireEvent.submit(submit().closest('form'));

    await waitFor(() => expect(container.querySelector('.note.danger')).toBeTruthy());
    expect(container.querySelector('.note.danger').textContent).toMatch(/server error/i);
    expect(screen.queryByText('general setup page')).toBeNull();
    // the button comes back so the same canteen can be tried again
    await waitFor(() => expect(submit().disabled).toBe(false));

    oneChecker(container, calls);
  });

  it('keeps a signed-in account off this page and sends it where its role belongs (BR-24)', async () => {
    window.localStorage.setItem('canteen.token', 'existing-token');
    globalThis.fetch = (url) =>
      Promise.resolve({
        ok: true,
        status: 200,
        text: () =>
          Promise.resolve(
            JSON.stringify(
              url === '/api/auth/me'
                ? {
                    user: { id: 3, name: 'Sara', role: 'ORG_ADMIN' },
                    allowed_modules: ['ORG_ADMIN'],
                    must_change_credentials: false,
                    subscription: { login_blocked: false },
                  }
                : '',
            ),
          ),
      });

    renderPage();

    await waitFor(() => expect(screen.getByText('general setup page')).toBeTruthy());
    expect(screen.queryByRole('button', { name: /create new canteen/i }), 'no second canteen for a signed-in account').toBeNull();
  });
});
