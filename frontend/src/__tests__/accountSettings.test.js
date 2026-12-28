// @vitest-environment jsdom
// Account Settings: right after signing in with the login the Org Admin handed over, a Member (or a
// Manager, who also dines) is held on their own Account Settings page. The other menus show locked
// until the profile is saved once; the save walks them on to their dashboard.
// The page reads like the sign-in form: no field carries a label, the placeholder names it, the
// leading icon opens the field's hint sheet, and wrong data turns the box red with nothing written
// beside it. The photo is changed the way the canteen logo is: the camera uploads it on the spot.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ProtectedRoute from '../auth/ProtectedRoute';
import { AuthProvider } from '../auth/AuthContext';
import AccountSettings, { fieldProblem } from '../pages/AccountSettings';
import { submitCellClass, submitSpan } from '../lib/formGrid';
import { isProfilePending, landingPath } from '../lib/routing';

const PENDING = {
  user: { id: 7, name: 'Rahim Uddin', role: 'MEMBER' },
  profile_completed: false,
  allowed_modules: ['MEMBER'],
  dashboard: '/member/account',
  subscription: { subscription_status: 'FREE_WINDOW' },
};
const DONE = { ...PENDING, profile_completed: true, dashboard: '/member/dashboard' };

const PROFILE = {
  name: 'Rahim Uddin',
  login_id: 'rahim98',
  nid: '1990123456789',
  role_label: 'General Member',
  phone: '01711111111',
  email: 'rahim@example.com',
  short_address: 'House 4, Lake Road',
  photo: '/storage/member-photos/1/rahim.jpg',
  date_of_birth: null,
  blood_group: null,
  emergency_contact_name: null,
  emergency_contact_phone: null,
  emergency_contact_relation: null,
  profession: null,
  room_no: null,
  profile_completed: false,
};

let saved = false;
let sentProfile = null;
let sentPhoto = null;
let refuseWith = null;
let startPhoto;

function mockFetch() {
  globalThis.fetch = vi.fn((url, options = {}) => {
    const path = String(url);
    const method = options.method ?? 'GET';
    const answer = (body, status = 200) =>
      Promise.resolve({ ok: status < 400, status, text: () => Promise.resolve(JSON.stringify(body)) });

    if (path.endsWith('/auth/me')) return answer(saved ? DONE : PENDING);
    if (path.endsWith('/member/profile') && method === 'GET') {
      return answer({ profile: startPhoto === undefined ? PROFILE : { ...PROFILE, photo: startPhoto } });
    }
    if (path.endsWith('/member/profile') && method === 'PUT') {
      sentProfile = JSON.parse(options.body);
      if (refuseWith) return answer({ message: 'The given data was invalid.', errors: refuseWith }, 422);
      saved = true;
      return answer({ profile: { ...PROFILE, profile_completed: true }, session: DONE });
    }
    if (path.endsWith('/member/photo') && method === 'POST') {
      sentPhoto = options.body;
      return answer({ photo: '/storage/member-photos/1/me.jpg' });
    }
    return answer({});
  });
}

function renderAt(path) {
  window.localStorage.setItem('canteen.token', 'test-token');
  mockFetch();
  return render(
    h(AuthProvider, null,
      h(MemoryRouter, { initialEntries: [path] },
        h(Routes, null,
          h(Route, { path: '/member/account', element: h(ProtectedRoute, { module: 'MEMBER' }, h(AccountSettings)) }),
          h(Route, { path: '/member/bookings', element: h(ProtectedRoute, { module: 'MEMBER' }, h('p', null, 'bookings page')) }),
          h(Route, { path: '/member/dashboard', element: h(ProtectedRoute, { module: 'MEMBER' }, h('p', null, 'member dashboard')) }),
          h(Route, { path: '*', element: h('p', null, 'elsewhere') }),
        ),
      ),
    ),
  );
}

/** Fills every required box with good data. */
function fillGood() {
  fireEvent.change(screen.getByLabelText('Date of birth'), { target: { value: '1998-05-14' } });
  fireEvent.change(screen.getByLabelText('Blood group'), { target: { value: 'B+' } });
  fireEvent.change(screen.getByPlaceholderText('Emergency contact name'), { target: { value: 'Karim Uddin' } });
  fireEvent.change(screen.getByPlaceholderText('Emergency contact phone'), { target: { value: '01722222222' } });
  fireEvent.change(screen.getByPlaceholderText('Relation, e.g. Father'), { target: { value: 'Brother' } });
}

const submit = (container) => act(async () => {
  fireEvent.submit(container.querySelector('form'));
});

beforeEach(() => {
  window.localStorage.clear();
  saved = false;
  sentProfile = null;
  sentPhoto = null;
  refuseWith = null;
  startPhoto = undefined;
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:preview');
  globalThis.URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the Account Settings gate', () => {
  it('holds a Member or Manager without a profile, and nobody else', () => {
    expect(isProfilePending(PENDING)).toBe(true);
    expect(isProfilePending({ ...PENDING, user: { role: 'MANAGER' } })).toBe(true);
    expect(isProfilePending(DONE)).toBe(false);
    expect(isProfilePending({ ...PENDING, user: { role: 'ORG_ADMIN' } }), 'the Org Admin does not dine').toBe(false);
    expect(isProfilePending({ ...PENDING, profile_completed: undefined }), 'an older payload still reads').toBe(false);
    expect(landingPath({ ...PENDING, dashboard: undefined })).toBe('/member/account');
  });

  it('sends a member who opens another page back to Account Settings', async () => {
    renderAt('/member/bookings');
    expect(await screen.findByRole('heading', { name: 'Account settings' })).toBeTruthy();
    expect(screen.queryByText('bookings page')).toBeNull();
  });
});

describe('the Account Settings form', () => {
  it('carries no field label: every box is named by its placeholder and opens with a hint icon', async () => {
    const { container } = renderAt('/member/account');
    await screen.findByDisplayValue('1990123456789');

    const form = container.querySelector('form');
    expect(form.querySelectorAll('.field > span'), 'no label line above any box').toHaveLength(0);

    const boxes = [...form.querySelectorAll('.field-wrap > input, .field-wrap > select')];
    expect(boxes.length).toBe(14);
    expect(boxes.filter((box) => box.disabled), 'six of them locked').toHaveLength(6);
    for (const box of boxes) {
      const name = box.getAttribute('placeholder') ?? box.querySelector('option[value=""]')?.textContent;
      expect(name, 'every box shows its own name inside it').toBeTruthy();
      const icon = box.parentElement.querySelector('.field-icon');
      expect(icon, `${name} opens with a hint icon`).not.toBeNull();
      expect(icon.getAttribute('role')).toBe('button');
    }
  });

  it('opens the field\'s hint sheet from its leading icon', async () => {
    renderAt('/member/account');
    await screen.findByDisplayValue('1990123456789');

    fireEvent.click(screen.getByRole('button', { name: 'HINT FOR BLOOD GROUP help' }));
    const sheet = screen.getByRole('dialog', { name: 'HINT FOR BLOOD GROUP' });
    expect(sheet.textContent).toContain('A+, A-, B+, B-, AB+, AB-, O+, O-');

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('locks the six details the Org Admin set, all but the phone', async () => {
    renderAt('/member/account');
    await screen.findByDisplayValue('1990123456789');
    for (const name of ['Name', 'User id', 'NID', 'Role', 'Email', 'Short address']) {
      expect(screen.getByLabelText(name).disabled, `${name} is locked`).toBe(true);
    }
    expect(screen.getByLabelText('Email').value).toBe('rahim@example.com');
    expect(screen.getByLabelText('Short address').value).toBe('House 4, Lake Road');
    expect(screen.getByPlaceholderText('Phone').disabled, 'the phone stays the member\'s to correct').toBe(false);
  });

  it('shows no locked-menus note and no confirm tick', async () => {
    renderAt('/member/account');
    await screen.findByDisplayValue('1990123456789');

    expect(screen.queryByText(/stay locked until you save/i), 'the locked-menus note is gone').toBeNull();
    expect(screen.queryByText(/My details on this page are correct/i), 'the confirm line is gone').toBeNull();
    expect(document.querySelector('form input[type="checkbox"]'), 'no tick box').toBeNull();

    const save = screen.getByRole('button', { name: 'Save and open my menus' });
    expect(save.disabled, 'Save is open as soon as the page has loaded').toBe(false);
  });

  it('turns a box with wrong data red once the cursor leaves it, and clears it when fixed', async () => {
    renderAt('/member/account');
    await screen.findByDisplayValue('1990123456789');

    const phone = screen.getByPlaceholderText('Phone');
    fireEvent.change(phone, { target: { value: '01abc' } });
    expect(phone.getAttribute('aria-invalid'), 'not while typing').toBe('false');
    fireEvent.blur(phone);
    expect(phone.getAttribute('aria-invalid'), 'red once the cursor leaves').toBe('true');

    fireEvent.change(phone, { target: { value: '01733333333' } });
    expect(phone.getAttribute('aria-invalid'), 'clear once fixed').toBe('false');
  });

  it('marks empty required boxes red on save and sends nothing', async () => {
    const { container } = renderAt('/member/account');
    await screen.findByDisplayValue('1990123456789');

    await submit(container);

    expect(sentProfile, 'nothing went to the api').toBeNull();
    expect(screen.getByLabelText('Blood group').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByPlaceholderText('Emergency contact name').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByPlaceholderText('Room / seat no. (optional)').getAttribute('aria-invalid'), 'room stays optional').toBe('false');
    expect(screen.getByPlaceholderText('Profession / institution (optional)').getAttribute('aria-invalid'), 'profession stays optional').toBe('false');
    expect(document.activeElement, 'the cursor goes to the first wrong box').toBe(screen.getByLabelText('Date of birth'));
    expect(container.querySelector('.note.danger'), 'nothing is written beside a box').toBeNull();
  });

  it('turns a box the api refuses red, without a sheet', async () => {
    const { container } = renderAt('/member/account');
    await screen.findByDisplayValue('1990123456789');
    fillGood();
    refuseWith = { emergency_contact_phone: ['The emergency contact phone is not valid.'] };

    await submit(container);

    expect(sentProfile.emergency_contact_phone).toBe('01722222222');
    expect('email' in sentProfile, 'the locked email never travels').toBe(false);
    expect(screen.getByPlaceholderText('Emergency contact phone').getAttribute('aria-invalid')).toBe('true');
    expect(screen.queryByRole('dialog'), 'no failure sheet for a refused box').toBeNull();
  });

  it('saves the personal fields and walks the member on to their dashboard', async () => {
    const { container } = renderAt('/member/account');
    await screen.findByDisplayValue('1990123456789');
    fillGood();

    await submit(container);

    expect(sentProfile.blood_group).toBe('B+');
    expect(sentProfile.date_of_birth).toBe('1998-05-14');
    expect(sentProfile.emergency_contact_relation).toBe('Brother');
    expect('nid' in sentProfile, 'the locked NID never travels').toBe(false);

    const cross = await screen.findByRole('button', { name: 'Close' });
    await act(async () => {
      fireEvent.click(cross);
    });
    expect(await screen.findByText('member dashboard')).toBeTruthy();
  });

  it('flags a phone, email or birthday that is wrong', () => {
    const today = '2026-12-28';
    expect(fieldProblem('phone', '01711111111', today)).toBeNull();
    expect(fieldProblem('phone', '+880 1711-111111', today)).toBeNull();
    expect(fieldProblem('phone', '01abc', today)).not.toBeNull();
    expect(fieldProblem('email', 'you@example.com', today)).toBeNull();
    expect(fieldProblem('email', 'you@', today)).not.toBeNull();
    expect(fieldProblem('date_of_birth', '1998-05-14', today)).toBeNull();
    expect(fieldProblem('date_of_birth', '2030-01-01', today)).not.toBeNull();
    expect(fieldProblem('phone', '', today), 'empty is the required check\'s business').toBeNull();
  });
});

describe('the form layout', () => {
  it('puts every field in one three-column grid, with no section headings', async () => {
    const { container } = renderAt('/member/account');
    await screen.findByDisplayValue('1990123456789');

    const form = container.querySelector('form');
    expect(form.querySelectorAll('h3, legend, fieldset'), 'no heading splits the form').toHaveLength(0);
    const grids = form.querySelectorAll('.grid');
    expect(grids, 'one grid for the whole form').toHaveLength(1);
    expect(grids[0].classList.contains('three'), 'three to a row').toBe(true);
    expect(grids[0].querySelectorAll('.field-wrap > input, .field-wrap > select')).toHaveLength(14);
  });

  it('gives Save one column here: 14 fields fill 14 cells, so Save is the 15th and closes the row', async () => {
    const { container } = renderAt('/member/account');
    await screen.findByDisplayValue('1990123456789');

    const grid = container.querySelector('form .grid');
    const cells = [...grid.children];
    const save = cells.at(-1);
    expect(save.querySelector('button[type="submit"]'), 'Save is the last cell').not.toBeNull();
    expect(cells.length - 1, 'cells before Save').toBe(14);
    expect(save.className).toBe('form-submit form-submit--one');
  });

  it('sizes the submit cell by where it lands: one column on the 3rd, 6th, 9th, 12th cell, the full row elsewhere', () => {
    expect([2, 5, 8, 11].map((fields) => submitSpan(fields))).toEqual(['one', 'one', 'one', 'one']);
    expect([0, 1, 3, 4, 6, 7, 9, 10, 12, 13, 15].map((fields) => submitSpan(fields)).every((span) => span === 'full')).toBe(true);
    expect(submitCellClass(5)).toBe('form-submit form-submit--one');
    expect(submitCellClass(4)).toBe('form-submit form-submit--full');
  });
});

describe('the required photo', () => {
  it('marks a missing photo red on save, sends nothing and puts the cursor on the camera', async () => {
    startPhoto = null;
    const { container } = renderAt('/member/account');
    await screen.findByDisplayValue('1990123456789');
    fillGood();

    await submit(container);

    expect(sentProfile, 'nothing went to the api').toBeNull();
    expect(container.querySelector('.member-photo').classList.contains('member-photo--error')).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Change your photo' }));
  });

  it('clears the red mark once a photo goes up', async () => {
    startPhoto = null;
    const { container } = renderAt('/member/account');
    await screen.findByDisplayValue('1990123456789');
    fillGood();
    await submit(container);
    expect(container.querySelector('.member-photo--error')).not.toBeNull();

    await act(async () => {
      fireEvent.change(container.querySelector('.tenant-file'), { target: { files: [new File(['x'], 'me.jpg', { type: 'image/jpeg' })] } });
    });
    expect(container.querySelector('.member-photo--error')).toBeNull();
  });
});

describe('the member photo', () => {
  it('sits in a circle with a very thin border', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/pages/accountSettings.css'), 'utf8');
    expect(css).toMatch(/\.member-photo \.tenant-logo,\s*\.tenant-logo\.tenant-logo--photo \{[^}]*border: 1px solid var\(--auth-line\)/);
  });

  it('works like the canteen logo: an info icon with the photo rules and a camera that uploads at once', async () => {
    startPhoto = null;
    const { container } = renderAt('/member/account');
    await screen.findByDisplayValue('1990123456789');

    // no photo yet: the first letter of the name is drawn
    expect(screen.getByRole('img', { name: 'Your photo' }).textContent).toBe('R');

    fireEvent.click(screen.getByRole('button', { name: 'Photo rules' }));
    expect(screen.getByRole('dialog', { name: 'HINT FOR YOUR PHOTO' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(screen.getByRole('button', { name: 'Change your photo' })).toBeTruthy();
    const file = new File(['x'], 'me.jpg', { type: 'image/jpeg' });
    await act(async () => {
      fireEvent.change(container.querySelector('.tenant-file'), { target: { files: [file] } });
    });

    expect(sentPhoto, 'the photo went up on its own').toBeInstanceOf(FormData);
    expect(sentPhoto.get('photo')).toBe(file);
    expect(sentProfile, 'the profile form was not sent with it').toBeNull();
    expect(await screen.findByText('Your photo is saved.')).toBeTruthy();
  });
});
