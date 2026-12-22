import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext';
import ActionOverlays from '../components/ActionOverlays';
import { ErrorNote } from '../components/ui';
import { landingPath } from '../lib/routing';
import useAction from '../lib/useAction';

/** BR-25: the temporary pair must be replaced before any module opens. */
export default function FirstLoginSetup() {
  const { session, completeFirstLogin, logout } = useAuth();
  const navigate = useNavigate();
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);
  const action = useAction();

  const submit = async (event) => {
    event.preventDefault();
    setError(null);

    if (password !== confirm) {
      setError(new Error('The two passwords do not match.'));
      return;
    }

    const result = await action.run('firstLoginSetup', () => completeFirstLogin(loginId.trim(), password));
    if (result.ok) setDone(result.value);
  };

  const finish = () => {
    action.close();
    navigate(landingPath(done ?? session), { replace: true });
  };

  return (
    <div className="auth-page">
      <form className="auth-card" onSubmit={submit}>
        <h1>Replace your temporary credentials</h1>
        <p className="muted">
          Everything stays locked until you choose a new login id and a strong password.
          {session?.user?.name ? ` Signed in as ${session.user.name}.` : ''}
        </p>

        <label className="field">
          <span>New login id</span>
          <input value={loginId} onChange={(event) => setLoginId(event.target.value)} required />
        </label>

        <label className="field">
          <span>New password</span>
          <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required />
          <small className="muted">At least 8 characters with upper case, lower case and a digit.</small>
        </label>

        <label className="field">
          <span>Repeat password</span>
          <input type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)} required />
        </label>

        <ErrorNote error={error} />

        <button type="submit" disabled={action.busy}>
          Save and continue
        </button>
        <button type="button" className="ghost" onClick={logout}>
          Sign out
        </button>
      </form>

      <ActionOverlays
        action={action}
        label="New sign-in details"
        waiting="Saving your new login id and password."
        onClose={finish}
      />
    </div>
  );
}
