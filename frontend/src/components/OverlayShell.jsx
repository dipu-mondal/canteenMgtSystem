import { faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import BrandMark from './BrandMark';
import { APP_SLOGAN, APP_TITLE } from '../lib/branding';

/** Keyboard activation for the icon controls, which are spans and not native inputs. */
const activate = (action) => (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    action();
  }
};

/**
 * The one modal every sheet in the app is built on: the app's own head (logo, title, slogan over
 * a grey rule) above a centred body, and — only when the sheet can be left — the single cross in
 * the top right corner. A sheet that is waiting on the api passes no onClose, so it offers no way
 * out and nothing to press twice.
 */
export default function OverlayShell({ label, onClose, children }) {
  return (
    <div className="auth-overlay" role="dialog" aria-modal="true" aria-label={label}>
      <div className="auth-overlay-card">
        {onClose && (
          <span
            className="auth-overlay-close"
            role="button"
            tabIndex={0}
            aria-label="Close"
            onClick={onClose}
            onKeyDown={activate(onClose)}
          >
            <FontAwesomeIcon icon={faXmark} aria-hidden="true" />
          </span>
        )}

        <div className="auth-overlay-head">
          <BrandMark />
          <p className="auth-app-title">{APP_TITLE}</p>
          <p className="slogan">{APP_SLOGAN}</p>
        </div>

        <div className="auth-overlay-body">{children}</div>
      </div>
    </div>
  );
}
