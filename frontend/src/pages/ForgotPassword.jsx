import { useNavigate } from 'react-router-dom';

import BrandMark from '../components/BrandMark';
import { LINKED_PATHS } from '../lib/routing';

/**
 * BR-25: there is no self-service email reset. The Organization Admin reissues a
 * temporary pair, which must be replaced at the next sign-in.
 */
export default function ForgotPassword() {
  const navigate = useNavigate();

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-head">
          <BrandMark />
          <h1>Forgot password</h1>
          <p className="slogan">Passwords are reissued by your Organization Admin.</p>
        </div>

        <p className="muted">
          There is no password email. Ask your Organization Admin to issue a new temporary login id and password for your
          account.
        </p>
        <p className="muted">
          The temporary pair works once: at the next sign-in the portal forces you to choose your own login id and a
          strong password before any module opens.
        </p>

        <div className="auth-actions">
          <button type="button" className="ghost" onClick={() => navigate(LINKED_PATHS.login)}>
            Back to sign in
          </button>
        </div>
      </div>
    </div>
  );
}
