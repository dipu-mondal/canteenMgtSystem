import { faEye, faEyeSlash, faKey, faLock, faRotate } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useRef, useState } from 'react';

import { api } from '../lib/api';
import { submitCellClass } from '../lib/formGrid';
import { PASSWORD_CHANGE_HINTS } from '../lib/hintSheets';
import useAction from '../lib/useAction';
import ActionOverlays from './ActionOverlays';
import AuthHintSheet from './AuthHintSheet';
import { Card } from './ui';

const EMPTY = { current_password: '', password: '', password_confirmation: '' };
const FIELDS = ['current_password', 'password', 'password_confirmation'];

/** The sign-in policy: 8 to 15 characters with a letter, a digit, an upper and a lower case letter and a special character. */
export function newPasswordProblem(value) {
  if (value === '') return null;
  if (value.length < 8) return 'too-short';
  if (value.length > 15) return 'too-long';
  if (!/[A-Za-z]/.test(value)) return 'no-alpha';
  if (!/[0-9]/.test(value)) return 'no-digit';
  if (!/[A-Z]/.test(value)) return 'no-uppercase';
  if (!/[a-z]/.test(value)) return 'no-lowercase';
  if (!/[^A-Za-z0-9]/.test(value)) return 'no-special';
  return null;
}

/** Keyboard activation for the icon controls, which are spans and not native inputs. */
const activate = (run) => (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    run();
  }
};

/**
 * The member's own password, under Account Settings: the current one, then the new one twice.
 * It reads like every other form: no labels, the placeholder names the box, the leading icon opens
 * its hint sheet, wrong data turns the box red with nothing written beside it, three to a row and
 * Save placed by the grid rule.
 */
export default function PasswordChangeForm() {
  const action = useAction();
  const [form, setForm] = useState(EMPTY);
  const [shown, setShown] = useState({});
  const [touched, setTouched] = useState({});
  const [tried, setTried] = useState(false);
  const [serverMark, setServerMark] = useState({});
  const [help, setHelp] = useState(null);
  const boxes = useRef({});

  // the hint sheet closes on Escape, the way every other sheet in the app does
  useEffect(() => {
    if (help === null) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setHelp(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [help]);

  const problem = (field) => {
    if (field === 'password') return newPasswordProblem(form.password);
    if (field === 'password_confirmation' && form.password_confirmation !== '') {
      return form.password_confirmation === form.password ? null : 'mismatch';
    }
    return null;
  };

  // wrong data turns the box red once the cursor has left it; an empty box only once a save is
  // tried; a box the api refused stays red until it is edited
  const invalid = (field) =>
    Boolean(serverMark[field])
    || (problem(field) !== null && (touched[field] || tried))
    || (tried && form[field] === '');

  const set = (field) => (event) => {
    const value = event.target.value;
    setForm((current) => ({ ...current, [field]: value }));
    setServerMark((current) => (current[field] ? { ...current, [field]: false } : current));
  };

  const touch = (field) => () => setTouched((current) => (current[field] ? current : { ...current, [field]: true }));

  const focusFirst = (fields) => {
    const first = FIELDS.find((field) => fields.includes(field));
    if (first) boxes.current[first]?.focus();
  };

  const submit = async (event) => {
    event.preventDefault();
    setTried(true);
    setServerMark({});

    // wrong or missing data never reaches the api: the boxes turn red and the cursor goes there
    const wrong = FIELDS.filter((field) => form[field] === '' || problem(field) !== null);
    if (wrong.length > 0) {
      focusFirst(wrong);
      return;
    }

    const result = await action.run('passwordChange', () => api('/member/password', { method: 'PUT', body: form }));

    if (result.ok) {
      setForm(EMPTY);
      setTouched({});
      setTried(false);
      return;
    }

    // a box the api turns down is a red box, not a sheet: nothing is printed beside it
    const refused = Object.keys(result.failure?.payload?.errors ?? {}).filter((field) => FIELDS.includes(field));
    if (result.failure?.status === 422 && refused.length > 0) {
      action.close();
      setServerMark(Object.fromEntries(refused.map((field) => [field, true])));
      focusFirst(refused);
    }
    // anything else is the connection or the server: the failure sheet says so
  };

  const box = (field, icon, placeholder, autoComplete) => (
    <div className="field" key={field}>
      <div className="field-wrap">
        <span
          className="field-icon"
          role="button"
          tabIndex={0}
          aria-label={`${PASSWORD_CHANGE_HINTS[field].title} help`}
          onClick={() => setHelp(field)}
          onKeyDown={activate(() => setHelp(field))}
        >
          <FontAwesomeIcon icon={icon} aria-hidden="true" />
        </span>
        <input
          ref={(node) => { boxes.current[field] = node; }}
          type={shown[field] ? 'text' : 'password'}
          value={form[field]}
          onChange={set(field)}
          onBlur={touch(field)}
          placeholder={placeholder}
          aria-label={placeholder}
          aria-invalid={invalid(field)}
          autoComplete={autoComplete}
        />
        <span
          className="field-eye"
          role="button"
          tabIndex={0}
          aria-label={shown[field] ? `Hide ${placeholder.toLowerCase()}` : `Show ${placeholder.toLowerCase()}`}
          onClick={() => setShown((current) => ({ ...current, [field]: !current[field] }))}
          onKeyDown={activate(() => setShown((current) => ({ ...current, [field]: !current[field] })))}
        >
          <FontAwesomeIcon icon={shown[field] ? faEyeSlash : faEye} aria-hidden="true" />
        </span>
      </div>
    </div>
  );

  const cells = [
    box('current_password', faKey, 'Current password', 'current-password'),
    box('password', faLock, 'New password', 'new-password'),
    box('password_confirmation', faRotate, 'Repeat new password', 'new-password'),
  ];

  return (
    <Card title="Change password" subtitle="Set your own password. Other signed-in devices are signed out.">
      <form className="form account-form password-form" onSubmit={submit} noValidate>
        <div className="grid three">
          {cells}
          <div className={submitCellClass(cells.length)}>
            <button type="submit" className="setup-submit" disabled={action.busy}>
              Change password
            </button>
          </div>
        </div>
      </form>

      <ActionOverlays action={action} label="Change password" waiting="Changing your password." />

      {help !== null && <AuthHintSheet sheet={PASSWORD_CHANGE_HINTS[help]} onClose={() => setHelp(null)} />}
    </Card>
  );
}
