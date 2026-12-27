import { faEye, faEyeSlash, faLock, faUser } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';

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
/** at least one letter, one digit, one uppercase, one lowercase and one special character */
const PASSWORD_SPECIAL = /[^A-Za-z0-9]/;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** What the api accepts in the first box: a login id or an email address.
 *  A login id is trimmed, four characters or more, no space inside, letters/numbers/dot/underscore/dash only.
 *  An email is accepted as it is typed, the way the field's own title promises. */
function loginIdProblem(value) {
  const id = value.trim();
  // an untouched field holds nothing wrong, so it is not marked
  if (id === '') return null;
  if (/\s/.test(id)) return 'inline-space';
  if (id.length < LOGIN_ID_MIN) return 'too-short';
  if (id.length > LOGIN_ID_MAX) return 'too-long';
  // a whole email is a login, not a wrong id
  if (id.includes('@')) return EMAIL.test(id) ? null : 'invalid-email';
  // letters, numbers, dot, underscore and dash
  if (!/^[A-Za-z0-9._-]+$/.test(id)) return 'invalid-chars';
  return null;
}

/** BR-25: the password rules, 8 to 15 characters, and every one of these is required:
 *  a letter, a digit, an uppercase letter, a lowercase letter and a special character. */
function passwordProblem(value) {
  if (value === '') return null;
  if (value.length < PASSWORD_MIN) return 'too-short';
  if (value.length > PASSWORD_MAX) return 'too-long';
  if (!/[A-Za-z]/.test(value)) return 'no-alpha';
  if (!/[0-9]/.test(value)) return 'no-digit';
  if (!/[A-Z]/.test(value)) return 'no-uppercase';
  if (!/[a-z]/.test(value)) return 'no-lowercase';
  if (!PASSWORD_SPECIAL.test(value)) return 'no-special';
  return null;
}

/** Keyboard activation for the icon controls, which are spans and not native inputs. */
const activate = (action) => (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    action();
  }
};

/** The help sheet behind each leading icon; the create-canteen page shows the same two. */
const FIELD_HELP = {
  loginId: LOGIN_ID_HINT,
  password: PASSWORD_HINT,
};

/** BR-24: every role signs in through this one portal with its unique login id. */
export default function Login() {
  const { login, session, loading } = useAuth();
  const navigate = useNavigate();
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const action = useAction();
  // a field reports wrong data once the user has left it, or has tried to sign in
  const [touched, setTouched] = useState({ loginId: false, password: false });
  // the first try at signing in is where an empty field, never wrong on its own, counts as wrong
  const [tried, setTried] = useState(false);
  // a credential the api rejects marks the field it names, and nothing else is printed
  const [serverMark, setServerMark] = useState({ loginId: false, password: false });
  const [help, setHelp] = useState(null);
  const idInput = useRef(null);
  const passwordInput = useRef(null);

  useEffect(() => {
    if (help === null) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setHelp(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [help]);

  if (!loading && session) {
    return <Navigate to={landingPath(session)} replace />;
  }

  const idProblem = loginIdProblem(loginId);
  const wordProblem = passwordProblem(password);
  const idEmpty = loginId.trim() === '';
  const wordEmpty = password === '';
  // wrong data turns the leading icon red; a field left empty is only wrong once signing in is tried
  const idInvalid = serverMark.loginId || (idProblem !== null && touched.loginId) || (tried && idEmpty);
  const passwordInvalid = serverMark.password || (wordProblem !== null && touched.password) || (tried && wordEmpty);
  // the two fields share one mark: wrong data in either turns both red, and fixing it clears both
  const wrong = idInvalid || passwordInvalid;
  const clearServerMark = () => setServerMark((previous) => (previous.loginId || previous.password ? { loginId: false, password: false } : previous));

  const touch = (field) => setTouched((previous) => (previous[field] ? previous : { ...previous, [field]: true }));

  const submit = async (event) => {
    event.preventDefault();
    setTouched({ loginId: true, password: true });
    setTried(true);
    setServerMark({ loginId: false, password: false });

    // nothing is written out for a field: the leading icon carries the error, the cursor goes there
    if (idEmpty || wordEmpty) {
      (idEmpty ? idInput : passwordInput).current?.focus();
      return;
    }

    // wrong data never reaches the api either
    if (idProblem !== null || wordProblem !== null) return;

    const result = await action.run('login', () => login(loginId.trim(), password));

    if (result.ok) {
      navigate(landingPath(result.value), { replace: true });
      return;
    }

    const failure = result.failure;

    // a credential the api turns down is a wrong field, not a sheet: both boxes turn red and
    // nothing is printed beside them
    if (failure.status === 422 || failure.status === 401 || failure.status === 400) {
      action.close();
      setServerMark({ loginId: true, password: true });
      return;
    }

    // a blocked canteen is not a wrong answer: it has its own page
    if (failure.status === 403) {
      action.close();
      navigate('/suspended', { replace: true, state: { notice: failure.payload } });
      return;
    }
    // anything else is the connection or the server: the failure sheet says so
  };

  const togglePassword = () => setShowPassword((visible) => !visible);

  // the leading icon of a field is its help trigger: same job, no extra mark beside the box.
  // Its name carries "help" so it never answers to the field's own label.
  const fieldIcon = (field, icon) => (
    <span
      className="auth-field-icon"
      role="button"
      tabIndex={0}
      aria-label={`${FIELD_HELP[field].title} help`}
      onClick={() => setHelp(field)}
      onKeyDown={activate(() => setHelp(field))}
    >
      <FontAwesomeIcon icon={icon} aria-hidden="true" />
    </span>
  );

  return (
    <div className="auth-page">
      <form className="auth-card" onSubmit={submit} noValidate>
        {/* 1: logo, title and slogan */}
        <div className="auth-head">
          <BrandMark />
          <h1 className="title">{APP_TITLE}</h1>
          <p className="slogan">{APP_SLOGAN}</p>
        </div>

        {/* Enter your canteen text */}
        <div className="form-heading">
          Enter your canteen.
        </div>

        {/* 2: user id, password and the sign in control */}
        <div className="auth-fields">
          {/* field titles live in the placeholder; aria-label keeps the fields named for assistive tech */}
          <div className={`auth-field${wrong ? ' auth-field--error' : ''}`}>
            {fieldIcon('loginId', faUser)}
            <input
              ref={idInput}
              type="text"
              placeholder="User id / Email"
              aria-label="User id / Email"
              aria-invalid={wrong}
              value={loginId}
              onChange={(event) => {
                setLoginId(event.target.value);
                clearServerMark();
              }}
              onBlur={() => touch('loginId')}
              autoComplete="username"
              required
            />
          </div>

          <div className={`auth-field auth-field--password${wrong ? ' auth-field--error' : ''}`}>
            {fieldIcon('password', faLock)}
            <input
              ref={passwordInput}
              type={showPassword ? 'text' : 'password'}
              placeholder="Password"
              aria-label="Password"
              aria-invalid={wrong}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                clearServerMark();
              }}
              onBlur={() => touch('password')}
              autoComplete="current-password"
              required
            />
            <div className="auth-field-tools">
              <span
                className="auth-eye"
                role="button"
                tabIndex={0}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                onClick={togglePassword}
                onKeyDown={activate(togglePassword)}
              >
                <FontAwesomeIcon icon={showPassword ? faEyeSlash : faEye} aria-hidden="true" />
              </span>
            </div>
          </div>

          {/* the label never moves: while the api has not answered the sheet below covers the form */}
          <input type="submit" value="Sign in" disabled={action.busy} />
          {/* the way into a new canteen sits with the controls it belongs to, under sign in */}
          <input type="button" value="Create new canteen" onClick={() => navigate(LINKED_PATHS.createCanteen)} />
        </div>

        {/* 3: the one quiet line out of this form */}
        <div className="auth-links">
          <Link className="auth-link" to={LINKED_PATHS.forgotPassword}>
            Forgot password? Click here
          </Link>
        </div>
      </form>

      <ActionOverlays action={action} label="Verifying login" waiting="Checking your user id and password." />

      {help !== null && <AuthHintSheet sheet={FIELD_HELP[help]} onClose={() => setHelp(null)} />}
    </div>
  );
}
