import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { faBuilding, faEnvelope, faEye, faEyeSlash, faIdCard, faLock, faTag } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import { useAuth } from '../auth/AuthContext';
import ActionOverlays from '../components/ActionOverlays';
import AuthHintSheet from '../components/AuthHintSheet';
import BrandMark from '../components/BrandMark';
import { APP_SLOGAN, APP_TITLE } from '../lib/branding';
import { LOGIN_ID_HINT, PASSWORD_HINT } from '../lib/hintSheets';
import { LINKED_PATHS, landingPath } from '../lib/routing';
import useAction from '../lib/useAction';

const LOGIN_ID_MIN = 4;
const LOGIN_ID_MAX = 60;
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 15;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PASSWORD_SPECIAL = /[^A-Za-z0-9]/;

const FIELDS = {
  name: { mark: faBuilding, placeholder: 'Canteen name', autoComplete: 'organization', maxLength: 120 },
  slogan: { mark: faTag, placeholder: 'Canteen slogan', autoComplete: 'organization', maxLength: 120 },
  admin_email: { mark: faEnvelope, placeholder: 'Admin email', autoComplete: 'email', maxLength: 190 },
  admin_login_id: { mark: faIdCard, placeholder: 'Admin login id', autoComplete: 'username', maxLength: 60 },
  admin_password: { mark: faLock, placeholder: 'Password', autoComplete: 'new-password', type: 'password' },
  confirm_password: { mark: faLock, placeholder: 'Confirm password', autoComplete: 'new-password', type: 'password' },
};

const ORDER = Object.keys(FIELDS);
const REQUIRED = ['name', 'slogan', 'admin_email', 'admin_login_id', 'admin_password', 'confirm_password'];
const EMPTY = Object.fromEntries(ORDER.map((field) => [field, '']));

const activate = (action) => (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    action();
  }
};

const FIELD_HELP = {
  name: {
    title: 'HINT FOR CANTEEN NAME',
    points: [
      { text: 'The name of your canteen', allowed: true },
      { text: 'Letters, numbers and signs are acceptable', allowed: true },
      { text: 'Up to 120 characters', allowed: true },
      { text: 'Cannot be left empty', allowed: false },
    ],
  },
  slogan: {
    title: 'HINT FOR SLOGAN',
    points: [
      { text: 'A short tagline for your canteen', allowed: true },
      { text: 'Letters, numbers and signs are acceptable', allowed: true },
      { text: 'Up to 120 characters', allowed: true },
      { text: 'Cannot be left empty', allowed: false },
    ],
  },
  admin_email: {
    title: 'HINT FOR EMAIL',
    points: [
      { text: 'A valid email address', allowed: true },
      { text: 'One @ sign with a domain after the dot', allowed: true },
      { text: 'Up to 190 characters', allowed: true },
      { text: 'Space is not allowed', allowed: false },
      { text: 'Cannot be left empty', allowed: false },
    ],
  },
  admin_login_id: LOGIN_ID_HINT,
  admin_password: PASSWORD_HINT,
  confirm_password: {
    title: 'HINT FOR CONFIRM',
    points: [
      { text: 'Re-enter the password typed above', allowed: true },
      { text: 'Must match the password exactly', allowed: true },
      { text: 'A different value is refused', allowed: false },
      { text: 'Cannot be left empty', allowed: false },
    ],
  },
};

function problem(field, value, form) {
  if (!value || value.trim() === '') return null;
  if (field === 'admin_password') return passwordProblem(value);
  if (field === 'confirm_password') return value === form.admin_password ? null : 'mismatch';
  const text = value.trim();
  if (FIELDS[field]?.maxLength && text.length > FIELDS[field].maxLength) return 'too-long';
  if (field === 'admin_login_id') return loginIdProblem(text);
  if (field === 'admin_email') return EMAIL.test(text) ? null : 'invalid';
  return null;
}

function passwordProblem(value) {
  if (value.length < PASSWORD_MIN) return 'too-short';
  if (value.length > PASSWORD_MAX) return 'too-long';
  if (!/[A-Za-z]/.test(value)) return 'no-alpha';
  if (!/[0-9]/.test(value)) return 'no-digit';
  if (!/[A-Z]/.test(value)) return 'no-upper';
  if (!/[a-z]/.test(value)) return 'no-lower';
  if (!PASSWORD_SPECIAL.test(value)) return 'no-special';
  return null;
}

function loginIdProblem(value) {
  const id = value.trim();
  if (/\s/.test(id)) return 'inline-space';
  if (id.length < LOGIN_ID_MIN) return 'too-short';
  if (id.length > LOGIN_ID_MAX) return 'too-long';
  // the api takes a login id here, never an address: letters, numbers, dot, underscore and dash
  if (!/^[A-Za-z0-9._-]+$/.test(id)) return 'bad-chars';
  return null;
}

export default function CreateCanteen() {
  const { session, loading, registerCanteen } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState(EMPTY);
  const [touched, setTouched] = useState({});
  const [serverMark, setServerMark] = useState({});
  const [tried, setTried] = useState(false);
  const [help, setHelp] = useState(null);
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const action = useAction();
  const inputs = useRef({});

  useEffect(() => {
    if (help === null) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setHelp(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [help]);

  useEffect(() => {
    if (!action.done) return undefined;
    // the good end walks back to the sign-in form on its own, so nobody is left on a finished page
    const timer = setTimeout(() => navigate(LINKED_PATHS.login, { replace: true }), 3000);
    return () => clearTimeout(timer);
  }, [action.done, navigate]);

  // once the canteen exists the admin belongs at the setup gate, but the success sheet has to be
  // seen first: that is the one moment the token is in hand
  if (!loading && session && !action.done && !action.failure) {
    return <Navigate to={landingPath(session)} replace />;
  }

  const invalid = (field) =>
    serverMark[field] ||
    (problem(field, form[field], form) !== null && touched[field]) ||
    (tried && REQUIRED.includes(field) && form[field].trim() === '');

  const submit = async (event) => {
    event.preventDefault();
    setTouched({});
    setServerMark({});
    setTried(true);

    const hasEmpty = ORDER.some((f) => REQUIRED.includes(f) && form[f].trim() === '');
    if (hasEmpty) {
      const firstEmpty = ORDER.find((f) => REQUIRED.includes(f) && form[f].trim() === '');
      inputs.current[firstEmpty]?.focus();
      return;
    }

    const problems = ORDER.filter((f) => problem(f, form[f], form) !== null);
    if (problems.length > 0) {
      inputs.current[problems[0]]?.focus();
      setServerMark((prev) => ({ ...prev, [problems[0]]: true }));
      return;
    }

    if (form.admin_password !== form.confirm_password) {
      inputs.current.confirm_password?.focus();
      setServerMark((prev) => ({ ...prev, confirm_password: true }));
      return;
    }

    const result = await action.run('createCanteen', () =>
      registerCanteen({
        name: form.name.trim(),
        slogan: form.slogan.trim(),
        admin_login_id: form.admin_login_id.trim(),
        admin_email: form.admin_email.trim(),
        admin_password: form.admin_password,
      }),
    );

    if (result.ok) return;

    const failure = result.failure;

    // a named field is the whole answer: the box carries the mark and the sheet stays shut
    if (failure.status === 422) {
      const errors = failure.payload?.errors ?? {};
      const named = Object.keys(errors).filter((key) => ORDER.includes(key));

      if (named.length > 0) {
        action.close();
        for (const field of named) {
          setServerMark((prev) => ({ ...prev, [field]: true }));
        }
        inputs.current[named[0]]?.focus();
      }
    }
  };

  const fieldBox = (field) => {
    const secret = field === 'admin_password' || field === 'confirm_password';
    const visible = field === 'admin_password' ? showAdminPassword : showConfirmPassword;
    const toggle = () =>
      field === 'admin_password'
        ? setShowAdminPassword((shown) => !shown)
        : setShowConfirmPassword((shown) => !shown);

    return (
      <div key={field} className={`signup-field${invalid(field) ? ' signup-field--error' : ''}`}>
        <span
          className="signup-field-icon"
          role="button"
          tabIndex={0}
          aria-label={`${FIELD_HELP[field].title} help`}
          onClick={() => setHelp(field)}
          onKeyDown={activate(() => setHelp(field))}
        >
          <FontAwesomeIcon icon={FIELDS[field].mark} aria-hidden="true" />
        </span>
        <input
          ref={(el) => (inputs.current[field] = el)}
          type={secret && visible ? 'text' : FIELDS[field]?.type || 'text'}
          placeholder={FIELDS[field]?.placeholder}
          aria-label={FIELDS[field]?.placeholder}
          aria-invalid={invalid(field)}
          value={form[field]}
          onChange={(e) => {
            setForm((prev) => ({ ...prev, [field]: e.target.value }));
            setServerMark((prev) => ({ ...prev, [field]: false }));
          }}
          onBlur={() => setTouched((prev) => ({ ...prev, [field]: true }))}
          autoComplete={FIELDS[field]?.autoComplete}
          maxLength={FIELDS[field]?.maxLength}
          required={REQUIRED.includes(field)}
        />
        {secret && (
          <div className="signup-field-tools">
            <span
              className="signup-eye"
              role="button"
              tabIndex={0}
              aria-label={
                field === 'admin_password'
                  ? showAdminPassword ? 'Hide password' : 'Show password'
                  : showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
              }
              aria-pressed={visible}
              onClick={toggle}
              onKeyDown={activate(toggle)}
            >
              <FontAwesomeIcon icon={visible ? faEyeSlash : faEye} aria-hidden="true" />
            </span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="signup-page">
      <form className="signup-card" onSubmit={submit} noValidate>
        <div className="signup-head">
          <BrandMark />
          <h1>{APP_TITLE}</h1>
          <p className="slogan">{APP_SLOGAN}</p>
        </div>

        <div className="signup-lead">Create your own canteen.</div>

        <div className="signup-fields">
          <div className="signup-field-row">
            {fieldBox('name')}
            {fieldBox('slogan')}
          </div>

          <div className="signup-field-row">
            {fieldBox('admin_email')}
            {fieldBox('admin_login_id')}
          </div>

          <div className="signup-field-row">
            {fieldBox('admin_password')}
            {fieldBox('confirm_password')}
          </div>

          <input type="submit" value="Create my canteen" disabled={action.busy} />
        </div>

        <div className="signup-links">
          <input
            type="button"
            value="Already have a canteen? Sign in"
            onClick={() => navigate(LINKED_PATHS.login)}
          />
        </div>
      </form>

      {/* the wait and its two ends, in the same sheets every other form shows */}
      <ActionOverlays
        action={action}
        label="Canteen creation"
        waiting="Creating your canteen."
        onClose={() => navigate(LINKED_PATHS.login, { replace: true })}
      />

      {help !== null && <AuthHintSheet sheet={FIELD_HELP[help]} onClose={() => setHelp(null)} />}
    </div>
  );
}
