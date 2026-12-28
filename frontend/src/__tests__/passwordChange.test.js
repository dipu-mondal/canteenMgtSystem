// @vitest-environment jsdom
// The member's own password, in a form of its own under Account Settings: the current password,
// then the new one twice. It reads like every other form: no labels, a hint icon at the start of
// each box, wrong data turns the box red with nothing written beside it, three to a row, and the
// button placed by the grid rule (three boxes, so it is the 4th cell and takes the full row).
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import PasswordChangeForm, { newPasswordProblem } from '../components/PasswordChangeForm';

let sent = null;
let refuseWith = null;

function renderForm() {
  window.localStorage.setItem('canteen.token', 'test-token');
  globalThis.fetch = vi.fn((url, options = {}) => {
    const answer = (body, status = 200) =>
      Promise.resolve({ ok: status < 400, status, text: () => Promise.resolve(JSON.stringify(body)) });
    if (String(url).endsWith('/member/password') && options.method === 'PUT') {
      sent = JSON.parse(options.body);
      if (refuseWith) return answer({ message: 'The given data was invalid.', errors: refuseWith }, 422);
      return answer({ message: 'Your password is changed.' });
    }
    return answer({});
  });
  return render(h(PasswordChangeForm));
}

const current = () => screen.getByPlaceholderText('Current password');
const fresh = () => screen.getByPlaceholderText('New password');
const repeat = () => screen.getByPlaceholderText('Repeat new password');
const submit = (container) => act(async () => {
  fireEvent.submit(container.querySelector('form'));
});

beforeEach(() => {
  window.localStorage.clear();
  sent = null;
  refuseWith = null;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the change-password form', () => {
  it('has three password boxes with no labels, a hint icon and an eye each, and a full-row button', () => {
    const { container } = renderForm();

    expect(screen.getByRole('heading', { name: 'Change password' })).toBeTruthy();
    const form = container.querySelector('form');
    expect(form.querySelectorAll('.field > span'), 'no label line').toHaveLength(0);
    expect(form.querySelectorAll('.grid.three')).toHaveLength(1);

    for (const box of [current(), fresh(), repeat()]) {
      expect(box.type).toBe('password');
      expect(box.parentElement.querySelector('.field-icon')).not.toBeNull();
      expect(box.parentElement.querySelector('.field-eye')).not.toBeNull();
    }

    const cell = screen.getByRole('button', { name: 'Change password' }).parentElement;
    expect(cell.className, 'the 4th cell takes the full row').toBe('form-submit form-submit--full');
  });

  it('opens the password rules from the new password\'s hint icon', () => {
    renderForm();
    fireEvent.click(screen.getByRole('button', { name: 'HINTS FOR PASSWORD help' }));
    expect(screen.getByRole('dialog', { name: 'HINTS FOR PASSWORD' }).textContent).toContain('Password length 8 to 15 chars');
  });

  it('shows a password when its eye is pressed', () => {
    renderForm();
    fireEvent.click(screen.getByRole('button', { name: 'Show new password' }));
    expect(fresh().type).toBe('text');
  });

  it('turns a weak new password and a mismatched repeat red once the cursor leaves them', () => {
    renderForm();

    fireEvent.change(fresh(), { target: { value: 'weak' } });
    fireEvent.blur(fresh());
    expect(fresh().getAttribute('aria-invalid')).toBe('true');

    fireEvent.change(fresh(), { target: { value: 'Fresh#2027' } });
    expect(fresh().getAttribute('aria-invalid'), 'clear once it keeps the rules').toBe('false');

    fireEvent.change(repeat(), { target: { value: 'Fresh#2028' } });
    fireEvent.blur(repeat());
    expect(repeat().getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(repeat(), { target: { value: 'Fresh#2027' } });
    expect(repeat().getAttribute('aria-invalid')).toBe('false');
  });

  it('marks every empty box red on submit and sends nothing', async () => {
    const { container } = renderForm();
    await submit(container);

    expect(sent).toBeNull();
    for (const box of [current(), fresh(), repeat()]) expect(box.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(current());
  });

  it('turns the current password red when the api says it is wrong, without a sheet', async () => {
    const { container } = renderForm();
    fireEvent.change(current(), { target: { value: 'Wrong@123' } });
    fireEvent.change(fresh(), { target: { value: 'Fresh#2027' } });
    fireEvent.change(repeat(), { target: { value: 'Fresh#2027' } });
    refuseWith = { current_password: ['The current password is not correct.'] };

    await submit(container);

    expect(sent).toEqual({ current_password: 'Wrong@123', password: 'Fresh#2027', password_confirmation: 'Fresh#2027' });
    expect(current().getAttribute('aria-invalid')).toBe('true');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('changes the password, says so, and empties the boxes', async () => {
    const { container } = renderForm();
    fireEvent.change(current(), { target: { value: 'Password@123' } });
    fireEvent.change(fresh(), { target: { value: 'Fresh#2027' } });
    fireEvent.change(repeat(), { target: { value: 'Fresh#2027' } });

    await submit(container);

    expect(await screen.findByText('Your password is changed. Sign in with it next time.')).toBeTruthy();
    expect(current().value).toBe('');
    expect(fresh().value).toBe('');
  });

  it('keeps the sign-in password policy', () => {
    expect(newPasswordProblem('Fresh#2027')).toBeNull();
    expect(newPasswordProblem('short#1A')).toBeNull();
    expect(newPasswordProblem('Fresh2027')).toBe('no-special');
    expect(newPasswordProblem('fresh#2027')).toBe('no-uppercase');
    expect(newPasswordProblem('Fr#1')).toBe('too-short');
    expect(newPasswordProblem('Fresh#2027-way-too-long')).toBe('too-long');
  });
});
