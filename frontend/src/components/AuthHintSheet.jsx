import { faCircleCheck, faCircleXmark, faXmark } from '@fortawesome/free-solid-svg-icons';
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
 * The help sheet a field's leading icon opens: the app's own head above the field's rules.
 * Every auth page uses this one sheet, so the modal reads the same wherever it is opened.
 */
export default function AuthHintSheet({ sheet, onClose }) {
  return (
    <div className="auth-overlay" role="dialog" aria-modal="true" aria-label={sheet.title}>
      <div className="auth-overlay-card">
        {/* the one way out: a cross in the top right corner, no second close button anywhere */}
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

        {/* the modal opens on the app: a 50px logo, its title, its slogan over a grey rule */}
        <div className="auth-overlay-head">
          <BrandMark />
          <p className="auth-app-title">{APP_TITLE}</p>
          <p className="slogan">{APP_SLOGAN}</p>
        </div>

        {/* then what the field asked for */}
        <div className="auth-overlay-body">
          <h2>{sheet.title}</h2>
          <ol>
            {sheet.points.map((point, index) => (
              <li key={index}>
                <FontAwesomeIcon
                  icon={point.allowed === false ? faCircleXmark : faCircleCheck}
                  aria-hidden="true"
                />
                <span>{point.text || point}{typeof point === 'string' ? '.' : ''}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}
